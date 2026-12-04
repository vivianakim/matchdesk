/**
 * 매칭 로직 (docs/PRD.md 5번, 시술 분류는 4-2)
 * AI가 아니라 규칙 + 가중치 점수로 계산해요. DB를 몰라도 되는 순수 함수예요.
 *
 * 1. 하드 필터: 언어 불일치 / 근무 시간 아님 / 기존 배정과 겹침 / 이동 시간 부족 / (수술) S·A 등급 아님
 * 2. 특별 규칙: 수술 시술은 S·A만, 환자가 이 병원 첫 방문이면 병원 경험자에게 가점
 * 3. 가중치 점수(100점): 병원 경험·업무량 균형·숙련도·전문 분야·신뢰도·거리·평점
 * 4. TOP 5 + 추천 이유 문장
 * 5. 후보가 없으면 조건 완화 후보와 완화 항목 표시
 *    1차: 이동 시간 빠듯함, 숙련도 한 단계 아래 / 그래도 없으면 2차: 근무 시간 밖(통역사 확인 필요)
 *    언어와 일정 겹침은 완화하지 않아요.
 * 6. 거절·펑크한 통역사는 excludeInterpreterIds 로 빼고 다시 추천
 */
import type { Grade, Interpreter } from "@/lib/db/types";
import { CATEGORY_NAMES, LANGUAGE_NAMES, SUBCATEGORIES } from "@/lib/db/taxonomy";
import { haversineKm, SAME_HOSPITAL_BUFFER_MIN, travelMinutes } from "@/lib/geo";
import { reliabilityRatio } from "@/lib/interpreters/reliability";
import { MINUTE, hhmmToMinutes, kstMinutes, kstStartOfDay, kstStartOfWeek, kstWeekday, DAY } from "@/lib/time";
import {
  DEFAULT_WEIGHTS,
  type Booking,
  type Candidate,
  type HardFilterReason,
  type MatchingInput,
  type MatchingResult,
  type RelaxedItem,
  type ScoreBreakdown,
} from "./types";

/** 점수 기준값 — 설명할 수 있게 단순한 직선 비례로 */
export const SCORING = {
  /** 병원 방문 이 횟수 이상이면 병원 경험 만점 */
  hospitalVisitsForFull: 5,
  /** 이번 주 배정이 이 건수 이상이면 업무량 균형 0점 (0건이면 만점) */
  weeklyAssignmentsForZero: 5,
  /** 숙련도 등급별 비율 (설정에서 바꿀 수 있어요) */
  gradeRatio: { S: 1, A: 0.75, B: 0.5, C: 0.25 } satisfies Record<Grade, number>,
  /** 전문 분야: 세부 분야 일치 15점 / 대분류만 일치 8점 (가중치 15 기준 비율) */
  categoryOnlyRatio: 8 / 15,
  /** 이 거리(km) 이상이면 거리 0점 (0km면 만점) */
  distanceKmForZero: 15,
  /** 평점 3.0 이하 0점 ~ 5.0 만점 */
  ratingFloor: 3,
  ratingCeil: 5,
  /** 환자가 이 병원 첫 방문이고, 통역사가 이 병원 방문 경험이 있으면 가점 (총점은 100점을 넘지 않음) */
  firstVisitBonus: 5,
} as const;

const HIGH_GRADES: Grade[] = ["S", "A"];
const RELAXED_GRADE: Grade = "B"; // 수술인데 S·A 후보가 없으면 B까지 (한 단계 아래)

const FILTER_ORDER: HardFilterReason[] = ["excluded", "language", "availability", "grade", "overlap", "travel"];

/** 완화 단계: 0 = 정상, 1 = 이동 시간·등급, 2 = 근무 시간까지 */
type RelaxLevel = 0 | 1 | 2;

type Evaluation =
  | { ok: true; grade: Grade; relaxed: RelaxedItem[] }
  | { ok: false; reason: HardFilterReason };

export function recommend(input: MatchingInput, topN = 5): MatchingResult {
  const strict = input.interpreters.map((it) => ({ it, ev: evaluate(it, input, 0) }));

  const excludedCounts: MatchingResult["excludedCounts"] = {};
  for (const { ev } of strict) {
    if (!ev.ok) excludedCounts[ev.reason] = (excludedCounts[ev.reason] ?? 0) + 1;
  }

  let pool = strict.filter((x) => x.ev.ok);
  const eligibleCount = pool.length;
  let relaxed = false;

  for (const level of [1, 2] as const) {
    if (pool.length > 0 || input.ignoreAvailability) break;
    relaxed = true;
    pool = input.interpreters.map((it) => ({ it, ev: evaluate(it, input, level) })).filter((x) => x.ev.ok);
  }

  const candidates = pool
    .map(({ it, ev }) => score(it, ev as Extract<Evaluation, { ok: true }>, input))
    .sort(
      (a, b) =>
        relaxCost(a.relaxed) - relaxCost(b.relaxed) ||
        b.score - a.score ||
        a.interpreter.name.localeCompare(b.interpreter.name, "ko")
    )
    .slice(0, topN);

  return { candidates, relaxed, excludedCounts, eligibleCount };
}

// ─────────────────────────────────────────────
// 1·2. 하드 필터 + 특별 규칙(수술 등급)
// ─────────────────────────────────────────────

function evaluate(it: Interpreter, input: MatchingInput, level: RelaxLevel): Evaluation {
  const allowRelax = level >= 1;
  const { request, procedure, hospital } = input;
  const start = Date.parse(request.starts_at);
  const end = start + request.duration_minutes * MINUTE;
  const relaxed: RelaxedItem[] = [];

  const checks: Record<HardFilterReason, () => boolean> = {
    excluded: () => !input.excludeInterpreterIds?.has(it.id),
    language: () => it.languages.some((l) => l.language === request.language),
    availability: () => {
      if (input.ignoreAvailability) return true;
      if (isAvailable(it, start, end)) return true;
      if (level >= 2) {
        const worksThatDay = it.availability.some((slot) => slot.weekday === kstWeekday(start));
        relaxed.push({ kind: "availability", detail: worksThatDay ? "outside_hours" : "day_off" });
        return true;
      }
      return false;
    },
    grade: () => {
      if (!procedure.is_surgery) return true;
      const grade = gradeOf(it, request.language);
      if (HIGH_GRADES.includes(grade)) return true;
      if (allowRelax && grade === RELAXED_GRADE) {
        relaxed.push({ kind: "grade", grade });
        return true;
      }
      return false;
    },
    overlap: () => bookingsOf(it.id, input).every((b) => end <= b.start || b.end <= start),
    travel: () => {
      let worst: { need: number; have: number } | null = null;
      for (const b of sameDayBookings(it.id, input, start)) {
        const there = input.hospitalsById.get(b.hospitalId);
        const need =
          b.hospitalId === hospital.id ? SAME_HOSPITAL_BUFFER_MIN : there ? travelMinutes(there, hospital) : 0;
        const have = (b.end <= start ? start - b.end : b.start - end) / MINUTE;
        if (have < need && (!worst || need - have > worst.need - worst.have)) worst = { need, have };
      }
      if (!worst) return true;
      if (allowRelax) {
        relaxed.push({ kind: "travel", neededMinutes: worst.need, availableMinutes: Math.max(0, worst.have) });
        return true;
      }
      return false;
    },
  };

  for (const reason of FILTER_ORDER) {
    if (!checks[reason]()) return { ok: false, reason };
  }
  // 완화 모드에서는 실제로 완화된 항목이 있는 사람만 (정상 후보는 이미 0명)
  return { ok: true, grade: gradeOf(it, request.language), relaxed };
}

/** 완화 후보 정렬용: 완화 항목이 적고 가벼울수록 앞 (근무 시간 밖이 가장 무거움) */
function relaxCost(items: RelaxedItem[]) {
  return items.reduce((s, i) => s + (i.kind === "availability" ? 10 : 1), 0);
}

function gradeOf(it: Interpreter, language: string): Grade {
  return it.languages.find((l) => l.language === language)?.grade ?? "C";
}

function isAvailable(it: Interpreter, start: number, end: number) {
  if (kstStartOfDay(start) !== kstStartOfDay(end - 1)) return false; // 자정을 넘기는 통역은 없음
  const weekday = kstWeekday(start);
  const s = kstMinutes(start);
  const e = s + (end - start) / MINUTE;
  return it.availability.some(
    (slot) => slot.weekday === weekday && hhmmToMinutes(slot.start) <= s && e <= hhmmToMinutes(slot.end)
  );
}

function bookingsOf(interpreterId: string, input: MatchingInput): Booking[] {
  return input.bookings.filter((b) => b.interpreterId === interpreterId && b.requestId !== input.request.id);
}

function sameDayBookings(interpreterId: string, input: MatchingInput, start: number) {
  const day = kstStartOfDay(start);
  return bookingsOf(interpreterId, input).filter((b) => b.start >= day && b.start < day + DAY);
}

// ─────────────────────────────────────────────
// 3. 가중치 점수 + 4. 추천 이유
// ─────────────────────────────────────────────

function score(it: Interpreter, ev: Extract<Evaluation, { ok: true }>, input: MatchingInput): Candidate {
  const w = input.weights ?? DEFAULT_WEIGHTS;
  const { request, procedure, hospital } = input;
  const start = Date.parse(request.starts_at);
  const sub = procedure.subcategory_id;
  const category = SUBCATEGORIES[sub].category;

  // 병원 경험
  const hospitalVisits = input.visitCounts.get(`${it.id}:${hospital.id}`) ?? 0;
  const hospitalRatio = Math.min(hospitalVisits, SCORING.hospitalVisitsForFull) / SCORING.hospitalVisitsForFull;

  // 업무량 균형: 요청이 속한 주(월~일)의 배정 건수
  const weekStart = kstStartOfWeek(start);
  const weekAssignments = bookingsOf(it.id, input).filter(
    (b) => b.start >= weekStart && b.start < weekStart + 7 * DAY
  ).length;
  const workloadRatio = Math.max(0, 1 - weekAssignments / SCORING.weeklyAssignmentsForZero);

  // 숙련도
  const proficiencyRatio = input.gradeRatios ? input.gradeRatios[ev.grade] / 100 : SCORING.gradeRatio[ev.grade];

  // 신뢰도: 50점 이하 0 ~ 100점 만점
  const reliability = input.reliability?.get(it.id) ?? 100;
  const relRatio = reliabilityRatio(reliability);

  // 전문 분야: 세부 분야 일치(전문 분야에 있거나 경험 있음) / 대분류만 일치 / 둘 다 아님
  const specialtySet = input.specialties.get(it.id) ?? new Set();
  const subcategoryExperience = input.experienceCounts.get(`${it.id}:${sub}`) ?? 0;
  const knownSubs = new Set([...specialtySet]);
  for (const key of input.experienceCounts.keys()) {
    const [id, s] = key.split(":");
    if (id === it.id && (input.experienceCounts.get(key) ?? 0) > 0) knownSubs.add(s as typeof sub);
  }
  const specialtyMatch: Candidate["facts"]["specialtyMatch"] = knownSubs.has(sub)
    ? "subcategory"
    : [...knownSubs].some((s) => SUBCATEGORIES[s].category === category)
      ? "category"
      : "none";
  const specialtyRatio = specialtyMatch === "subcategory" ? 1 : specialtyMatch === "category" ? SCORING.categoryOnlyRatio : 0;

  // 거리: 같은 날 직전 배정 병원에서, 없으면 활동 지역에서
  const previous = sameDayBookings(it.id, input, start)
    .filter((b) => b.end <= start)
    .sort((a, b) => b.end - a.end)[0];
  const prevHospital = previous ? input.hospitalsById.get(previous.hospitalId) : undefined;
  const origin = prevHospital ?? { lat: it.home_lat, lng: it.home_lng };
  const distanceKm = haversineKm(origin, hospital);
  const distanceRatio = Math.max(0, 1 - distanceKm / SCORING.distanceKmForZero);

  // 평점
  const ratingRatio =
    it.rating === null
      ? 0.5
      : clamp((it.rating - SCORING.ratingFloor) / (SCORING.ratingCeil - SCORING.ratingFloor), 0, 1);

  const firstVisitBonus = request.is_first_visit && hospitalVisits > 0 ? SCORING.firstVisitBonus : 0;

  const breakdown: ScoreBreakdown = {
    hospitalExperience: round1(w.hospitalExperience * hospitalRatio),
    workload: round1(w.workload * workloadRatio),
    proficiency: round1(w.proficiency * proficiencyRatio),
    specialty: round1(w.specialty * specialtyRatio),
    reliability: round1((w.reliability ?? 0) * relRatio),
    distance: round1(w.distance * distanceRatio),
    rating: round1(w.rating * ratingRatio),
    firstVisitBonus,
  };
  const total = Object.values(breakdown).reduce((s, v) => s + v, 0);

  const facts: Candidate["facts"] = {
    hospitalVisits,
    subcategoryExperience,
    specialtyMatch,
    weekAssignments,
    distanceKm: round1(distanceKm),
    distanceFrom: prevHospital ? "previous" : "home",
    reliability,
  };

  return {
    interpreter: it,
    grade: ev.grade,
    score: round1(Math.min(100, total)),
    breakdown,
    reasons: buildReasons(it, input, facts, breakdown, ev.grade),
    relaxed: ev.relaxed,
    facts,
  };
}

/** 점수에 많이 기여한 순서로 이유 문장 최대 3개. 예: "쁘띠 통역 5회 경험", "이 병원 3회 방문", "이번 주 배정 1건" */
function buildReasons(
  it: Interpreter,
  input: MatchingInput,
  facts: Candidate["facts"],
  b: ScoreBreakdown,
  grade: Grade
): string[] {
  const sub = SUBCATEGORIES[input.procedure.subcategory_id];
  const phrases: { text: string; weight: number }[] = [];

  if (facts.specialtyMatch === "subcategory") {
    phrases.push({
      text: facts.subcategoryExperience > 0 ? `${sub.ko} 통역 ${facts.subcategoryExperience}회 경험` : `${sub.ko} 전문`,
      weight: b.specialty,
    });
  } else if (facts.specialtyMatch === "category") {
    phrases.push({ text: `${CATEGORY_NAMES[sub.category].ko} 경험`, weight: b.specialty });
  }

  if (facts.hospitalVisits > 0) {
    phrases.push({
      text: b.firstVisitBonus > 0 ? `첫 방문 환자 · 이 병원 ${facts.hospitalVisits}회 방문` : `이 병원 ${facts.hospitalVisits}회 방문`,
      weight: b.hospitalExperience + b.firstVisitBonus,
    });
  }

  phrases.push({ text: `이번 주 배정 ${facts.weekAssignments}건`, weight: b.workload });

  if (grade === "S" || grade === "A") {
    phrases.push({ text: `${LANGUAGE_NAMES[input.request.language].ko} ${grade}등급`, weight: b.proficiency });
  }

  if (facts.distanceKm < 3) {
    phrases.push({
      text: facts.distanceFrom === "previous" ? `직전 일정에서 ${facts.distanceKm}km` : `활동 지역에서 ${facts.distanceKm}km`,
      weight: b.distance,
    });
  }

  if (facts.reliability >= 95 && b.reliability > 0) phrases.push({ text: `신뢰도 ${facts.reliability}`, weight: b.reliability / 3 });

  if (it.rating !== null && it.rating >= 4.5) phrases.push({ text: `평점 ${it.rating.toFixed(1)}`, weight: b.rating });

  return phrases
    .sort((x, y) => y.weight - x.weight)
    .slice(0, 3)
    .map((p) => p.text);
}

/** 완화 항목 설명 문장. 예: "이동 시간 빠듯함 (필요 35분, 여유 20분)" */
export function describeRelaxed(item: RelaxedItem): string {
  if (item.kind === "travel") {
    return `이동 시간 빠듯함 (필요 ${item.neededMinutes}분, 여유 ${Math.round(item.availableMinutes)}분)`;
  }
  if (item.kind === "grade") return `숙련도 한 단계 아래 (${item.grade}등급, 수술)`;
  return item.detail === "day_off" ? "근무일 아님 (통역사 확인 필요)" : "근무 시간 밖 (통역사 확인 필요)";
}

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}

function round1(n: number) {
  return Math.round(n * 10) / 10;
}

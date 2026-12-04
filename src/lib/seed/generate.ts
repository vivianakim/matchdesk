/**
 * 데모 가상 데이터 생성기.
 * - 통역사 30명, 병원 15곳, 2주치 요청 150건, 과거 방문 이력·세부 분야 경험 시드
 * - 데모 시작 시각(DEMO_START) 기준으로 요청 상태가 정해져요:
 *   이미 끝난 요청 = 완료, 진행 중 = 진행중, 앞으로 = 배정완료 또는 미배정
 * - 같은 시드면 항상 같은 결과 (데모 초기화용)
 */
import type {
  Assignment,
  Checkin,
  GuideDeflection,
  Hospital,
  HospitalSubcategory,
  InterpretationRequest,
  Interpreter,
  InterpreterExperienceSeed,
  InterpreterSpecialty,
  Language,
  ProcedureSubcategoryId,
  ProcedureType,
  SpecialTag,
  Ticket,
  TicketReply,
  Visit,
} from "@/lib/db/types";
import { DEMO_START_ISO } from "@/lib/demo-clock-constants";
import { createRng, type Rng } from "./random";
import { generateTickets } from "./tickets";
import { generatePolicyChanges } from "./changes";
import { DAY, HOUR, MINUTE, hhmmToMinutes as hhmmToMin, kst, kstMinutes, kstWeekday } from "@/lib/time";
import { SAME_HOSPITAL_BUFFER_MIN, travelMinutes } from "@/lib/geo";

export { kst, kstMinutes, kstWeekday };
import {
  AREAS,
  DECLINE_REASONS,
  FEEDBACK_SUMMARIES,
  HOME_AREAS,
  HOSPITALS,
  INTERPRETERS,
  LANGUAGE_DEMAND,
  NATIONALITIES,
  PROCEDURES,
  SCHEDULES,
  SUBCATEGORY_DEMAND,
} from "./catalog";

export const SEED = 20261105;
export const REQUEST_COUNT = 150;

const MIN = MINUTE;
const iso = (ms: number) => new Date(ms).toISOString();
/** 쓰이지 않는 국번(0000)의 가상 번호. 실제 사람에게 걸리지 않아요 */
const virtualPhone = (prefix: string, i: number) => `${prefix}-0000-${String(1001 + i)}`;

export type SeedData = {
  procedure_types: ProcedureType[];
  hospitals: Hospital[];
  hospital_subcategories: HospitalSubcategory[];
  interpreters: Interpreter[];
  interpreter_specialties: InterpreterSpecialty[];
  interpreter_experience_seed: InterpreterExperienceSeed[];
  visits: Visit[];
  requests: (InterpretationRequest & { notes: string | null })[];
  assignments: Assignment[];
  checkins: Omit<Checkin, "actual_minutes">[];
  tickets: Ticket[];
  ticket_replies: TicketReply[];
  guide_deflections: GuideDeflection[];
  doc_edits: ReturnType<typeof generatePolicyChanges>["doc_edits"];
  policy_changes: ReturnType<typeof generatePolicyChanges>["policy_changes"];
  policy_acks: ReturnType<typeof generatePolicyChanges>["policy_acks"];
};

type Booking = { start: number; end: number; hospitalId: string };

export function generateSeedData(seed = SEED): SeedData {
  const rng = createRng(seed);
  const now = Date.parse(DEMO_START_ISO);

  // ── 시술 유형 ──────────────────────────────
  const procedureTypes: ProcedureType[] = PROCEDURES.map((p) => ({
    id: rng.uuid(),
    name: p.name,
    name_en: p.nameEn,
    subcategory_id: p.subcategory,
    default_minutes: p.minutes,
    // DB 트리거가 세부 분야 기본 구분으로 채우지만, 생성기 안에서도 같은 값을 써야 해서 미리 계산
    is_surgery: p.isSurgery ?? SURGICAL_DEFAULT.has(p.subcategory),
  }));
  const procWeight = new Map(PROCEDURES.map((p, i) => [procedureTypes[i].id, p.weight]));

  // ── 병원 ──────────────────────────────────
  const hospitals: Hospital[] = HOSPITALS.map((h, i) => {
    const area = AREAS[h.area];
    return {
      id: rng.uuid(),
      name: h.name,
      district: area.district,
      neighborhood: h.area,
      lat: round(area.lat + (rng.next() - 0.5) * 0.006, 5),
      lng: round(area.lng + (rng.next() - 0.5) * 0.006, 5),
      hospital_type: h.type,
      guide_url: null,
      phone: virtualPhone("02", i),
    };
  });
  const hospitalSubcategories: HospitalSubcategory[] = HOSPITALS.flatMap((h, i) =>
    h.subcategories.map((s) => ({ hospital_id: hospitals[i].id, subcategory_id: s }))
  );

  // ── 통역사 ────────────────────────────────
  const interpreters: Interpreter[] = INTERPRETERS.map((p, i) => {
    const home = HOME_AREAS[p.home];
    return {
      id: rng.uuid(),
      name: p.name,
      languages: p.languages,
      availability: SCHEDULES[p.schedule],
      home_area: p.home,
      home_lat: round(home.lat + (rng.next() - 0.5) * 0.01, 5),
      home_lng: round(home.lng + (rng.next() - 0.5) * 0.01, 5),
      rating: round(3.8 + rng.next() * 1.1, 1),
      feedback_summary: rng.pick(FEEDBACK_SUMMARIES),
      phone: virtualPhone("010", i),
    };
  });

  // 전문 분야 2~4개 + 세부 분야 경험 시드
  const demandList = Object.entries(SUBCATEGORY_DEMAND) as [ProcedureSubcategoryId, number][];
  const specialties: InterpreterSpecialty[] = [];
  const experience: InterpreterExperienceSeed[] = [];
  INTERPRETERS.forEach((p, i) => {
    const id = interpreters[i].id;
    const target = rng.int(2, 4);
    const chosen = new Set<ProcedureSubcategoryId>(p.expert ? [p.expert] : []);
    while (chosen.size < target) chosen.add(rng.weighted(demandList));
    for (const s of chosen) {
      specialties.push({ interpreter_id: id, subcategory_id: s });
      const count = s === p.expert ? rng.int(22, 40) : rng.int(3, 15);
      experience.push({ interpreter_id: id, subcategory_id: s, session_count: count });
    }
    // 전문 분야는 아니지만 몇 번 해 본 분야
    const extra = rng.int(0, 2);
    for (let k = 0; k < extra; k++) {
      const s = rng.weighted(demandList);
      if (chosen.has(s)) continue;
      chosen.add(s);
      experience.push({ interpreter_id: id, subcategory_id: s, session_count: rng.int(1, 3) });
    }
  });

  // 과거 병원 방문 이력 시드 (11월 이전)
  const visits: Visit[] = [];
  const hospitalDemand = HOSPITALS.map((h, i) => [hospitals[i].id, h.demand] as const);
  interpreters.forEach((it) => {
    const n = rng.int(2, 6);
    const seen = new Set<string>();
    for (let k = 0; k < n; k++) {
      const hid = rng.weighted(hospitalDemand);
      if (seen.has(hid)) continue;
      seen.add(hid);
      visits.push({
        id: rng.uuid(),
        interpreter_id: it.id,
        hospital_id: hid,
        visit_count: rng.int(1, 12),
        last_visited_at: iso(kst(2026, 8, 1) + rng.int(0, 91) * DAY + rng.int(10, 17) * HOUR),
      });
    }
  });

  // ── 요청 150건: 11/2(월) ~ 11/15(일) ──────────
  const requests = generateRequests(rng, hospitals, procedureTypes, procWeight, now);

  // ── 배정·체크인 ────────────────────────────
  const { assignments, checkins } = assignAll(rng, requests, interpreters, hospitals, procedureTypes, now);
  // 앞 데이터의 난수 순서에 영향을 주지 않도록 맨 뒤에서 생성
  const support = generateTickets(rng, requests, assignments, hospitals, interpreters, now);
  addMissedAttemptHistory(rng, requests, assignments, interpreters);
  markPastWithdrawals(requests, assignments, now);
  addPastRecruitments(requests, assignments, now);
  addPastCancellations(requests, assignments, checkins, support.tickets, now);
  const policy = generatePolicyChanges(rng, interpreters, now);

  return {
    procedure_types: procedureTypes,
    hospitals,
    hospital_subcategories: hospitalSubcategories,
    interpreters,
    interpreter_specialties: specialties,
    interpreter_experience_seed: experience,
    visits,
    requests,
    assignments,
    checkins,
    tickets: support.tickets,
    ticket_replies: support.replies,
    guide_deflections: support.deflections,
    ...policy,
  };
}

const SURGICAL_DEFAULT = new Set<ProcedureSubcategoryId>([
  "eye", "nose", "facial_contour", "breast", "liposuction_graft", "surgical_lifting",
  "implant_prosthetic", "vision_correction", "lens_implant", "hair_transplant",
]);

function round(n: number, digits: number) {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

// 요일별 요청 수 (월~금 11, 토 14, 일 6) × 2주 = 150
const DAILY_COUNT = [6, 11, 11, 11, 11, 11, 14];

function generateRequests(
  rng: Rng,
  hospitals: Hospital[],
  procedureTypes: ProcedureType[],
  procWeight: Map<string, number>,
  now: number
): SeedData["requests"] {
  const out: SeedData["requests"] = [];

  for (let day = 0; day < 14; day++) {
    const date = kst(2026, 11, 2) + day * DAY;
    const weekday = kstWeekday(date);
    const open = HOSPITALS.map((h, i) => ({ h, hospital: hospitals[i] })).filter(
      ({ h }) => weekday !== 0 || h.openSunday
    );

    for (let k = 0; k < DAILY_COUNT[weekday]; k++) {
      // 병원 → 그 병원의 세부 분야 중 수요 가중 → 시술 유형
      const { h, hospital } = rng.weighted(open.map((o) => [o, o.h.demand] as const));
      const sub = rng.weighted(h.subcategories.map((s) => [s, SUBCATEGORY_DEMAND[s] ?? 1] as const));
      const proc = rng.weighted(
        procedureTypes.filter((p) => p.subcategory_id === sub).map((p) => [p, procWeight.get(p.id) ?? 1] as const)
      );

      const duration = proc.default_minutes;
      const latestStart = Math.min(17 * 60 + 30, 19 * 60 + 30 - duration); // 19:30 전에 끝나도록
      const slots = Math.floor((latestStart - 10 * 60) / 30);
      const startMin = 10 * 60 + rng.int(0, Math.max(0, slots)) * 30;
      const startsAt = date + startMin * MIN;

      const language = rng.weighted(LANGUAGE_DEMAND) as Language;
      const nationality = rng.weighted(NATIONALITIES[language] as readonly (readonly [string, number])[]);
      const source = rng.chance(0.75) ? "app" : "manual";

      // 접수 시각: 앱 예약은 2~14일 전, 수동 입력은 반나절~4일 전. 데모 시작보다 앞이어야 함
      const lead = source === "app" ? rng.int(2 * 24, 14 * 24) * HOUR : rng.int(12, 96) * HOUR;
      let receivedAt = startsAt - lead - rng.int(0, 59) * MIN;
      receivedAt = Math.min(receivedAt, now - rng.int(1, 30) * HOUR);
      receivedAt = Math.max(receivedAt, kst(2026, 10, 20, 9));

      const tags: SpecialTag[] = [];
      if (rng.chance(0.25)) tags.push("companion");
      if (proc.is_surgery && rng.chance(0.35)) tags.push("recovery_care");
      if (rng.chance(0.02)) tags.push("wheelchair");
      if (rng.chance(0.03)) {
        tags.push("minor");
        if (!tags.includes("companion")) tags.push("companion");
      }

      out.push({
        id: rng.uuid(),
        hospital_id: hospital.id,
        procedure_type_id: proc.id,
        starts_at: iso(startsAt),
        duration_minutes: duration,
        language,
        patient_nationality: nationality,
        is_first_visit: rng.chance(0.6),
        special_tags: tags,
        notes: pickNote(rng, tags, proc.is_surgery),
        source,
        status: "unassigned",
        received_at: iso(receivedAt),
      });
    }
  }

  // 데모 시작(11/5 09:00) 시점에 진행 중인 요청 2건: 9시 정각 시작
  const today = out.filter((r) => Date.parse(r.starts_at) >= kst(2026, 11, 5) && Date.parse(r.starts_at) < kst(2026, 11, 6));
  today.slice(0, 2).forEach((r) => {
    const start = kst(2026, 11, 5, 9, 0);
    r.starts_at = iso(start);
    r.received_at = iso(Math.min(Date.parse(r.received_at), start - 2 * DAY));
  });

  return out.sort((a, b) => a.starts_at.localeCompare(b.starts_at));
}

function pickNote(rng: Rng, tags: SpecialTag[], surgery: boolean) {
  if (tags.includes("minor")) return "미성년자, 보호자 동행";
  if (tags.includes("wheelchair")) return "휠체어 이동 지원 필요";
  if (tags.includes("recovery_care")) return rng.pick(["회복실 안내까지 통역 요청", "수술 후 주의사항 설명 포함"]);
  if (tags.includes("companion")) return rng.pick(["동행인 1명", "동행인 2명, 가족"]);
  if (surgery && rng.chance(0.2)) return "수술 전 상담 포함";
  if (rng.chance(0.08)) return "비용 상담 통역 포함";
  return null;
}

// ─────────────────────────────────────────────
// 배정
// ─────────────────────────────────────────────

type Bucket = "past" | "in_progress" | "within24" | "within72" | "later";

function bucketOf(start: number, end: number, now: number): Bucket {
  if (end <= now) return "past";
  if (start <= now) return "in_progress";
  if (start - now <= 24 * HOUR) return "within24";
  if (start - now <= 72 * HOUR) return "within72";
  return "later";
}

const ASSIGN_PROBABILITY: Record<Bucket, number> = {
  past: 0.94,
  in_progress: 1,
  within24: 0.8,
  within72: 0.8,
  later: 0.82,
};

function assignAll(
  rng: Rng,
  requests: SeedData["requests"],
  interpreters: Interpreter[],
  hospitals: Hospital[],
  procedureTypes: ProcedureType[],
  now: number
) {
  const assignments: Assignment[] = [];
  const checkins: SeedData["checkins"] = [];
  const bookings = new Map<string, Booking[]>(interpreters.map((i) => [i.id, []]));
  const procById = new Map(procedureTypes.map((p) => [p.id, p]));
  const hospitalById = new Map(hospitals.map((h) => [h.id, h]));
  let noShows = 0;
  let futureDeclines = 0;
  let openRecruits = 0;
  // 모집·예비 기록은 따로 난수를 써서, 원래 데이터(요청·배정·체크인)는 예전과 똑같이 나오게 해요
  const rx = createRng(0x5eed7);

  for (const r of requests) {
    const start = Date.parse(r.starts_at);
    const end = start + r.duration_minutes * MIN;
    const bucket = bucketOf(start, end, now);
    const proc = procById.get(r.procedure_type_id)!;
    const received = Date.parse(r.received_at);

    const feasible = interpreters.filter((it) =>
      isFeasible(it, r.language, proc.is_surgery, start, end, r.hospital_id, bookings.get(it.id)!, hospitalById)
    );

    const wantAssign = rng.chance(ASSIGN_PROBABILITY[bucket]);
    let chosen = wantAssign && feasible.length ? rng.pick(feasible) : null;
    // 진행 중인 요청은 반드시 통역사가 있어야 함: 일정 겹침만 피하고 언어 맞는 사람으로
    if (bucket === "in_progress" && !chosen) {
      chosen =
        rng.pick(
          interpreters.filter(
            (it) =>
              it.languages.some(
                (l) => l.language === r.language && (!proc.is_surgery || l.grade === "S" || l.grade === "A")
              ) &&
              bookings.get(it.id)!.every((b) => end <= b.start || b.end <= start)
          )
        ) ?? null;
    }

    // 배정 확정 시각: 접수 후, 시작 1시간 전, 데모 시작 전
    const confirmUpper = Math.min(start - HOUR, now - 10 * MIN);
    const confirmAt = (offsetMin: number) =>
      Math.max(received + 10 * MIN, Math.min(received + offsetMin * MIN, confirmUpper));

    // 거절 이력: 다른 통역사가 먼저 거절
    const declineHistory =
      (bucket === "past" && chosen && rng.chance(0.1)) ||
      (bucket === "within72" && !chosen && futureDeclines < 3 && feasible.length > 0);
    if (declineHistory) {
      const other = rng.pick(interpreters.filter((it) => it.id !== chosen?.id && it.languages.some((l) => l.language === r.language)));
      if (other) {
        const c = confirmAt(rng.int(20, 300));
        assignments.push(
          makeAssignment(rng, r.id, other.id, "declined", c, Math.min(c + rng.int(15, 240) * MIN, now - 5 * MIN), rng.pick(DECLINE_REASONS))
        );
        if (bucket === "within72") futureDeclines++;
      }
    }

    if (!chosen && bucket === "within72" && openRecruits < 2 && feasible.length >= 2) {
      // 데모 시작 시점에 모집 중인 요청: 몇 분 전에 모집을 시작했고 지원이 들어오는 중
      const started = now - rx.int(2, 4) * MIN;
      r.recruit_started_at = iso(started);
      r.recruit_closes_at = iso(started + 10 * MIN);
      rx.shuffle(feasible).slice(0, Math.min(3, feasible.length)).forEach((it) => {
        const at = started + rx.int(0, Math.floor((now - started) / MIN)) * MIN;
        assignments.push({ ...makeAssignment(rx, r.id, it.id, "applied", at, null, null), applied_at: iso(at) });
      });
      openRecruits++;
      continue;
    }

    if (!chosen) {
      // 과거에 끝까지 배정되지 않은 요청 = 통역 없이 진행됨 (미배정률에 반영)
      if (bucket === "past") {
        r.status = "completed";
        r.notes = "통역사 미배정으로 통역 없이 진행";
        if (noShows < 2 && feasible.length) {
          // 펑크: 수락했다가 당일 나타나지 않음
          const it = rng.pick(feasible);
          const c = confirmAt(rng.int(60, 1200));
          assignments.push(makeAssignment(rng, r.id, it.id, "no_show", c, Math.min(c + rng.int(30, 300) * MIN, start - 30 * MIN), "emergency"));
          r.notes = "통역사 당일 불참(펑크)으로 통역 없이 진행";
          noShows++;
        }
      }
      continue;
    }

    bookings.get(chosen.id)!.push({ start, end, hospitalId: r.hospital_id });
    const confirmedAt = confirmAt(rng.int(20, 1800));

    if (bucket === "past" || bucket === "in_progress") {
      const responded = Math.min(confirmedAt + rng.int(15, 480) * MIN, start - 20 * MIN);
      const a = makeAssignment(rng, r.id, chosen.id, "accepted", confirmedAt, Math.max(responded, confirmedAt + MIN), null);
      assignments.push(a);

      const late = rng.chance(0.12);
      const checkedIn = late ? start + rng.int(5, 25) * MIN : start - rng.int(5, 20) * MIN;
      if (bucket === "past") {
        r.status = "completed";
        const checkedOut = end + rng.int(-15, 30) * MIN;
        checkins.push({
          id: rng.uuid(),
          assignment_id: a.id,
          checked_in_at: iso(checkedIn),
          checked_out_at: iso(Math.min(Math.max(checkedOut, checkedIn + 20 * MIN), now - MIN)),
          completed_by: rng.chance(0.06) ? "operator" : "interpreter",
        });
      } else {
        r.status = "in_progress";
        checkins.push({
          id: rng.uuid(),
          assignment_id: a.id,
          checked_in_at: iso(Math.min(start - 10 * MIN, now - MIN)),
          checked_out_at: null,
          completed_by: null,
        });
      }
    } else {
      r.status = "assigned";
      // 예전 난수 순서를 지키려고 그대로 뽑되, 모집 방식에는 수락 대기가 없어 쓰지 않아요
      const waiting = bucket !== "later" && rng.chance(0.2);
      if (!waiting) rng.int(15, 600);
      // 모집 후 점수 확정: 모집을 마감하며 1위를 확정하고 2·3위를 예비로
      const window = start - confirmedAt >= 24 * HOUR ? 10 : start - confirmedAt >= 3 * HOUR ? 5 : 2;
      const opened = confirmedAt - window * MIN;
      r.recruit_started_at = iso(opened);
      r.recruit_closes_at = iso(confirmedAt);
      r.recruit_closed_at = iso(confirmedAt);
      const appliedAt = () => opened + rx.int(0, window) * MIN;
      assignments.push({ ...makeAssignment(rng, r.id, chosen.id, "accepted", confirmedAt, confirmedAt, null), applied_at: iso(appliedAt()) });
      rx
        .shuffle(feasible.filter((it) => it.id !== chosen!.id))
        .slice(0, rx.int(0, 2))
        .forEach((it, k) => {
          assignments.push({ ...makeAssignment(rx, r.id, it.id, "standby", confirmedAt, null, null), applied_at: iso(appliedAt()), standby_rank: k + 1 });
        });
    }
  }

  return { assignments, checkins };
}

/**
 * 지난 요청에서 "다른 통역사가 먼저 거절" 기록은 모집 방식에서는 확정 후 취소예요 (신뢰도 감점).
 * 난수를 쓰지 않아 다른 데이터는 그대로예요.
 */
const WITHDRAW_SEED_REASONS = ["schedule_change", "illness", "emergency", "schedule_change"] as const;
function markPastWithdrawals(requests: SeedData["requests"], assignments: Assignment[], now: number) {
  const past = new Set(requests.filter((r) => Date.parse(r.starts_at) < now).map((r) => r.id));
  const confirmed = new Set(assignments.filter((a) => a.status === "accepted").map((a) => a.request_id));
  assignments
    .filter((a) => a.status === "declined" && past.has(a.request_id) && confirmed.has(a.request_id))
    .forEach((a, i) => {
      a.status = "withdrawn";
      a.reason_code = WITHDRAW_SEED_REASONS[i % WITHDRAW_SEED_REASONS.length];
    });
}

/** 모집 창(분): 시작까지 24시간 이상 10분, 3시간 이상 5분, 그보다 짧으면 2분 */
const recruitWindow = (lead: number) => (lead >= 24 * HOUR ? 10 : lead >= 3 * HOUR ? 5 : 2);

/**
 * 모집 방식 기록을 채워요 (대시보드의 지원 0명 비율). 난수를 쓰지 않아 다른 데이터는 그대로예요.
 * - 지난 확정 요청: 확정 시각에 모집을 마감했고, 확정된 통역사는 모집 중에 지원
 * - 곧 시작하는 미배정 요청 중 기록이 없는 두 건: 데모 시작 전에 지원자 없이 마감 (보드의 "지원자 없이 마감")
 */
function addPastRecruitments(requests: SeedData["requests"], assignments: Assignment[], now: number) {
  const byRequest = new Map<string, Assignment[]>();
  for (const a of assignments) byRequest.set(a.request_id, [...(byRequest.get(a.request_id) ?? []), a]);
  for (const r of requests) {
    if (r.recruit_started_at || Date.parse(r.starts_at) > now) continue;
    const chosen = byRequest.get(r.id)?.find((a) => a.status === "accepted");
    if (!chosen) continue;
    const closed = Date.parse(chosen.confirmed_at);
    const window = recruitWindow(Date.parse(r.starts_at) - closed);
    r.recruit_started_at = iso(closed - window * MIN);
    r.recruit_closes_at = iso(closed);
    r.recruit_closed_at = iso(closed);
    chosen.applied_at = iso(closed - Math.ceil(window / 2) * MIN);
  }
  requests
    .filter((r) => r.status === "unassigned" && !r.recruit_started_at && !byRequest.has(r.id) && Date.parse(r.starts_at) > now + 6 * HOUR)
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))
    .slice(0, 2)
    .forEach((r, i) => {
      const opened = now - (50 + i * 40) * MIN;
      const window = recruitWindow(Date.parse(r.starts_at) - opened);
      r.recruit_started_at = iso(opened);
      r.recruit_closes_at = iso(opened + window * MIN);
      r.recruit_closed_at = iso(opened + window * MIN);
    });
}

/**
 * 몇 건을 병원 취소·환자 노쇼로 바꿔요 (대시보드의 보전 건수, 규칙은 lib/requests/cancel.ts). 모두 데모 시작 전에 처리된 것.
 * - 지난 요청: 환자 노쇼 100%
 * - 앞으로의 확정 요청: 오늘 아침 당일 취소 100%, 전날 취소 50%, 사흘 전 취소 0% (설정 기본값과 같아요)
 * 이슈·문의가 달린 요청은 건드리지 않아요. 난수를 쓰지 않아요.
 */
function addPastCancellations(
  requests: SeedData["requests"],
  assignments: Assignment[],
  checkins: SeedData["checkins"],
  tickets: { request_id?: string | null }[],
  now: number
) {
  const withTickets = new Set(tickets.map((t) => t.request_id).filter(Boolean));
  const accepted = new Map(assignments.filter((a) => a.status === "accepted").map((a) => [a.request_id, a]));
  const pool = (status: "completed" | "assigned") =>
    requests
      .filter((r) => r.status === status && accepted.has(r.id) && !withTickets.has(r.id))
      .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
  const past = pool("completed").filter((r) => Date.parse(r.starts_at) < now - 3 * HOUR).reverse();
  const dayStart = (ms: number) => ms - kstMinutes(ms) * MIN;
  const tomorrow = dayStart(now) + DAY;
  const future = pool("assigned");
  const picks = [
    { r: past[0], kind: "patient_no_show", pct: 100, at: (s: number) => s + 20 * MIN, note: "환자가 연락 없이 오지 않음" },
    { r: future.find((r) => dayStart(Date.parse(r.starts_at)) === dayStart(now) && Date.parse(r.starts_at) > now + 2 * HOUR), kind: "hospital_cancel", pct: 100, at: () => now - 20 * MIN, note: "환자 컨디션 문제로 당일 취소" },
    { r: future.find((r) => dayStart(Date.parse(r.starts_at)) === tomorrow), kind: "hospital_cancel", pct: 50, at: () => now - 30 * MIN, note: "환자 항공편 변경" },
    { r: future.find((r) => Date.parse(r.starts_at) >= tomorrow + 2 * DAY), kind: "hospital_cancel", pct: 0, at: () => now - 40 * MIN, note: "환자 일정 변경" },
  ] as const;
  for (const c of picks) {
    if (!c.r) continue;
    const a = accepted.get(c.r.id)!;
    const at = Math.max(c.at(Date.parse(c.r.starts_at)), Date.parse(a.confirmed_at) + MIN);
    c.r.status = "cancelled";
    c.r.cancel_kind = c.kind;
    c.r.cancel_note = c.note;
    c.r.cancelled_at = iso(at);
    c.r.compensation_pct = c.pct;
    c.r.compensated_interpreter_id = c.pct > 0 ? a.interpreter_id : null;
    a.status = "cancelled";
    a.responded_at = iso(at);
    const i = checkins.findIndex((x) => x.assignment_id === a.id);
    if (i >= 0) checkins.splice(i, 1);
  }
}

/**
 * 미배정으로 시작된 요청의 시도 기록 (대시보드 시연용, 맨 뒤에서 만들어 앞 데이터는 그대로예요).
 * 일부는 시도 없이 남겨 "시도 없음"과 "여러 번 시도"가 함께 보이게 해요.
 */
const MISSED_ATTEMPT_PATTERNS: { status: "withdrawn" | "no_show"; reason: string }[][] = [
  [{ status: "withdrawn", reason: "schedule_change" }, { status: "withdrawn", reason: "emergency" }, { status: "withdrawn", reason: "schedule_change" }],
  [{ status: "withdrawn", reason: "illness" }, { status: "no_show", reason: "illness" }],
];

function addMissedAttemptHistory(rng: Rng, requests: SeedData["requests"], assignments: Assignment[], interpreters: Interpreter[]) {
  const targets = requests
    .filter((r) => r.status === "completed" && !assignments.some((a) => a.request_id === r.id))
    .sort((a, b) => Date.parse(b.starts_at) - Date.parse(a.starts_at));

  // 마지막 한 건은 시도 없이 남겨요
  targets.slice(0, Math.min(MISSED_ATTEMPT_PATTERNS.length, targets.length - 1)).forEach((r, i) => {
    const pattern = MISSED_ATTEMPT_PATTERNS[i];
    const start = Date.parse(r.starts_at);
    const received = Date.parse(r.received_at);
    const last = Math.max(received + MIN, start - 30 * MIN);
    const people = interpreters.filter((it) => it.languages.some((l) => l.language === r.language));
    pattern.forEach((attempt, n) => {
      const person = people[n % people.length];
      // 접수와 시작 사이에 순서대로 시도한 것처럼 나눠요
      const at = received + Math.round(((last - received) * (n + 1)) / (pattern.length + 1));
      assignments.push(makeAssignment(rng, r.id, person.id, attempt.status, at, Math.min(at + rng.int(5, 60) * MIN, last), attempt.reason));
    });
    if (pattern.at(-1)?.status === "no_show") r.notes = "통역사 당일 불참(펑크)으로 통역 없이 진행";
  });
}

function makeAssignment(
  rng: Rng,
  requestId: string,
  interpreterId: string,
  status: Assignment["status"],
  confirmedAt: number,
  respondedAt: number | null,
  reasonCode: string | null
): Assignment {
  return {
    id: rng.uuid(),
    request_id: requestId,
    interpreter_id: interpreterId,
    score: null,
    reasons: [],
    relaxed: [],
    status,
    reason_code: reasonCode,
    reason_note: null,
    confirmed_at: iso(confirmedAt),
    responded_at: respondedAt === null ? null : iso(respondedAt),
  };
}

/** 시드용 간단 검사: 언어, 근무 시간, 수술은 S/A, 기존 일정과 이동 여유 */
function isFeasible(
  it: Interpreter,
  language: Language,
  surgery: boolean,
  start: number,
  end: number,
  hospitalId: string,
  booked: Booking[],
  hospitalById: Map<string, Hospital>
) {
  const skill = it.languages.find((l) => l.language === language);
  if (!skill) return false;
  if (surgery && !(skill.grade === "S" || skill.grade === "A")) return false;

  const weekday = kstWeekday(start);
  const s = kstMinutes(start);
  const e = s + (end - start) / MIN;
  if (!it.availability.some((slot) => slot.weekday === weekday && hhmmToMin(slot.start) <= s && e <= hhmmToMin(slot.end))) {
    return false;
  }

  const here = hospitalById.get(hospitalId)!;
  return booked.every((b) => {
    const there = hospitalById.get(b.hospitalId)!;
    const buffer = (b.hospitalId === hospitalId ? SAME_HOSPITAL_BUFFER_MIN : travelMinutes(here, there)) * MIN;
    return end + buffer <= b.start || b.end + buffer <= start;
  });
}

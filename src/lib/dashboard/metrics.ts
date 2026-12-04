/**
 * 대시보드 지표 (PRD 2번, 8-2). 화면과 분리한 순수 함수. 모든 시간은 데모 시계 기준.
 */
import type { AssignmentStatus, RequestSource, RequestStatus, TicketType } from "@/lib/db/types";
import { improvementStats, type SignalTicket } from "@/lib/tickets/logic";
import { DAY, HOUR, kstStartOfDay, kstStartOfWeek } from "@/lib/time";
import { workloadStats } from "@/lib/timeline/logic";

export type MetricAssignment = {
  status: AssignmentStatus;
  reasonCode: string | null;
  confirmedAt: number;
  interpreterId: string;
  /** 모집에 지원한 시각 (모집 방식 이전 배정은 없음) */
  appliedAt?: number | null;
};

export type MetricRequest = {
  id: string;
  status: RequestStatus;
  startsAt: number;
  receivedAt: number;
  source: RequestSource;
  /** 화면에 보여줄 이름: 병원 · 시술 */
  label?: string;
  /** 모집을 마감한 시각 (마감 전·모집 안 함은 null) */
  recruitClosedAt?: number | null;
  /** 병원 취소·환자 노쇼와 보전 비율 */
  cancelKind?: "hospital_cancel" | "patient_no_show" | null;
  compensationPct?: number | null;
  assignments: MetricAssignment[];
};

const isActive = (a: MetricAssignment) => a.status === "proposed" || a.status === "accepted";

/** 시작 시각이 지난 요청 (아직 시작 전인 요청은 미배정률 분모에 넣지 않아요) */
const started = (rows: MetricRequest[], now: number) => rows.filter((r) => r.status !== "cancelled" && r.startsAt <= now);

/** 시술 시작 시점까지 배정되지 않은 요청인지 */
export function isMissed(r: MetricRequest) {
  return !r.assignments.some((a) => isActive(a) && a.confirmedAt <= r.startsAt);
}

const ratio = (part: number, total: number) => (total === 0 ? 0 : Math.round((part / total) * 1000) / 10);

/** 미배정률(메인 지표) = 시작 시점까지 배정 안 된 요청 ÷ 시작된 전체 요청 (%) */
export function unassignedRate(rows: MetricRequest[], now: number) {
  const s = started(rows, now);
  const missed = s.filter(isMissed).length;
  return { rate: ratio(missed, s.length), missed, total: s.length };
}

/** 미배정률 추이: 첫 요청 날부터 데모 시각의 오늘까지 하루 단위 */
export function unassignedTrend(rows: MetricRequest[], now: number) {
  const s = started(rows, now);
  if (s.length === 0) return [];
  const first = Math.min(...s.map((r) => kstStartOfDay(r.startsAt)));
  const today = kstStartOfDay(now);
  const out: { day: number; rate: number; missed: number; total: number }[] = [];
  for (let day = first; day <= today; day += DAY) {
    const inDay = s.filter((r) => r.startsAt >= day && r.startsAt < day + DAY);
    const missed = inDay.filter(isMissed).length;
    out.push({ day, rate: ratio(missed, inDay.length), missed, total: inDay.length });
  }
  return out;
}

/** 평균 배정 소요시간(시간) = 접수 → 배정 확정. 살아 있는 배정만 */
export function averageAssignHours(rows: MetricRequest[]) {
  const hours = rows.flatMap((r) => {
    const a = r.assignments.find(isActive);
    return a && r.status !== "cancelled" ? [(a.confirmedAt - r.receivedAt) / HOUR] : [];
  });
  if (hours.length === 0) return { hours: 0, count: 0 };
  return { hours: Math.round((hours.reduce((s, h) => s + h, 0) / hours.length) * 10) / 10, count: hours.length };
}

export type WorkloadPeriod = "week" | "all";

/** 통역사별 배정 건수 (많은 순) + 편중 지표. 배정 0건인 통역사도 포함 */
export function workload(
  rows: MetricRequest[],
  interpreters: { id: string; name: string }[],
  now: number,
  period: WorkloadPeriod
) {
  const week = kstStartOfWeek(now);
  const counts = new Map(interpreters.map((i) => [i.id, 0]));
  for (const r of rows) {
    if (r.status === "cancelled") continue;
    if (period === "week" && (r.startsAt < week || r.startsAt >= week + 7 * DAY)) continue;
    const a = r.assignments.find(isActive);
    if (a) counts.set(a.interpreterId, (counts.get(a.interpreterId) ?? 0) + 1);
  }
  const list = interpreters
    .map((i) => ({ id: i.id, name: i.name, count: counts.get(i.id) ?? 0 }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "ko"));
  return { list, stats: workloadStats(list.map((x) => x.count)) };
}

export const REASON_LABELS: Record<string, string> = {
  schedule_conflict: "일정 겹침",
  personal: "개인 사정",
  distance: "이동 거리",
  short_notice: "시간 촉박",
  other: "기타",
  emergency: "당일 긴급 상황",
  illness: "건강 문제",
  no_contact: "연락 두절",
};

/** 확정 후 취소 사유 (통역사 앱에서 고른 값) */
export const WITHDRAW_REASON_LABELS: Record<string, string> = {
  schedule_change: "다른 일정",
  illness: "건강 문제",
  emergency: "급한 일",
  other: "기타",
};

/** 사유별 건수 (많은 순) */
function reasonCounts(rows: MetricAssignment[], labels: Record<string, string> = REASON_LABELS) {
  const byReason = new Map<string, number>();
  for (const a of rows) {
    const key = a.reasonCode ?? "other";
    byReason.set(key, (byReason.get(key) ?? 0) + 1);
  }
  return [...byReason]
    .map(([code, count]) => ({ code, label: labels[code] ?? code, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "ko"));
}

/**
 * 확정 후 취소와 펑크는 원인과 대응이 달라 따로 봐요. 둘 다 확정된 뒤에 생겨요.
 * - 확정 후 취소율 = 확정 후 취소 ÷ 확정됐던 배정(확정 + 확정 후 취소 + 펑크)
 * - 펑크율 = 펑크 ÷ 확정됐던 배정
 * 모집 전 거절은 감점·지표에서 빼요 (지원하지 않으면 그만이라서).
 */
export function cancelStats(rows: MetricRequest[]) {
  const all = rows.flatMap((r) => r.assignments);
  const accepted = all.filter((a) => a.status === "accepted").length;
  const withdrawn = all.filter((a) => a.status === "withdrawn");
  const noShow = all.filter((a) => a.status === "no_show");
  const base = accepted + withdrawn.length + noShow.length;
  return {
    withdrawn: { count: withdrawn.length, base, rate: ratio(withdrawn.length, base), reasons: reasonCounts(withdrawn, WITHDRAW_REASON_LABELS) },
    noShow: { count: noShow.length, base, rate: ratio(noShow.length, base), reasons: reasonCounts(noShow) },
  };
}

/** 지원 0명 비율 = 지원자 없이 마감된 모집 ÷ 마감된 모집 */
export function zeroApplicantRate(rows: MetricRequest[]) {
  const closed = rows.filter((r) => r.recruitClosedAt != null);
  const zero = closed.filter((r) => !r.assignments.some((a) => a.appliedAt != null)).length;
  return { rate: ratio(zero, closed.length), zero, total: closed.length };
}

/** 쏠림: 배정 건수 상위 20% 통역사가 맡은 비율 */
export function topShare(counts: number[], top = 0.2) {
  const sorted = [...counts].sort((a, b) => b - a);
  const people = Math.max(1, Math.ceil(sorted.length * top));
  const total = sorted.reduce((s, n) => s + n, 0);
  const taken = sorted.slice(0, people).reduce((s, n) => s + n, 0);
  return { people, of: sorted.length, taken, total, rate: ratio(taken, total) };
}

/** 신뢰도 분포: 구간별 인원 (높은 구간부터) */
export const RELIABILITY_BANDS = [
  { key: "high", label: "90–100", min: 90 },
  { key: "ok", label: "70–89", min: 70 },
  { key: "watch", label: "50–69", min: 50 },
  { key: "low", label: "50 미만", min: -Infinity },
] as const;

export function reliabilityDistribution(people: { id: string; name: string; score: number }[]) {
  const bands = RELIABILITY_BANDS.map((b, i) => {
    const max = i === 0 ? Infinity : RELIABILITY_BANDS[i - 1].min;
    return { key: b.key, label: b.label, count: people.filter((p) => p.score >= b.min && p.score < max).length };
  });
  const lowest = [...people].sort((a, b) => a.score - b.score || a.name.localeCompare(b.name, "ko")).filter((p) => p.score < 100).slice(0, 3);
  const average = people.length === 0 ? 0 : Math.round(people.reduce((s, p) => s + p.score, 0) / people.length);
  return { bands, lowest, average, total: people.length };
}

/** 병원 취소·환자 노쇼 건수와 통역비 보전 (전액·일부·없음, 비율은 설정값) */
export function compensationStats(rows: MetricRequest[]) {
  const cancelled = rows.filter((r) => r.status === "cancelled" && r.cancelKind);
  const pctOf = (r: MetricRequest) => r.compensationPct ?? 0;
  return {
    hospitalCancel: cancelled.filter((r) => r.cancelKind === "hospital_cancel").length,
    patientNoShow: cancelled.filter((r) => r.cancelKind === "patient_no_show").length,
    full: cancelled.filter((r) => pctOf(r) >= 100).length,
    half: cancelled.filter((r) => pctOf(r) > 0 && pctOf(r) < 100).length,
    none: cancelled.filter((r) => pctOf(r) === 0).length,
    total: cancelled.length,
  };
}

/**
 * 미배정률을 올린 요청(시작까지 배정되지 않은 요청)이 시작 전에 몇 번 시도됐고 왜 실패했는지.
 * 시도 = 지원자 없이 마감된 모집, 시작 전에 거절·확정 후 취소·펑크난 배정. 시도 많은 순, 같으면 최근 것부터.
 */
export function missedAttempts(rows: MetricRequest[], now: number) {
  const items = started(rows, now)
    .filter(isMissed)
    .map((r) => {
      const failed = r.assignments.filter((a) => (a.status === "declined" || a.status === "no_show" || a.status === "withdrawn") && a.confirmedAt <= r.startsAt);
      const zeroApplicants = r.recruitClosedAt != null && !r.assignments.some((a) => a.appliedAt != null);
      return {
        id: r.id,
        label: r.label ?? "",
        startsAt: r.startsAt,
        attempts: failed.length + (zeroApplicants ? 1 : 0),
        zeroApplicants,
        withdrawn: failed.filter((a) => a.status === "withdrawn").map((a) => WITHDRAW_REASON_LABELS[a.reasonCode ?? "other"] ?? "기타"),
        declined: failed.filter((a) => a.status === "declined").map((a) => REASON_LABELS[a.reasonCode ?? "other"] ?? "기타"),
        noShow: failed.filter((a) => a.status === "no_show").map((a) => REASON_LABELS[a.reasonCode ?? "other"] ?? "기타"),
      };
    })
    .sort((a, b) => b.attempts - a.attempts || b.startsAt - a.startsAt);
  return {
    items,
    none: items.filter((i) => i.attempts === 0).length,
    once: items.filter((i) => i.attempts === 1).length,
    many: items.filter((i) => i.attempts >= 2).length,
  };
}

/** 유입 경로별 요청 수와 누락률 (시작된 요청 기준) */
export function bySource(rows: MetricRequest[], now: number) {
  return (["app", "manual"] as const).map((source) => {
    const all = rows.filter((r) => r.source === source && r.status !== "cancelled");
    const s = started(all, now);
    const missed = s.filter(isMissed).length;
    return { source, requests: all.length, started: s.length, missed, rate: ratio(missed, s.length) };
  });
}

/**
 * 개선 지표
 * - 가이드북으로 해결된 보고 = "이걸로 해결됐어요" ÷ 보고 시도 전체(해결 + 실제 보고)
 * - 답변 초안 정확도 = 그대로 보내기 ÷ 초안이 있었던 답변
 * - 초안 없음 비율 = 초안이 없었던 답변 ÷ 답변한 문의 전체
 */
export function improvementMetrics(tickets: (SignalTicket & { source: "hospital" | "interpreter" | "system" })[], deflectionCount: number) {
  const reported = tickets.filter((t) => t.source === "interpreter").length;
  const replies = tickets.flatMap((t) => (t.reply ? [t.reply] : []));
  const noDraft = replies.filter((r) => r.method === "no_draft").length;
  const withDraft = replies.length - noDraft;
  const asIs = replies.filter((r) => r.method === "as_is").length;
  return {
    deflection: { count: deflectionCount, attempts: deflectionCount + reported, rate: ratio(deflectionCount, deflectionCount + reported) },
    accuracy: { asIs, withDraft, rate: ratio(asIs, withDraft) },
    noDraft: { count: noDraft, replies: replies.length, rate: ratio(noDraft, replies.length) },
  };
}

/** 유형별 표: 처리 건수와 아직 반영하지 않은 신호. 개선 후보 먼저, 신호 많은 순 */
export function improvementTable(tickets: SignalTicket[]) {
  const stats = new Map(improvementStats(tickets).map((s) => [s.type, s]));
  const handled = new Map<TicketType, number>();
  for (const t of tickets) if (t.handling) handled.set(t.type, (handled.get(t.type) ?? 0) + 1);
  const types = new Set<TicketType>([...stats.keys(), ...handled.keys()]);
  return [...types]
    .map((type) => {
      const s = stats.get(type);
      return {
        type,
        handled: handled.get(type) ?? 0,
        exceptions: s?.exceptions ?? 0,
        edited: s?.edited ?? 0,
        noDraft: s?.noDraft ?? 0,
        total: s?.total ?? 0,
        isCandidate: s?.isCandidate ?? false,
      };
    })
    .sort((a, b) => Number(b.isCandidate) - Number(a.isCandidate) || b.total - a.total || b.handled - a.handled);
}

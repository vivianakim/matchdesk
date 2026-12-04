/**
 * 신뢰도 점수 (가정, 0~100). 프리랜서라 펑크에 벌금을 물릴 수 없어서, 대신 기록을 점수로 남겨
 * 모집 마감 때 확정 순서와 예비 순서에 반영해요. 저장하지 않고 배정·체크인 기록으로 매번 계산해요.
 *
 * 100점에서 시작해 최근 90일 기록으로 빼요.
 * - 펑크(당일 불참) −20
 * - 확정 후 취소: 시작 24시간 이내 −10, 그 전 −4
 * - 늦은 체크인(시작 시각 이후) −3
 * 제시간에 마친 통역 10건마다 +2 회복 (100점을 넘지 않음)
 */
import type { Assignment, Checkin, InterpretationRequest } from "@/lib/db/types";
import { DAY, HOUR } from "@/lib/time";

export const RELIABILITY = {
  windowDays: 90,
  noShow: 20,
  lateCancel: 10,
  earlyCancel: 4,
  lateCancelHours: 24,
  lateCheckin: 3,
  recoverEvery: 10,
  recoverPoints: 2,
  /** 점수에 넣을 때: 이 점수 이하 0, 100점 만점 */
  floorForScore: 50,
} as const;

export type ReliabilityEventKind = "no_show" | "late_cancel" | "early_cancel" | "late_checkin";

export const RELIABILITY_EVENT_LABELS: Record<ReliabilityEventKind, { ko: string; en: string }> = {
  no_show: { ko: "펑크(당일 불참)", en: "No-show" },
  late_cancel: { ko: "확정 후 취소 (24시간 이내)", en: "Cancelled within 24h" },
  early_cancel: { ko: "확정 후 취소", en: "Cancelled after confirmation" },
  late_checkin: { ko: "늦은 체크인", en: "Late check-in" },
};

export type ReliabilityEvent = { kind: ReliabilityEventKind; at: number; requestId: string; points: number };

export type Reliability = {
  score: number;
  events: ReliabilityEvent[];
  /** 기간 안에 제시간에 마친 통역 */
  onTime: number;
  recovered: number;
  /** 기간 안에 확정된 통역(완료·펑크·취소 포함) */
  total: number;
};

export function eventPoints(kind: ReliabilityEventKind) {
  return kind === "no_show"
    ? RELIABILITY.noShow
    : kind === "late_cancel"
      ? RELIABILITY.lateCancel
      : kind === "early_cancel"
        ? RELIABILITY.earlyCancel
        : RELIABILITY.lateCheckin;
}

/** 통역사 한 명의 신뢰도. now 가 없으면 기간 제한 없이 전체 기록으로 */
export function reliabilityOf(
  interpreterId: string,
  assignments: Pick<Assignment, "id" | "request_id" | "interpreter_id" | "status" | "responded_at">[],
  checkinsByAssignment: Map<string, Pick<Checkin, "checked_in_at" | "checked_out_at">>,
  requestsById: Map<string, Pick<InterpretationRequest, "id" | "starts_at">>,
  now?: number
): Reliability {
  const from = now === undefined ? -Infinity : now - RELIABILITY.windowDays * DAY;
  const events: ReliabilityEvent[] = [];
  let onTime = 0;
  let total = 0;

  for (const a of assignments) {
    if (a.interpreter_id !== interpreterId) continue;
    const r = requestsById.get(a.request_id);
    if (!r) continue;
    const start = Date.parse(r.starts_at);
    if (a.status === "no_show") {
      if (start < from || (now !== undefined && start > now + DAY)) continue;
      total++;
      events.push({ kind: "no_show", at: start, requestId: r.id, points: RELIABILITY.noShow });
    } else if (a.status === "withdrawn") {
      const at = a.responded_at ? Date.parse(a.responded_at) : start;
      if (at < from) continue;
      total++;
      const kind = start - at < RELIABILITY.lateCancelHours * HOUR ? "late_cancel" : "early_cancel";
      events.push({ kind, at, requestId: r.id, points: eventPoints(kind) });
    } else if (a.status === "accepted") {
      const c = checkinsByAssignment.get(a.id);
      if (!c?.checked_in_at || start < from) continue;
      total++;
      const inAt = Date.parse(c.checked_in_at);
      if (inAt > start) events.push({ kind: "late_checkin", at: inAt, requestId: r.id, points: RELIABILITY.lateCheckin });
      else if (c.checked_out_at) onTime++;
    }
  }

  const lost = events.reduce((s, e) => s + e.points, 0);
  const recovered = Math.min(lost, Math.floor(onTime / RELIABILITY.recoverEvery) * RELIABILITY.recoverPoints);
  const score = Math.max(0, Math.min(100, 100 - lost + recovered));
  events.sort((x, y) => y.at - x.at);
  return { score, events, onTime, recovered, total };
}

/** 매칭 점수에 넣는 비율: 50점 이하 0 ~ 100점 1 */
export function reliabilityRatio(score: number) {
  return Math.max(0, Math.min(1, (score - RELIABILITY.floorForScore) / (100 - RELIABILITY.floorForScore)));
}

/** 스냅샷 전체에서 통역사별 신뢰도 */
export function reliabilityMap(
  interpreterIds: string[],
  assignments: Pick<Assignment, "id" | "request_id" | "interpreter_id" | "status" | "responded_at">[],
  checkins: Pick<Checkin, "assignment_id" | "checked_in_at" | "checked_out_at">[],
  requests: Pick<InterpretationRequest, "id" | "starts_at">[],
  now?: number
) {
  const byAssignment = new Map(checkins.map((c) => [c.assignment_id, c]));
  const byRequest = new Map(requests.map((r) => [r.id, r]));
  return new Map(interpreterIds.map((id) => [id, reliabilityOf(id, assignments, byAssignment, byRequest, now)]));
}

"use server";

/**
 * 모집 후 점수 확정 (현직자 피드백 반영)
 * 모집 시작 → 해당 언어 조건 맞는 통역사 모두에게 알림 → 정해진 시간 동안 지원 → 마감 때 점수 1위 확정, 2·3위 예비.
 * 점수는 매칭 로직으로 서버에서 다시 계산하고, DB 함수는 상태만 바꿔요.
 */
import type { Language } from "@/lib/db/types";
import { loadMatchingSnapshot } from "@/lib/matching/load";
import { createMatchingContext, type MatchingSnapshot } from "@/lib/matching/context";
import { recommend } from "@/lib/matching/match";
import { DEFAULT_WEIGHTS, type Candidate, type MatchingWeights } from "@/lib/matching/types";
import { rankApplicants, recruitWindowMinutes, simulateApplicants } from "@/lib/recruit/logic";
import { RELIABILITY, type Reliability } from "@/lib/interpreters/reliability";
import { createServerSupabase } from "@/lib/supabase/server";
import { MINUTE } from "@/lib/time";
import type { ActionResult } from "./demo";

const ms = (s: string | null | undefined) => (s ? Date.parse(s) : null);

async function demoNow() {
  const { data, error } = await createServerSupabase().from("demo_state").select("now_at").single();
  if (error || !data) throw new Error("데모 시각을 불러오지 못했어요");
  return Date.parse(data.now_at as string);
}

/** 모집 대상: 언어·수술 등급·일정 겹침·이동 시간·이 요청 거절/펑크 이력으로 거름 (주간 근무 시간표는 보지 않음) */
function pool(ctx: ReturnType<typeof createMatchingContext>, requestId: string, onlyIds?: Set<string>) {
  const input = ctx.inputFor(requestId);
  input.ignoreAvailability = true;
  if (onlyIds) input.interpreters = input.interpreters.filter((i) => onlyIds.has(i.id));
  return { input, result: recommend(input, Number.POSITIVE_INFINITY) };
}

export type RecruitApplicant = {
  candidate: Candidate;
  appliedAt: number;
  status: string;
  standbyRank: number | null;
  /** 신뢰도 감점 기록 요약 (없으면 null) */
  history: string | null;
};

/** 예: "최근 90일 펑크 1 · 늦은 체크인 2" */
function historyOf(rel: Reliability | undefined) {
  if (!rel || rel.events.length === 0) return null;
  const n = (k: string[]) => rel.events.filter((e) => k.includes(e.kind)).length;
  const parts = [
    n(["no_show"]) && `펑크 ${n(["no_show"])}`,
    n(["late_cancel", "early_cancel"]) && `확정 후 취소 ${n(["late_cancel", "early_cancel"])}`,
    n(["late_checkin"]) && `늦은 체크인 ${n(["late_checkin"])}`,
  ].filter(Boolean);
  return `최근 ${RELIABILITY.windowDays}일 ${parts.join(" · ")}`;
}
export type RecruitView = {
  state: "idle" | "open" | "closed";
  now: number;
  startedAt: number | null;
  closesAt: number | null;
  closedAt: number | null;
  /** 지금 모집을 시작하면 쓸 모집 시간 (분, 0 = 첫 지원자 바로 확정) */
  windowMinutes: number;
  /** 모집 대상 인원 */
  eligibleCount: number;
  excludedCounts: Partial<Record<string, number>>;
  /** 지금까지 들어온 지원 (점수순). 마감 뒤에는 확정·예비·미선정 결과 */
  applicants: RecruitApplicant[];
  weights: MatchingWeights;
  /** 이 요청을 펑크·거절한 통역사 */
  excludedNames: string[];
};

function applicantsOf(snapshot: MatchingSnapshot, requestId: string, since: number | null, now: number) {
  return snapshot.assignments.filter(
    (a) =>
      a.request_id === requestId &&
      a.applied_at &&
      Date.parse(a.applied_at) <= now &&
      (since === null || Date.parse(a.applied_at) >= since) &&
      ["applied", "standby", "not_selected", "accepted"].includes(a.status)
  );
}

/** 요청 상세 패널: 모집 상태와 지원자 */
export async function getRecruitment(requestId: string): Promise<ActionResult<RecruitView>> {
  try {
    const [snapshot, now] = await Promise.all([loadMatchingSnapshot(), demoNow()]);
    const ctx = createMatchingContext(snapshot);
    const r = ctx.requestById.get(requestId);
    if (!r) return { ok: false, error: "요청을 찾을 수 없어요" };
    const startedAt = ms(r.recruit_started_at);
    const closesAt = ms(r.recruit_closes_at);
    const closedAt = ms(r.recruit_closed_at);
    const state = closesAt === null ? "idle" : closedAt === null ? "open" : "closed";

    const all = pool(ctx, requestId);
    const rows = state === "idle" ? [] : applicantsOf(snapshot, requestId, startedAt, now);
    const scored = rows.length ? pool(ctx, requestId, new Set(rows.map((a) => a.interpreter_id))).result.candidates : [];
    const byId = new Map(scored.map((c) => [c.interpreter.id, c]));
    const applicants = rows
      .flatMap((a) => {
        const c = byId.get(a.interpreter_id);
        return c
          ? [
              {
                candidate: c,
                appliedAt: Date.parse(a.applied_at!),
                status: a.status,
                standbyRank: a.standby_rank ?? null,
                history: historyOf(ctx.reliability.get(a.interpreter_id)),
              },
            ]
          : [];
      })
      .sort((x, y) => y.candidate.score - x.candidate.score || x.appliedAt - y.appliedAt);

    const nameById = new Map(snapshot.interpreters.map((i) => [i.id, i.name]));
    return {
      ok: true,
      data: {
        state,
        now,
        startedAt,
        closesAt,
        closedAt,
        windowMinutes: recruitWindowMinutes(Date.parse(r.starts_at), now),
        eligibleCount: all.result.eligibleCount,
        excludedCounts: all.result.excludedCounts,
        applicants,
        weights: all.input.weights ?? DEFAULT_WEIGHTS,
        excludedNames: [...(all.input.excludeInterpreterIds ?? [])].map((id) => nameById.get(id) ?? id),
      },
    };
  } catch (e) {
    console.error(e);
    return { ok: false, error: "모집 정보를 불러오지 못했어요" };
  }
}

/** 모집 시작. 데모에서는 조건 맞는 통역사 일부가 모집 시간 안에 지원하도록 미리 정해 둬요 */
export async function startRecruitment(requestId: string): Promise<ActionResult<{ windowMinutes: number; notified: number }>> {
  try {
    const [snapshot, now] = await Promise.all([loadMatchingSnapshot(), demoNow()]);
    const ctx = createMatchingContext(snapshot);
    const r = ctx.requestById.get(requestId);
    if (!r) return { ok: false, error: "요청을 찾을 수 없어요" };
    const { result } = pool(ctx, requestId);
    const ids = result.candidates.map((c) => c.interpreter.id);
    if (ids.length === 0) return { ok: false, error: "조건에 맞는 통역사가 없어요. 언어·등급·일정을 확인해 주세요" };

    const windowMinutes = recruitWindowMinutes(Date.parse(r.starts_at), now);
    const applicants = simulateApplicants(ids, `${requestId}:${now}`, now, windowMinutes);
    const { error } = await createServerSupabase().rpc("start_recruitment", {
      p_request_id: requestId,
      p_closes_at: new Date(now + windowMinutes * MINUTE).toISOString(),
      p_applicants: applicants.map((a) => ({ interpreter_id: a.interpreterId, applied_at: new Date(a.appliedAt).toISOString() })),
      p_notify: ids,
    });
    if (error) return { ok: false, error: error.hint || "모집을 시작하지 못했어요" };

    // 1시간 미만: 모집 없이 첫 지원자 바로 확정 (현장 선착순과 같음)
    if (windowMinutes === 0) {
      const res = await closeRecruitment(requestId);
      if (!res.ok) return res;
    }
    return { ok: true, data: { windowMinutes, notified: ids.length } };
  } catch (e) {
    console.error(e);
    return { ok: false, error: "모집을 시작하지 못했어요" };
  }
}

/**
 * 마감: 지금까지 들어온 지원자를 점수로 줄 세워 1위 확정, 2·3위 예비.
 * winnerId 를 주면 운영자 예외로 그 지원자를 확정 (나머지는 점수순 예비).
 */
export async function closeRecruitment(
  requestId: string,
  winnerId?: string
): Promise<ActionResult<{ winnerId: string | null; winnerName: string | null; standby: string[] }>> {
  try {
    const [snapshot, now] = await Promise.all([loadMatchingSnapshot(), demoNow()]);
    const ctx = createMatchingContext(snapshot);
    const r = ctx.requestById.get(requestId);
    if (!r) return { ok: false, error: "요청을 찾을 수 없어요" };
    const startedAt = ms(r.recruit_started_at);
    const closesAt = ms(r.recruit_closes_at);
    const rows = applicantsOf(snapshot, requestId, startedAt, now).filter((a) => a.status === "applied");
    const scored = rows.length ? pool(ctx, requestId, new Set(rows.map((a) => a.interpreter_id))).result.candidates : [];
    const byId = new Map(scored.map((c) => [c.interpreter.id, c]));
    const ranked = rankApplicants(
      rows.flatMap((a) => {
        const c = byId.get(a.interpreter_id);
        return c ? [{ interpreterId: a.interpreter_id, appliedAt: Date.parse(a.applied_at!), score: c.score }] : [];
      }),
      startedAt !== null && closesAt !== null && closesAt === startedAt
    );
    const order = winnerId
      ? [ranked.order.find((a) => a.interpreterId === winnerId), ...ranked.order.filter((a) => a.interpreterId !== winnerId)].filter(Boolean)
      : ranked.order;
    if (winnerId && !order[0]) return { ok: false, error: "지원한 통역사만 확정할 수 있어요" };
    const winner = order[0] ?? null;
    const standby = order.slice(1, 3).map((a) => a!.interpreterId);
    const wc = winner ? byId.get(winner.interpreterId)! : null;

    const { error } = await createServerSupabase().rpc("finalize_recruitment", {
      p_request_id: requestId,
      p_winner: winner?.interpreterId ?? null,
      p_score: wc?.score ?? null,
      p_reasons: wc?.reasons ?? [],
      p_standby: standby,
    });
    if (error) return { ok: false, error: error.hint || "마감하지 못했어요" };
    return {
      ok: true,
      data: { winnerId: wc?.interpreter.id ?? null, winnerName: wc?.interpreter.name ?? null, standby: standby.map((id) => byId.get(id)?.interpreter.name ?? id) },
    };
  } catch (e) {
    console.error(e);
    return { ok: false, error: "마감하지 못했어요" };
  }
}

/** 마감 시각이 지난 모집을 모두 마감 (빨리감기 뒤에 불러요) */
export async function closeDueRecruitments(): Promise<ActionResult<number>> {
  try {
    const db = createServerSupabase();
    const now = await demoNow();
    const { data, error } = await db
      .from("requests")
      .select("id")
      .is("recruit_closed_at", null)
      .not("recruit_closes_at", "is", null)
      .lte("recruit_closes_at", new Date(now).toISOString());
    if (error) return { ok: false, error: "마감할 모집을 찾지 못했어요" };
    let n = 0;
    for (const row of data ?? []) {
      const res = await closeRecruitment(row.id as string);
      if (res.ok) n++;
    }
    return { ok: true, data: n };
  } catch (e) {
    console.error(e);
    return { ok: false, error: "모집을 마감하지 못했어요" };
  }
}

/** 통역사 지원 / 지원 취소 */
export async function applyToRecruitment(requestId: string, interpreterId: string, withdraw = false): Promise<ActionResult<null>> {
  if (!withdraw) {
    // 조건(언어·등급·일정 겹침·이동 시간)에 맞는지 서버에서 다시 확인
    const snapshot = await loadMatchingSnapshot();
    const ctx = createMatchingContext(snapshot);
    if (!ctx.requestById.get(requestId)) return { ok: false, error: "요청을 찾을 수 없어요" };
    const ok = pool(ctx, requestId, new Set([interpreterId])).result.candidates.length > 0;
    if (!ok) return { ok: false, error: "이 요청은 조건(언어·등급·일정)이 맞지 않아 지원할 수 없어요" };
  }
  const { error } = await createServerSupabase().rpc("apply_recruitment", {
    p_request_id: requestId,
    p_interpreter_id: interpreterId,
    p_withdraw: withdraw,
  });
  if (error) return { ok: false, error: error.hint || (withdraw ? "지원을 취소하지 못했어요" : "지원하지 못했어요") };
  return { ok: true, data: null };
}

export type OpenRecruitment = {
  requestId: string;
  hospitalName: string;
  hospitalDistrict: string;
  hospitalNeighborhood: string;
  procedureName: string;
  procedureNameEn: string;
  isSurgery: boolean;
  isFirstVisit: boolean;
  language: Language;
  patientNationality: string;
  startsAt: number;
  durationMinutes: number;
  closesAt: number;
  applicantCount: number;
  /** 내 상태: 지원 전 / 지원함 */
  mine: "none" | "applied";
};
export type RecruitResult = {
  requestId: string;
  hospitalName: string;
  procedureName: string;
  procedureNameEn: string;
  startsAt: number;
  closedAt: number;
  result: "confirmed" | "standby" | "not_selected";
  standbyRank: number | null;
};

/** 통역사 앱: 내가 지원할 수 있는 모집과 최근 결과 */
export async function getRecruitmentsFor(interpreterId: string): Promise<ActionResult<{ now: number; open: OpenRecruitment[]; results: RecruitResult[] }>> {
  try {
    const [snapshot, now] = await Promise.all([loadMatchingSnapshot(), demoNow()]);
    const ctx = createMatchingContext(snapshot);
    const open: OpenRecruitment[] = [];
    const results: RecruitResult[] = [];
    for (const r of snapshot.requests) {
      if (!r.recruit_closes_at || !r.recruit_started_at) continue;
      const startedAt = Date.parse(r.recruit_started_at);
      const hospital = ctx.hospitalsById.get(r.hospital_id);
      const procedure = ctx.procedureById.get(r.procedure_type_id);
      if (!hospital || !procedure) continue;
      const mineRow = snapshot.assignments.find(
        (a) => a.request_id === r.id && a.interpreter_id === interpreterId && a.applied_at && Date.parse(a.applied_at) >= startedAt
      );
      if (!r.recruit_closed_at && r.status === "unassigned") {
        const mine = mineRow?.status === "applied" ? "applied" : "none";
        if (mine === "none" && pool(ctx, r.id, new Set([interpreterId])).result.candidates.length === 0) continue;
        open.push({
          requestId: r.id,
          hospitalName: hospital.name,
          hospitalDistrict: hospital.district,
          hospitalNeighborhood: hospital.neighborhood,
          procedureName: procedure.name,
          procedureNameEn: procedure.name_en ?? procedure.name,
          isSurgery: procedure.is_surgery,
          isFirstVisit: r.is_first_visit,
          language: r.language,
          patientNationality: r.patient_nationality,
          startsAt: Date.parse(r.starts_at),
          durationMinutes: r.duration_minutes,
          closesAt: Date.parse(r.recruit_closes_at),
          applicantCount: applicantsOf(snapshot, r.id, startedAt, now).filter((a) => a.status === "applied").length,
          mine,
        });
      } else if (r.recruit_closed_at && mineRow && ["accepted", "standby", "not_selected"].includes(mineRow.status)) {
        const closedAt = Date.parse(r.recruit_closed_at);
        if (now - closedAt > 2 * 24 * 60 * MINUTE) continue;
        results.push({
          requestId: r.id,
          hospitalName: hospital.name,
          procedureName: procedure.name,
          procedureNameEn: procedure.name_en ?? procedure.name,
          startsAt: Date.parse(r.starts_at),
          closedAt,
          result: mineRow.status === "accepted" ? "confirmed" : (mineRow.status as "standby" | "not_selected"),
          standbyRank: mineRow.standby_rank ?? null,
        });
      }
    }
    open.sort((a, b) => a.closesAt - b.closesAt);
    results.sort((a, b) => b.closedAt - a.closedAt);
    results.splice(5);
    return { ok: true, data: { now, open, results } };
  } catch (e) {
    console.error(e);
    return { ok: false, error: "모집 중인 요청을 불러오지 못했어요" };
  }
}

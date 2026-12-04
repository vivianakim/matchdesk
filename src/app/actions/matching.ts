"use server";

import type { Language, ProcedureSubcategoryId, RequestSource } from "@/lib/db/types";
import { loadMatchingSnapshot } from "@/lib/matching/load";
import { createMatchingContext, type MatchingSnapshot } from "@/lib/matching/context";
import { describeRelaxed, recommend } from "@/lib/matching/match";
import { DEFAULT_WEIGHTS, type MatchingResult, type MatchingWeights } from "@/lib/matching/types";
import { createServerSupabase } from "@/lib/supabase/server";
import type { ActionResult } from "./demo";

export type MatchingPreviewItem = {
  request: {
    id: string;
    hospitalName: string;
    procedureName: string;
    subcategoryId: ProcedureSubcategoryId;
    isSurgery: boolean;
    language: Language;
    startsAt: string;
    durationMinutes: number;
    isFirstVisit: boolean;
    patientNationality: string;
    notes: string | null;
    source: RequestSource;
    receivedAt: string;
    /** 이 요청을 거절·펑크한 통역사 이름 */
    declinedBy: string[];
  };
  result: MatchingResult;
  /** 계산에 쓴 가중치 (항목별 만점 표시용) */
  weights: MatchingWeights;
};

function buildItem(
  ctx: ReturnType<typeof createMatchingContext>,
  snapshot: MatchingSnapshot,
  requestId: string
): MatchingPreviewItem {
  const input = ctx.inputFor(requestId);
  const r = input.request;
  const nameById = new Map(snapshot.interpreters.map((i) => [i.id, i.name]));
  return {
    request: {
      id: r.id,
      hospitalName: input.hospital.name,
      procedureName: input.procedure.name,
      subcategoryId: input.procedure.subcategory_id,
      isSurgery: input.procedure.is_surgery,
      language: r.language,
      startsAt: r.starts_at,
      durationMinutes: r.duration_minutes,
      isFirstVisit: r.is_first_visit,
      patientNationality: r.patient_nationality,
      notes: r.notes,
      source: r.source,
      receivedAt: r.received_at,
      declinedBy: [...(input.excludeInterpreterIds ?? [])].map((id) => nameById.get(id) ?? id),
    },
    result: recommend(input),
    weights: input.weights ?? DEFAULT_WEIGHTS,
  };
}

/** 옆 패널용: 요청 하나의 상세 + 후보 TOP 5 */
export async function getRecommendation(requestId: string): Promise<ActionResult<MatchingPreviewItem>> {
  try {
    const snapshot = await loadMatchingSnapshot();
    const ctx = createMatchingContext(snapshot);
    return { ok: true, data: buildItem(ctx, snapshot, requestId) };
  } catch (e) {
    console.error(e);
    return { ok: false, error: "후보를 불러오지 못했어요" };
  }
}

/**
 * 배정 확정. 서버에서 매칭을 다시 계산해 그 통역사가 여전히 후보인지 확인하고,
 * 점수·추천 이유·완화 항목은 서버 계산값으로 저장해요.
 */
export async function assignInterpreter(
  requestId: string,
  interpreterId: string
): Promise<ActionResult<{ assignmentId: string; interpreterId: string; interpreterName: string }>> {
  try {
    const snapshot = await loadMatchingSnapshot();
    const ctx = createMatchingContext(snapshot);
    const request = ctx.requestById.get(requestId);
    if (!request) return { ok: false, error: "요청을 찾을 수 없어요" };
    if (request.status !== "unassigned") return { ok: false, error: "이미 배정됐거나 진행 중인 요청이에요" };

    const all = recommend(ctx.inputFor(requestId), Number.POSITIVE_INFINITY);
    const candidate = all.candidates.find((c) => c.interpreter.id === interpreterId);
    if (!candidate) {
      return { ok: false, error: "그 사이 조건이 바뀌어 배정할 수 없어요. 후보를 다시 확인해 주세요" };
    }

    const { data, error } = await createServerSupabase().rpc("assign_request", {
      p_request_id: requestId,
      p_interpreter_id: interpreterId,
      p_score: candidate.score,
      p_reasons: candidate.reasons,
      p_relaxed: candidate.relaxed.map(describeRelaxed),
    });
    if (error) return { ok: false, error: error.hint || "배정하지 못했어요" };

    return {
      ok: true,
      data: { assignmentId: data as string, interpreterId, interpreterName: candidate.interpreter.name },
    };
  } catch (e) {
    console.error(e);
    return { ok: false, error: "배정하지 못했어요" };
  }
}

/** 운영자 '완료' 처리: 체크아웃을 놓친 통역을 완료로 (방문으로 셈) */
export async function operatorComplete(requestId: string): Promise<ActionResult<string>> {
  const { data, error } = await createServerSupabase().rpc("operator_complete", { p_request_id: requestId });
  if (error) return { ok: false, error: error.hint || "완료로 바꾸지 못했어요" };
  return { ok: true, data: data as string };
}

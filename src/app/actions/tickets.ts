"use server";

import { randomUUID } from "node:crypto";
import { createServerSupabase } from "@/lib/supabase/server";
import type { ImprovementTarget, ReplyMethod, TicketType } from "@/lib/db/types";
import type { ActionResult } from "./demo";

/** 처리 시작: 처리 전 → 처리 중 */
export async function startTicket(ticketId: string): Promise<ActionResult<null>> {
  const { error } = await createServerSupabase().rpc("start_ticket", { p_ticket_id: ticketId });
  if (error) return { ok: false, error: error.hint || "처리 중으로 바꾸지 못했어요" };
  return { ok: true, data: null };
}

/** 처리 완료: 규정대로(코멘트 선택) / 예외 적용(사유 필수) */
export async function resolveTicket(input: {
  ticketId: string;
  handling: "as_rule" | "exception";
  note: string;
}): Promise<ActionResult<null>> {
  const { error } = await createServerSupabase().rpc("resolve_ticket", {
    p_ticket_id: input.ticketId,
    p_handling: input.handling,
    p_note: input.note,
  });
  if (error) return { ok: false, error: error.hint || "처리 완료로 바꾸지 못했어요" };
  return { ok: true, data: null };
}

/** 문의에 답변 보내기: 그대로 / 고쳐서 / 직접 / 초안 없음 */
export async function sendTicketReply(input: {
  ticketId: string;
  draftId: string | null;
  method: ReplyMethod;
  text: string;
}): Promise<ActionResult<null>> {
  const { error } = await createServerSupabase().rpc("send_ticket_reply", {
    p_ticket_id: input.ticketId,
    p_draft_id: input.draftId,
    p_method: input.method,
    p_text: input.text,
  });
  if (error) return { ok: false, error: error.hint || "답변을 보내지 못했어요" };
  return { ok: true, data: null };
}

export type DocEditInput = {
  doc: "guide" | "manual" | "template";
  /** 없으면 새 가이드북 항목이나 새 답변 템플릿 */
  key: string | null;
  title: string | null;
  body: string;
  issueTypes: TicketType[];
};

/** 개선 후보 처리: 문서 수정(또는 반영 안 함), 이력 남기기, 신호 카운트 0으로 */
export async function applyImprovement(input: {
  type: TicketType;
  target: ImprovementTarget;
  summary: string;
  edits: DocEditInput[];
}): Promise<ActionResult<null>> {
  const { error } = await createServerSupabase().rpc("apply_improvement", {
    p_type: input.type,
    p_target: input.target,
    p_summary: input.summary,
    p_edits: input.edits.map((e) => ({
      doc: e.doc,
      key: e.key ?? `custom-${randomUUID()}`,
      title: e.title,
      body: e.body,
      issue_types: e.issueTypes,
    })),
  });
  if (error) return { ok: false, error: error.hint || "반영하지 못했어요" };
  return { ok: true, data: null };
}

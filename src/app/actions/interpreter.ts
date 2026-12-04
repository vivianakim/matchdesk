"use server";

import { createServerSupabase } from "@/lib/supabase/server";
import type { ActionResult } from "./demo";
import type { DeclineReasonCode, IssueTypeCode, RespondErrorCode, WithdrawReasonCode } from "@/lib/interpreter/constants";

type Result<T> = ActionResult<T> & { code?: RespondErrorCode };

const DB_ERRORS: Record<string, RespondErrorCode> = {
  assignment_not_found: "not_found",
  assignment_already_answered: "already_answered",
  invalid_reason: "invalid_reason",
  reason_note_required: "note_required",
  assignment_not_accepted: "not_accepted",
  too_early: "too_early",
  too_late: "too_late",
  already_checked_in: "already_checked_in",
  not_checked_in: "not_checked_in",
  already_checked_out: "already_checked_out",
  invalid_issue_type: "invalid_issue",
  invalid_urgency: "invalid_issue",
  not_found: "not_found",
  note_required: "note_required",
};

async function call<T>(fn: string, args: Record<string, unknown>): Promise<Result<T>> {
  const { data, error } = await createServerSupabase().rpc(fn, args);
  if (error) return { ok: false, error: error.hint || "처리하지 못했어요", code: DB_ERRORS[error.message] ?? "unknown" };
  return { ok: true, data: data as T };
}

/** 통역사가 배정을 수락하거나 거절(사유) */
export async function respondToAssignment(input: {
  assignmentId: string;
  interpreterId: string;
  accept: boolean;
  reasonCode?: DeclineReasonCode;
  reasonNote?: string;
}) {
  return call<"accepted" | "declined">("respond_assignment", {
    p_assignment_id: input.assignmentId,
    p_interpreter_id: input.interpreterId,
    p_accept: input.accept,
    p_reason_code: input.accept ? null : (input.reasonCode ?? null),
    p_reason_note: input.accept ? null : (input.reasonNote ?? null),
  });
}

/** 확정 후 취소: 사유를 남기고 예비 1순위가 이어받아요 (신뢰도 감점). 이어받은 통역사 id 또는 null */
export async function withdrawAssignment(input: { assignmentId: string; interpreterId: string; reasonCode: WithdrawReasonCode; note?: string }) {
  return call<string | null>("withdraw_assignment", {
    p_assignment_id: input.assignmentId,
    p_interpreter_id: input.interpreterId,
    p_reason_code: input.reasonCode,
    p_note: input.note ?? null,
  });
}

/** 전날 일정 확인 */
export async function reconfirmAssignment(assignmentId: string, interpreterId: string) {
  return call<null>("reconfirm_assignment", { p_assignment_id: assignmentId, p_interpreter_id: interpreterId });
}

/** 체크인 (시작 1시간 전부터) */
export async function checkIn(assignmentId: string, interpreterId: string) {
  return call<string>("check_in", { p_assignment_id: assignmentId, p_interpreter_id: interpreterId });
}

/** 체크아웃 */
export async function checkOut(assignmentId: string, interpreterId: string) {
  return call<string>("check_out", { p_assignment_id: assignmentId, p_interpreter_id: interpreterId });
}

/** "이걸로 해결됐어요": 운영자에게 보내지 않고 기록만 남겨요 */
export async function recordGuideDeflection(input: { interpreterId: string; type: IssueTypeCode; section: string }) {
  return call<null>("record_guide_deflection", {
    p_interpreter_id: input.interpreterId,
    p_issue_type: input.type,
    p_section: input.section,
  });
}

/** 문의·이슈 보고 → 문의·이슈함. 연결할 통역이 없으면 requestId 없이 보내요 */
export async function reportIssue(input: {
  interpreterId: string;
  requestId: string | null;
  type: IssueTypeCode;
  urgency: "normal" | "urgent";
  memo: string;
}) {
  return call<string>("report_issue", {
    p_interpreter_id: input.interpreterId,
    p_request_id: input.requestId,
    p_type: input.type,
    p_urgency: input.urgency,
    p_memo: input.memo,
  });
}

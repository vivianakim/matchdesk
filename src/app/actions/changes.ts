"use server";

import { randomUUID } from "node:crypto";
import { createServerSupabase } from "@/lib/supabase/server";
import type { TicketType } from "@/lib/db/types";
import { currentDocText } from "@/lib/docs/current";
import type { DocEdit } from "@/lib/docs/edits";
import type { AudienceKind, ChangeSource } from "@/lib/changes/logic";
import type { DocEditInput } from "./tickets";
import type { ActionResult } from "./demo";

export type ChangeMeta = {
  reason: string;
  summary: string;
  effectiveAt: number;
  notify: boolean;
  audienceKind: AudienceKind;
  audienceValue: string | null;
};

/** 문서 수정 + 변경 등록: 변경 전 내용을 남기고, 알림을 체크했으면 대상 통역사에게 공지해요 */
export async function registerDocChange(input: {
  source: ChangeSource;
  type: TicketType | null;
  edits: DocEditInput[];
  meta: ChangeMeta;
}): Promise<ActionResult<{ id: string }>> {
  const supabase = createServerSupabase();
  const { data: rows, error: readError } = await supabase.from("doc_edits").select("doc, key, title, body, issue_types");
  if (readError) return { ok: false, error: "지금 문서를 불러오지 못했어요" };
  const edits: DocEdit[] = (rows ?? []).map((r) => ({ doc: r.doc, key: r.key, title: r.title, body: r.body, issueTypes: r.issue_types }));

  const items = input.edits.map((e) => {
    const key = e.key ?? `custom-${randomUUID()}`;
    const before = e.key ? currentDocText(e.doc, e.key, edits) : null;
    return {
      doc: e.doc,
      key,
      title: e.title ?? before?.title ?? "",
      before_title: before?.title ?? null,
      before: before?.body ?? "",
      after: e.body,
      issue_types: e.issueTypes,
    };
  });
  if (items.length === 0 || items.every((i) => i.before === i.after && i.title === i.before_title)) {
    return { ok: false, error: "바뀐 내용이 없어요" };
  }

  const { data, error } = await supabase.rpc("register_doc_change", {
    p_source: input.source,
    p_type: input.type,
    p_reason: input.meta.reason,
    p_summary: input.meta.summary,
    p_effective_at: new Date(input.meta.effectiveAt).toISOString(),
    p_notify: input.meta.notify,
    p_audience_kind: input.meta.notify ? input.meta.audienceKind : null,
    p_audience_value: input.meta.notify ? input.meta.audienceValue : null,
    p_items: items,
  });
  if (error) return { ok: false, error: error.hint || "변경을 등록하지 못했어요" };
  return { ok: true, data: { id: data as string } };
}

/** 통역사 "확인했어요" */
export async function ackPolicyChange(changeId: string, interpreterId: string): Promise<ActionResult<null>> {
  const { error } = await createServerSupabase().rpc("ack_policy_change", { p_change_id: changeId, p_interpreter_id: interpreterId });
  if (error) return { ok: false, error: error.hint || "확인하지 못했어요" };
  return { ok: true, data: null };
}

/** 미확인 통역사에게만 한 번 더 알려요 */
export async function renotifyPolicyChange(changeId: string): Promise<ActionResult<number>> {
  const { data, error } = await createServerSupabase().rpc("renotify_policy_change", { p_change_id: changeId });
  if (error) return { ok: false, error: error.hint || "다시 알리지 못했어요" };
  return { ok: true, data: data as number };
}

"use server";

import { createServerSupabase } from "@/lib/supabase/server";
import type { ActionResult } from "./demo";

/** 알림 읽음 처리. ids 가 null 이면 그 화면(운영자/통역사)의 알림 모두 */
export async function markNotificationsRead(input: {
  ids: string[] | null;
  audience: "operator" | "interpreter";
  interpreterId?: string | null;
}): Promise<ActionResult<number>> {
  const { data, error } = await createServerSupabase().rpc("mark_notifications_read", {
    p_ids: input.ids,
    p_audience: input.audience,
    p_interpreter_id: input.interpreterId ?? null,
  });
  if (error) return { ok: false, error: "읽음 처리하지 못했어요" };
  return { ok: true, data: data as number };
}

/**
 * 알림 지우기·되돌리기. 줄은 남기고 지운 시각만 기록해요 (같은 알림이 빨리감기 때 다시 만들어지지 않게).
 * ids 가 "read" 면 그 화면의 읽은 알림 모두. 지운(또는 되돌린) 알림 id를 돌려줘요.
 */
export async function dismissNotifications(input: {
  ids: string[] | "read";
  audience: "operator" | "interpreter";
  interpreterId?: string | null;
  restore?: boolean;
}): Promise<ActionResult<string[]>> {
  const supabase = createServerSupabase();
  let q = supabase
    .from("notifications")
    .update({ dismissed_at: input.restore ? null : new Date().toISOString() })
    .eq("audience", input.audience);
  if (input.interpreterId) q = q.eq("interpreter_id", input.interpreterId);
  if (input.ids === "read") q = q.not("read_at", "is", null).is("dismissed_at", null);
  else {
    if (input.ids.length === 0) return { ok: true, data: [] };
    q = q.in("id", input.ids);
  }
  const { data, error } = await q.select("id");
  if (error) return { ok: false, error: input.restore ? "되돌리지 못했어요" : "알림을 지우지 못했어요" };
  return { ok: true, data: (data ?? []).map((r) => r.id as string) };
}

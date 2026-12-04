"use server";

import { createServerSupabase } from "@/lib/supabase/server";
import { generateSeedData } from "@/lib/seed/generate";
import { DEMO_START_ISO } from "@/lib/demo-clock-constants";
import { closeDueRecruitments } from "./recruit";

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: string };

const ALLOWED_STEPS = new Set([30, 60, 180, 1440]);

/** 데모 시계를 앞으로 이동. 새 데모 시각(ISO)을 돌려줘요. */
export async function advanceDemoClock(minutes: number): Promise<ActionResult<string>> {
  if (!ALLOWED_STEPS.has(minutes)) return { ok: false, error: "허용되지 않은 빨리감기 단위예요" };
  const { data, error } = await createServerSupabase().rpc("advance_demo_clock", { minutes });
  if (error) return { ok: false, error: "시간을 이동하지 못했어요" };
  // 마감 시각이 지난 모집은 점수로 확정 (점수 계산은 앱에서)
  await closeDueRecruitments();
  // 전날 18시 확인 요청, 21시까지 없으면 운영자에게
  await createServerSupabase().rpc("generate_reconfirm_alerts", { p_silent: false });
  return { ok: true, data: data as string };
}

/** 데모 데이터와 시계를 처음 상태로. */
export async function resetDemo(): Promise<ActionResult<string>> {
  const { error } = await createServerSupabase().rpc("reset_demo", {
    payload: generateSeedData(),
    start_at: DEMO_START_ISO,
  });
  if (error) return { ok: false, error: "초기화하지 못했어요" };
  return { ok: true, data: DEMO_START_ISO };
}

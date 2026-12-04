"use server";

import { createServerSupabase } from "@/lib/supabase/server";
import { validateAlerts, validateGradeRatios, validateWeights, type AppSettings } from "@/lib/settings/settings";
import { validateCompensationRatios } from "@/lib/requests/cancel";
import type { ActionResult } from "./demo";

/** 설정 저장. 저장 후 매칭 계산과 다음 시간 알림부터 적용돼요. */
export async function saveSettings(settings: AppSettings): Promise<ActionResult<null>> {
  const problem =
    validateWeights(settings.weights) ??
    validateAlerts(settings.unassignedHours, settings.checkinMinutes) ??
    validateGradeRatios(settings.gradeRatios) ??
    validateCompensationRatios(settings.compensationRatios);
  if (problem) return { ok: false, error: problem };
  const { error } = await createServerSupabase().rpc("save_settings", {
    p_weights: settings.weights,
    p_unassigned_hours: settings.unassignedHours,
    p_checkin_minutes: settings.checkinMinutes,
    p_grade_ratios: settings.gradeRatios,
    p_compensation_ratios: settings.compensationRatios,
  });
  if (error) return { ok: false, error: error.hint || "저장하지 못했어요" };
  return { ok: true, data: null };
}

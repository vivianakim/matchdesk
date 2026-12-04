"use server";

import type { Language, SpecialTag } from "@/lib/db/types";
import { createServerSupabase } from "@/lib/supabase/server";
import { createRng } from "@/lib/seed/random";
import {
  pickVirtualRequest,
  validateDuration,
  validateNewRequest,
  type NewRequest,
  type NoShowReasonCode,
  type RequestCatalog,
} from "@/lib/requests/logic";
import type { ActionResult } from "./demo";
import type { CancelKind } from "@/lib/requests/cancel";

type Input = NewRequest & { specialTags: SpecialTag[]; notes: string; source: "app" | "manual" };

async function insertRequest(input: Input): Promise<ActionResult<string>> {
  const { data, error } = await createServerSupabase().rpc("create_request", {
    p_hospital_id: input.hospitalId,
    p_procedure_type_id: input.procedureTypeId,
    p_starts_at: new Date(input.startsAt).toISOString(),
    p_duration_minutes: input.durationMinutes,
    p_language: input.language,
    p_patient_nationality: input.patientNationality,
    p_is_first_visit: input.isFirstVisit,
    p_special_tags: input.specialTags,
    p_notes: input.notes,
    p_source: input.source,
  });
  if (error) return { ok: false, error: error.hint || "요청을 만들지 못했어요" };
  return { ok: true, data: data as string };
}

/** 병원이 온라인으로 통역을 요청한 것처럼 가상 요청을 만들어요 (새 요청 알림이 떠요) */
export async function createVirtualRequest(): Promise<ActionResult<string>> {
  const db = createServerSupabase();
  const [h, o, p, c] = await Promise.all([
    db.from("hospitals").select("id, name"),
    db.from("hospital_subcategories").select("hospital_id, subcategory_id"),
    db.from("procedure_types").select("id, name, subcategory_id, default_minutes"),
    db.from("demo_state").select("now_at").single(),
  ]);
  if (h.error || o.error || p.error || c.error) return { ok: false, error: "요청을 만들지 못했어요" };

  const catalog = { hospitals: h.data, offered: o.data, procedures: p.data } as RequestCatalog;
  // 누를 때마다 다른 요청이 나오도록 실제 시각을 난수 시드로 씀 (시간 계산에는 쓰지 않음)
  const picked = pickVirtualRequest(createRng(Date.now() % 2147483647), catalog, Date.parse(c.data.now_at));
  return insertRequest({ ...picked, specialTags: [], notes: "", source: "app" });
}

/** 운영자가 전화·채널톡으로 받은 요청을 직접 입력 */
export async function createManualRequest(input: {
  hospitalId: string;
  procedureTypeId: string;
  startsAt: number;
  durationMinutes: number;
  language: Language;
  patientNationality: string;
  isFirstVisit: boolean;
  specialTags: SpecialTag[];
  notes: string;
}): Promise<ActionResult<string>> {
  const { data, error } = await createServerSupabase().from("demo_state").select("now_at").single();
  if (error) return { ok: false, error: "요청을 만들지 못했어요" };
  const problem = validateNewRequest(input, Date.parse(data.now_at));
  if (problem) return { ok: false, error: problem };
  return insertRequest({ ...input, source: "manual" });
}

/** 펑크 처리: 요청은 미배정으로, 이 통역사는 다시 추천하지 않아요 */
export async function markNoShow(requestId: string, reasonCode: NoShowReasonCode, note: string): Promise<ActionResult<null>> {
  const { error } = await createServerSupabase().rpc("mark_no_show", {
    p_request_id: requestId,
    p_reason_code: reasonCode,
    p_note: note,
  });
  if (error) return { ok: false, error: error.hint || "펑크 처리하지 못했어요" };
  return { ok: true, data: null };
}

/** 요청별 예상 소요시간 수정 */
export async function updateRequestDuration(requestId: string, minutes: number): Promise<ActionResult<null>> {
  const problem = validateDuration(minutes);
  if (problem) return { ok: false, error: problem };
  const { error } = await createServerSupabase().rpc("update_request_duration", {
    p_request_id: requestId,
    p_minutes: minutes,
  });
  if (error) return { ok: false, error: error.hint || "소요시간을 바꾸지 못했어요" };
  return { ok: true, data: null };
}

/** 병원 취소·환자 노쇼. 통역비 보전 비율(0·50·100)을 돌려줘요 */
export async function cancelRequest(requestId: string, kind: CancelKind, note: string): Promise<ActionResult<number>> {
  const { data, error } = await createServerSupabase().rpc("cancel_request", {
    p_request_id: requestId,
    p_kind: kind,
    p_note: note,
  });
  if (error) return { ok: false, error: error.hint || "취소하지 못했어요" };
  return { ok: true, data: data as number };
}

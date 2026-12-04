import "server-only";
import { createServerSupabase } from "@/lib/supabase/server";
import type { MatchingSnapshot } from "./context";

/** 매칭 계산에 필요한 테이블을 한 번에 읽어요 (데이터가 작아서 전체를 읽음) */
export async function loadMatchingSnapshot(): Promise<MatchingSnapshot> {
  const db = createServerSupabase();
  const [pt, h, i, s, r, a, v, e, st, c, d] = await Promise.all([
    db.from("procedure_types").select("*"),
    db.from("hospitals").select("*"),
    db.from("interpreters").select("*").order("name"),
    db.from("interpreter_specialties").select("*"),
    db.from("requests").select("*").order("starts_at"),
    db.from("assignments").select("*"),
    db.from("visit_stats").select("*"),
    db.from("experience_stats").select("*"),
    db.from("app_settings").select("weights, grade_ratios").single(),
    db.from("checkins").select("assignment_id, checked_in_at, checked_out_at"),
    db.from("demo_state").select("now_at").single(),
  ]);
  const error = [pt, h, i, s, r, a, v, e, st, c, d].find((x) => x.error)?.error;
  if (error) throw new Error(`매칭 데이터를 불러오지 못했어요: ${error.message}`);

  return {
    procedure_types: pt.data!,
    hospitals: h.data!,
    interpreters: i.data!.map((row) => ({ ...row, rating: row.rating === null ? null : Number(row.rating) })),
    interpreter_specialties: s.data!,
    requests: r.data!,
    assignments: a.data!.map((row) => ({ ...row, score: row.score === null ? null : Number(row.score) })),
    visit_stats: v.data!,
    experience_stats: e.data!,
    weights: st.data!.weights,
    gradeRatios: st.data!.grade_ratios ?? undefined,
    checkins: c.data!,
    now: Date.parse(d.data!.now_at as string),
  };
}

"use server";

/**
 * 통역사 앱 "내 등급·신뢰도": 신뢰도 점수와 감점 기록, 언어별 등급과 다음 등급까지
 */
import type { Grade, Language } from "@/lib/db/types";
import { loadMatchingSnapshot } from "@/lib/matching/load";
import { createMatchingContext } from "@/lib/matching/context";
import { nextGradeProgress, type PromotionProgress } from "@/lib/interpreters/grades";
import type { ReliabilityEventKind } from "@/lib/interpreters/reliability";
import type { ActionResult } from "./demo";

export type MyStanding = {
  reliability: number;
  onTime: number;
  recovered: number;
  events: { kind: ReliabilityEventKind; at: number; points: number; hospitalName: string; startsAt: number }[];
  sessions: number;
  rating: number | null;
  languages: { language: Language; grade: Grade; next: PromotionProgress | null }[];
};

export async function getMyStanding(interpreterId: string): Promise<ActionResult<MyStanding>> {
  try {
    const snapshot = await loadMatchingSnapshot();
    const ctx = createMatchingContext(snapshot);
    const me = snapshot.interpreters.find((i) => i.id === interpreterId);
    if (!me) return { ok: false, error: "통역사를 찾을 수 없어요" };
    const rel = ctx.reliability.get(interpreterId)!;
    const sessions = snapshot.experience_stats.filter((e) => e.interpreter_id === interpreterId).reduce((s, e) => s + e.session_count, 0);
    return {
      ok: true,
      data: {
        reliability: rel.score,
        onTime: rel.onTime,
        recovered: rel.recovered,
        events: rel.events.map((e) => {
          const r = ctx.requestById.get(e.requestId)!;
          return { kind: e.kind, at: e.at, points: e.points, hospitalName: ctx.hospitalsById.get(r.hospital_id)?.name ?? "", startsAt: Date.parse(r.starts_at) };
        }),
        sessions,
        rating: me.rating,
        languages: me.languages.map((l) => ({ language: l.language, grade: l.grade, next: nextGradeProgress(l.grade, sessions, rel.score, me.rating) })),
      },
    };
  } catch (e) {
    console.error(e);
    return { ok: false, error: "내 등급·신뢰도를 불러오지 못했어요" };
  }
}

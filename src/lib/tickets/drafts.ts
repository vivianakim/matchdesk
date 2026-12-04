/**
 * 답변 초안 고르기: 이슈 유형 → 연결된 답변 템플릿 (규칙). AI를 쓰지 않아요.
 * 여러 개면 접수 기한과 본문·키워드가 많이 겹치는 것을 먼저 보여줘요.
 */
import { formatShortTime } from "@/lib/demo-clock-format";
import type { TicketType } from "@/lib/db/types";
import type { DocEdit } from "@/lib/docs/edits";
import { HOUR } from "@/lib/time";
import { effectiveTemplates, fillTemplate } from "./templates";

export type Draft = { id: string; title: string; text: string };

export type DraftInput = {
  source: "hospital" | "interpreter" | "system";
  type: TicketType;
  memo: string | null;
  hospitalName: string | null;
  /** 문의를 보낸 통역사 */
  interpreterName?: string | null;
  /** 병원 문의의 요청에 배정된 통역사 */
  interpreterOnRequest?: string | null;
  reportedAt?: number;
  request: { startsAt: number } | null;
};

const CHANGE_DEADLINE_HOURS = 24;
/** 기한은 말보다 확실한 사실이라 키워드보다 크게 쳐요 */
const DEADLINE_SCORE = 1000;

const compact = (s: string) => s.replace(/[^\p{L}\p{N}]/gu, "");

function bigrams(s: string) {
  const text = compact(s);
  const out = new Set<string>();
  for (let i = 0; i < text.length - 1; i++) out.add(text.slice(i, i + 2));
  return out;
}

/** 문의 본문과 겹치는 정도. 키워드는 더 크게 쳐요 */
export function overlapScore(memo: string, text: string, keywords: string[] = []) {
  const target = bigrams(text);
  let score = 0;
  for (const b of bigrams(memo)) if (target.has(b)) score++;
  return score + keywords.filter((k) => memo.includes(k)).length * 5;
}

export function draftsForTicket(t: DraftInput, edits: DocEdit[]): Draft[] {
  const memo = t.memo ?? "";
  const deadline =
    t.request && t.reportedAt !== undefined ? (t.request.startsAt - t.reportedAt >= CHANGE_DEADLINE_HOURS * HOUR ? "before" : "after") : null;
  const vars = {
    hospital: t.hospitalName,
    when: t.request ? formatShortTime(t.request.startsAt) : null,
    interpreter: (t.source === "hospital" ? t.interpreterOnRequest : t.interpreterName) ?? null,
  };

  return effectiveTemplates(edits)
    .filter((x) => x.type === t.type)
    .map((x, order) => ({
      x,
      order,
      score: overlapScore(memo, x.body, x.keywords) + (deadline && x.deadline === deadline ? DEADLINE_SCORE : 0),
    }))
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .map(({ x }) => ({ id: x.id, title: x.title, text: fillTemplate(x.body, vars) }));
}

/** 기록에 남은 템플릿의 이름 */
export function draftTitle(id: string | null, edits: DocEdit[]): string | null {
  if (!id) return null;
  return effectiveTemplates(edits).find((x) => x.id === id)?.title ?? null;
}

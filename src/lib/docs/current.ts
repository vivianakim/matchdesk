/**
 * 지금 화면에 보이는 문서 내용(원본 + 운영자 수정). 변경 등록 때 "변경 전" 기록에 써요.
 */
import { effectiveRule, effectiveSection, sectionBodyText, type DocEdit } from "./edits";
import { MANUAL_SECTIONS, PLAYBOOKS } from "@/lib/tickets/playbook";
import { effectiveTemplates } from "@/lib/tickets/templates";

export type DocKind = DocEdit["doc"];

export function currentDocText(doc: DocKind, key: string, edits: DocEdit[]): { title: string; body: string } | null {
  if (doc === "guide") {
    const s = effectiveSection("ko", key, edits);
    return s ? { title: s.title, body: sectionBodyText(s) } : null;
  }
  if (doc === "manual") {
    const section = MANUAL_SECTIONS.find((s) => s.id === key);
    if (!section) return null;
    const playbook = PLAYBOOKS[section.types[0]];
    return { title: playbook.title, body: effectiveRule(key, playbook.rule, edits).text };
  }
  const t = effectiveTemplates(edits).find((x) => x.id === key);
  return t ? { title: t.title, body: t.body } : null;
}

export const DOC_LABELS: Record<DocKind, string> = {
  guide: "통역사 가이드북",
  manual: "운영자 매뉴얼 · 기본 규정",
  template: "운영자 매뉴얼 · 답변 템플릿",
};

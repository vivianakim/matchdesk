/**
 * 운영자가 고친 문서를 원본 위에 덮어써서 보여줘요 (화면과 분리한 순수 함수).
 * 원본: 가이드북 content.ts, 규정 playbook.ts, 답변 템플릿 templates.ts
 * 수정은 한국어로만 받아요. 영어 화면에서는 고친 항목만 한국어로 보이고 "번역 준비 중"을 표시해요.
 */
import type { TicketType } from "@/lib/db/types";
import { GUIDEBOOKS, type GuideBlock, type GuidePart, type GuideSection } from "@/lib/guidebook/content";

export type DocEdit = {
  doc: "guide" | "manual" | "template";
  key: string;
  title: string | null;
  body: string;
  issueTypes: TicketType[];
};

export type EffectiveSection = GuideSection & { edited?: boolean; translationPending?: boolean };
export type EffectivePart = Omit<GuidePart, "sections"> & { sections: EffectiveSection[] };

/** 운영자가 새로 만든 항목이 들어가는 장 */
const NEW_SECTION_PART_ANCHOR = "faq-checkin";

/** 가이드북에 쓰는 강조 칸 이름 ("이럴 땐 보고해 주세요", "규정" 등) */
const NOTE_LABELS = [
  ...new Set(
    Object.values(GUIDEBOOKS).flatMap((g) => g.parts.flatMap((p) => p.sections.flatMap((s) => s.blocks.flatMap((b) => (b.kind === "note" ? [b.label] : [])))))
  ),
].sort((a, b) => b.length - a.length);

/**
 * 편집 칸의 글을 다시 화면 모양으로 (sectionBodyText의 반대).
 * "이럴 땐 보고해 주세요: ..." → 강조 칸, "1. ..." → 번호 목록, "- ..." → 점 목록, 나머지는 문단
 */
export function textToBlocks(body: string): GuideBlock[] {
  const blocks: GuideBlock[] = [];
  for (const line of body.split("\n").map((l) => l.trim()).filter(Boolean)) {
    const label = NOTE_LABELS.find((l) => line.startsWith(`${l}:`));
    const step = line.match(/^\d+\.\s+(.+)$/);
    const item = line.match(/^-\s+(.+)$/);
    const last = blocks[blocks.length - 1];
    if (label) blocks.push({ kind: "note", label, text: line.slice(label.length + 1).trim() });
    else if (step && last?.kind === "steps") last.items.push(step[1]);
    else if (step) blocks.push({ kind: "steps", items: [step[1]] });
    else if (item && last?.kind === "list") last.items.push(item[1]);
    else if (item) blocks.push({ kind: "list", items: [item[1]] });
    else blocks.push({ kind: "p", text: line });
  }
  return blocks;
}

function editedSection(edit: DocEdit, base: GuideSection | undefined, locale: "ko" | "en"): EffectiveSection {
  return {
    id: edit.key,
    title: edit.title?.trim() || base?.title || "",
    issueTypes: edit.issueTypes,
    blocks: textToBlocks(edit.body),
    edited: true,
    translationPending: locale === "en",
  };
}

/** 수정이 반영된 가이드북 */
export function effectiveParts(locale: "ko" | "en", edits: DocEdit[]): EffectivePart[] {
  const guideEdits = new Map(edits.filter((e) => e.doc === "guide").map((e) => [e.key, e]));
  const known = new Set(GUIDEBOOKS.ko.parts.flatMap((p) => p.sections.map((s) => s.id)));
  const created = [...guideEdits.values()].filter((e) => !known.has(e.key));

  return GUIDEBOOKS[locale].parts.map((part) => {
    const sections: EffectiveSection[] = part.sections.map((s) => {
      const edit = guideEdits.get(s.id);
      return edit ? editedSection(edit, s, locale) : s;
    });
    if (part.sections.some((s) => s.id === NEW_SECTION_PART_ANCHOR)) {
      sections.push(...created.map((e) => editedSection(e, undefined, locale)));
    }
    return { title: part.title, description: part.description, sections };
  });
}

export function effectiveSection(locale: "ko" | "en", id: string, edits: DocEdit[]): EffectiveSection | null {
  return effectiveParts(locale, edits).flatMap((p) => p.sections).find((s) => s.id === id) ?? null;
}

/** 이슈 유형에 연결된 항목. 운영자가 고친 항목을 먼저 보여줘요 */
export function effectiveSectionsForType(type: TicketType, locale: "ko" | "en", edits: DocEdit[]): EffectiveSection[] {
  const linked = effectiveParts(locale, edits).flatMap((p) => p.sections).filter((s) => s.issueTypes?.includes(type));
  return [...linked.filter((s) => s.edited), ...linked.filter((s) => !s.edited)];
}

/** 항목 내용을 글로 (편집 칸) */
export function sectionBodyText(section: GuideSection): string {
  const lines = section.summary ? [section.summary] : [];
  for (const b of section.blocks) {
    if (b.kind === "p") lines.push(b.text);
    else if (b.kind === "note") lines.push(`${b.label}: ${b.text}`);
    else if (b.kind === "table") lines.push(...b.rows.map((r) => r.join(": ")));
    else if (b.kind === "steps") lines.push(...b.items.map((item, i) => `${i + 1}. ${item}`));
    else lines.push(...b.items.map((item) => `- ${item}`));
  }
  return lines.join("\n");
}

/** 수정이 반영된 규정 문구 */
export function effectiveRule(manualSectionId: string, original: string, edits: DocEdit[]) {
  const edit = edits.find((e) => e.doc === "manual" && e.key === manualSectionId);
  return { text: edit?.body ?? original, edited: !!edit };
}

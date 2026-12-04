"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { ChevronDownIcon, FileTextIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useLocale } from "@/i18n/locale-provider";
import { fill } from "@/i18n/dictionaries/ko";
import { GUIDEBOOKS, type GuideBlock } from "@/lib/guidebook/content";
import { effectiveParts, type EffectiveSection } from "@/lib/docs/edits";
import { useDocEdits } from "@/lib/docs/use-doc-edits";
import { guidePdfUrl } from "@/lib/guidebook/links";
import { GUIDE_PAGES } from "@/lib/guidebook/pages";
import { usePolicyNotices } from "./policy-notices";

/** 통역사 가이드북: 앱에서 바로 읽기 + PDF 열기. 주소로 고른 구역은 펼쳐서 보여줘요 */
export function GuideView() {
  const section = useSearchParams().get("section");
  // 주소의 구역이 바뀌면 그 구역을 펼친 상태로 새로 그려요
  return <GuideReader key={section ?? "none"} section={section} />;
}

function GuideReader({ section }: { section: string | null }) {
  const { locale, t } = useLocale();
  const [openId, setOpenId] = React.useState<string | null>(section);
  const book = GUIDEBOOKS[locale];
  const edits = useDocEdits();
  const parts = React.useMemo(() => effectiveParts(locale, edits), [locale, edits]);

  React.useEffect(() => {
    if (section) document.getElementById(`guide-${section}`)?.scrollIntoView();
  }, [section]);

  return (
    <>
      <h1 className="text-xl font-semibold">{book.title}</h1>
      <p className="mt-1 text-[13px] text-muted-foreground">{book.subtitle}</p>
      <Button variant="outline" className="mt-3 h-11 w-full" asChild>
        <a href={guidePdfUrl(locale)} target="_blank" rel="noreferrer">
          <FileTextIcon />
          {t.guide.openPdf}
        </a>
      </Button>

      <div className="mt-5 space-y-5">
        {parts.map((part) => (
          <div key={part.title}>
            <h2 className="text-sm font-semibold text-primary-hover">{part.title}</h2>
            <ul className="mt-2 space-y-2">
              {part.sections.map((s) => (
                <SectionItem key={s.id} section={s} open={openId === s.id} highlighted={section === s.id} onToggle={() => setOpenId(openId === s.id ? null : s.id)} />
              ))}
            </ul>
          </div>
        ))}
      </div>

      <p className="mt-5 text-xs text-muted-foreground">{book.assumption}</p>
    </>
  );
}

function SectionItem({
  section,
  open,
  highlighted,
  onToggle,
}: {
  section: EffectiveSection;
  open: boolean;
  highlighted: boolean;
  onToggle: () => void;
}) {
  const { locale, t } = useLocale();
  const { freshGuideKeys } = usePolicyNotices();
  return (
    <li id={`guide-${section.id}`} className={cn("scroll-mt-2 rounded-xl border", highlighted && "border-primary ring-1 ring-primary")}>
      <button type="button" aria-expanded={open} onClick={onToggle} className="flex min-h-11 w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-sm font-semibold">
        <span className="flex items-center gap-1.5">
          {section.title}
          {freshGuideKeys.has(section.id) && <span className="shrink-0 rounded-md bg-caution-soft px-1.5 py-0.5 text-[11px] text-caution">{t.notices.fresh}</span>}
        </span>
        <ChevronDownIcon className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div className="space-y-2.5 px-3 pb-3 text-[13px]">
          <GuideSectionBody section={section} />
          {/* 고친 항목은 PDF와 내용이 달라 쪽 링크를 숨겨요 */}
          {!section.edited && (
            <a href={guidePdfUrl(locale, section.id)} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1.5 text-xs font-semibold text-primary-hover">
              <FileTextIcon className="size-3.5" />
              {fill(t.guide.openPage, { n: GUIDE_PAGES[locale][section.id] })}
            </a>
          )}
        </div>
      )}
    </li>
  );
}

/** 항목 내용 (가이드북 화면과 이슈 보고 창에서 함께 씀) */
export function GuideSectionBody({ section }: { section: EffectiveSection }) {
  const { t } = useLocale();
  const { freshGuideKeys } = usePolicyNotices();
  const fresh = freshGuideKeys.has(section.id);
  return (
    <>
      {fresh ? (
        <p className="w-fit rounded-md bg-caution-soft px-1.5 py-0.5 text-xs font-semibold text-caution">
          {t.notices.fresh}
          {section.translationPending && ` · ${t.guide.translationPending}`}
        </p>
      ) : (
        section.edited && (
          <p className="w-fit rounded-md bg-primary-soft px-1.5 py-0.5 text-xs font-semibold text-primary-hover">
            {section.translationPending ? t.guide.translationPending : t.guide.edited}
          </p>
        )
      )}
      {section.summary && <p className="text-muted-foreground">{section.summary}</p>}
      {section.blocks.map((b, i) => (
        <Block key={i} block={b} />
      ))}
    </>
  );
}

function Block({ block }: { block: GuideBlock }) {
  switch (block.kind) {
    case "p":
      return <p>{block.text}</p>;
    case "steps":
      return (
        <ol className="list-decimal space-y-1 pl-4">
          {block.items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ol>
      );
    case "list":
      return (
        <ul className="list-disc space-y-1 pl-4">
          {block.items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      );
    case "note":
      return (
        <div className="rounded-r-lg border-l-2 border-primary bg-surface px-3 py-2">
          <p className="text-xs font-semibold text-primary-hover">{block.label}</p>
          <p className="mt-0.5">{block.text}</p>
        </div>
      );
    case "table":
      // 좁은 화면이라 표는 행마다 카드처럼 보여줘요
      return (
        <dl className="divide-y rounded-lg border">
          {block.rows.map((row) => (
            <div key={row[0]} className="px-3 py-2">
              <dt className="font-semibold">{row[0]}</dt>
              {row.slice(1).map((cell, i) => (
                <dd key={i} className="mt-0.5">
                  {block.head.length > 2 && <span className="text-xs text-muted-foreground">{block.head[i + 1]}: </span>}
                  {cell}
                </dd>
              ))}
            </div>
          ))}
        </dl>
      );
  }
}

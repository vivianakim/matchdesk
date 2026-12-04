"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { ChevronDownIcon, CircleHelpIcon, FlagIcon, MapIcon, PencilIcon, SparklesIcon, TriangleAlertIcon, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { CountChip, DocItem, ExpandAllButton, useOpenItems } from "@/components/docs/doc-item";
import type { GuideBlock } from "@/lib/guidebook/content";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { effectiveParts, sectionBodyText, type EffectiveSection } from "@/lib/docs/edits";
import { useDocEdits } from "@/lib/docs/use-doc-edits";
import { guidePdfUrl } from "@/lib/guidebook/links";
import { TICKET_TYPE_LABELS } from "@/lib/tickets/playbook";
import { registerDocChange, type ChangeMeta } from "@/app/actions/changes";
import { ChangeDialog } from "./change-dialog";

/** 장마다 한눈에 알아보는 아이콘 (장 순서와 같음) */
const PART_ICONS: LucideIcon[] = [FlagIcon, MapIcon, CircleHelpIcon, TriangleAlertIcon, SparklesIcon];
const partIcon = (i: number) => PART_ICONS[i] ?? CircleHelpIcon;

/** 접힌 줄 미리보기: 한 줄 설명, 없으면 첫 문단 */
function previewOf(s: EffectiveSection) {
  if (s.summary) return s.summary;
  const b = s.blocks.find((x) => x.kind === "p" || x.kind === "note");
  return b ? ("text" in b ? b.text : "") : "";
}

/** 운영자용 통역사 가이드북: 통역사가 보는 내용을 그대로 읽고, 항목을 고치면 변경 등록으로 이어져요 */
export function GuidebookAdmin() {
  const section = useSearchParams().get("section");
  const edits = useDocEdits();
  const parts = React.useMemo(() => effectiveParts("ko", edits), [edits]);
  const allIds = React.useMemo(() => parts.flatMap((p) => p.sections.map((s) => s.id)), [parts]);
  const items = useOpenItems(allIds, section);

  // 왼쪽 목차: 평소에는 장만, 고른 장만 항목까지 펼침 (링크로 들어온 항목이 있으면 그 장)
  const partOf = (id: string | null) => (id ? parts.findIndex((p) => p.sections.some((s) => s.id === id)) : -1);
  const [openPart, setOpenPart] = React.useState(() => Math.max(0, partOf(section)));
  // 목차로 고르든 본문에서 직접 열든, 지금 보는 항목이 든 장을 목차에서도 펼침
  const active = items.current;
  const [prevActive, setPrevActive] = React.useState(active);
  if (active !== prevActive) {
    setPrevActive(active);
    const i = partOf(active);
    if (i >= 0) setOpenPart(i);
  }
  const goPart = (i: number) => {
    // 열린 장을 다시 누르면 접고, 다른 장을 누르면 그 장만 열고 본문도 이동
    if (openPart === i) return setOpenPart(-1);
    setOpenPart(i);
    document.getElementById(`part-${i}`)?.scrollIntoView({ block: "start", behavior: "smooth" });
  };

  // 목차·주소로 고른 항목으로 이동
  React.useEffect(() => {
    if (section) document.getElementById(section)?.scrollIntoView({ block: "start" });
  }, [section]);

  return (
    <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-[200px_minmax(0,1fr)] md:gap-8">
      <nav aria-label="통역사 가이드북 목차" className="min-w-0 md:sticky md:top-20 md:max-h-[calc(100svh-6rem)] md:overflow-y-auto">
        {/* 휴대폰: 장 이름을 가로로 밀어 보는 칩 줄 */}
        <ul className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1 md:hidden">
          {parts.map((part, i) => {
            const Icon = partIcon(i);
            const first = part.sections[0]?.id;
            return (
              <li key={part.title} className="shrink-0">
                <Link
                  href={`/guidebook?section=${first}`}
                  replace
                  scroll={false}
                  className={cn(
                    "flex items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1.5 text-[13px]",
                    part.sections.some((s) => s.id === active) ? "bg-primary-soft font-semibold text-primary-hover" : "text-muted-foreground"
                  )}
                >
                  <Icon className="size-3.5" />
                  {part.title}
                </Link>
              </li>
            );
          })}
        </ul>
        {/* PC: 장 5개, 고른 장만 항목까지 */}
        <div className="hidden space-y-1 md:block">
          {parts.map((part, i) => {
            const Icon = partIcon(i);
            const opened = openPart === i;
            return (
              <div key={part.title}>
                <button
                  type="button"
                  aria-expanded={opened}
                  onClick={() => goPart(i)}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-[13px] transition-colors",
                    opened ? "font-semibold text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  )}
                >
                  <Icon className={cn("size-4 shrink-0", opened && "text-primary-hover")} />
                  <span className="min-w-0 flex-1 truncate">{part.title}</span>
                  <span className="text-[11px] font-normal text-muted-foreground tabular-nums">{part.sections.length}</span>
                  <ChevronDownIcon className={cn("size-3.5 shrink-0 text-muted-foreground transition-transform", opened && "rotate-180")} />
                </button>
                {opened && (
                  <ul className="mt-0.5 mb-2 ml-[18px] space-y-0.5 border-l pl-2">
                    {part.sections.map((s) => (
                      <li key={s.id}>
                        <Link
                          href={`/guidebook?section=${s.id}`}
                          replace
                          scroll={false}
                          title={s.title}
                          aria-current={active === s.id ? "true" : undefined}
                          className={cn(
                            "block truncate rounded-md px-2 py-1.5 text-[13px] transition-colors",
                            active === s.id ? "bg-primary-soft font-semibold text-primary-hover" : "text-muted-foreground hover:bg-muted hover:text-foreground"
                          )}
                        >
                          {s.title}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      </nav>

      <div className="min-w-0 max-w-3xl space-y-4 pb-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold">통역사 가이드북</h1>
            <p className="mt-1 text-[13px] text-muted-foreground">통역사 앱에 보이는 내용이에요. 누르면 펼쳐지고, 고치면 변경 이유를 남기고 통역사에게 알릴 수 있어요.</p>
          </div>
          <div className="flex gap-2">
            <ExpandAllButton allOpen={items.allOpen} onChange={items.setAll} />
            <Button variant="outline" size="sm" asChild>
              <a href={guidePdfUrl("ko")} target="_blank" rel="noreferrer">
                PDF 보기
              </a>
            </Button>
          </div>
        </div>
        {parts.map((part, i) => {
          const Icon = partIcon(i);
          return (
            <section key={part.title} id={`part-${i}`} aria-label={part.title} className="scroll-mt-24 space-y-2">
              <div className="flex items-center gap-2 pt-2">
                <Icon className="size-4 text-primary-hover" />
                <h2 className="text-sm font-semibold text-primary-hover">{part.title}</h2>
                <CountChip>{part.sections.length}개</CountChip>
              </div>
              <p className="text-xs text-muted-foreground">{part.description}</p>
              <ul className="space-y-2">
                {part.sections.map((s) => (
                  <SectionCard
                    key={s.id}
                    section={s}
                    icon={Icon}
                    open={items.isOpen(s.id)}
                    highlighted={active === s.id}
                    onToggle={() => items.toggle(s.id)}
                  />
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}

/** 펼친 항목 본문: 점 목록·단계·강조 칸·표를 읽기 쉽게 */
function GuideBody({ section }: { section: EffectiveSection }) {
  return (
    <div className="space-y-3 text-[13px] leading-relaxed">
      {section.summary && <p className="text-muted-foreground">{section.summary}</p>}
      {section.blocks.map((b, i) => (
        <GuideBlockView key={i} block={b} />
      ))}
    </div>
  );
}

function GuideBlockView({ block }: { block: GuideBlock }) {
  switch (block.kind) {
    case "p":
      return <p>{block.text}</p>;
    case "steps":
      return (
        <ol className="space-y-1.5">
          {block.items.map((item, i) => (
            <li key={item} className="flex gap-2">
              <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary-soft text-[11px] font-semibold text-primary-hover tabular-nums">{i + 1}</span>
              <span className="pt-px">{item}</span>
            </li>
          ))}
        </ol>
      );
    case "list":
      return (
        <ul className="space-y-1.5">
          {block.items.map((item) => (
            <li key={item} className="flex gap-2">
              <span className="mt-2 size-1.5 shrink-0 rounded-full bg-muted-foreground/50" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      );
    case "note":
      return (
        <div className="rounded-lg border border-primary/25 bg-primary-soft/40 px-3 py-2.5">
          <p className="text-xs font-semibold text-primary-hover">{block.label}</p>
          <p className="mt-0.5">{block.text}</p>
        </div>
      );
    case "table":
      return (
        <dl className="divide-y rounded-lg border">
          {block.rows.map((row) => (
            <div key={row[0]} className="grid gap-0.5 px-3 py-2 sm:grid-cols-[140px_1fr] sm:gap-3">
              <dt className="font-semibold">{row[0]}</dt>
              <dd>
                {row.slice(1).map((cell, i) => (
                  <p key={i}>
                    {block.head.length > 2 && <span className="text-xs text-muted-foreground">{block.head[i + 1]}: </span>}
                    {cell}
                  </p>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      );
  }
}

function SectionCard({
  section,
  icon,
  open,
  highlighted,
  onToggle,
}: {
  section: EffectiveSection;
  icon: LucideIcon;
  open: boolean;
  highlighted: boolean;
  onToggle: () => void;
}) {
  const router = useRouter();
  const [editing, setEditing] = React.useState(false);
  const [title, setTitle] = React.useState(section.title);
  const [body, setBody] = React.useState("");
  const [registering, setRegistering] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [problem, setProblem] = React.useState<string | null>(null);

  const start = () => {
    setTitle(section.title);
    setBody(sectionBodyText(section));
    setProblem(null);
    setEditing(true);
  };

  const submit = async (meta: ChangeMeta) => {
    setBusy(true);
    const res = await registerDocChange({
      source: "policy",
      type: null,
      edits: [{ doc: "guide", key: section.id, title: title.trim(), body: body.trim(), issueTypes: section.issueTypes ?? [] }],
      meta,
    });
    setBusy(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    setRegistering(false);
    setEditing(false);
    toast.success(meta.notify ? "가이드북을 고치고 통역사에게 알렸어요" : "가이드북을 고쳤어요");
    router.push(`/changes#change-${res.data.id}`);
  };

  return (
    <DocItem
      as="li"
      id={section.id}
      icon={icon}
      title={section.title}
      preview={previewOf(section)}
      badges={
        <>
          {section.issueTypes?.map((t) => (
            <CountChip key={t}>{TICKET_TYPE_LABELS[t]}</CountChip>
          ))}
          {section.edited && <span className="rounded-md bg-primary-soft px-1.5 py-0.5 text-[11px] font-semibold text-primary-hover">최근 수정됨</span>}
        </>
      }
      open={open || editing}
      highlighted={highlighted}
      onToggle={() => !editing && onToggle()}
      action={
        !editing && (
          <Button variant="ghost" size="sm" onClick={start}>
            <PencilIcon />
            수정
          </Button>
        )
      }
    >
      {editing ? (
        <div className="space-y-2">
          <Input aria-label="항목 제목" value={title} onChange={(e) => setTitle(e.target.value)} />
          <Textarea aria-label="항목 내용" rows={9} value={body} onChange={(e) => setBody(e.target.value)} />
          {problem && (
            <p role="alert" className="text-xs font-semibold text-urgent">
              {problem}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setEditing(false)}>
              취소
            </Button>
            <Button
              onClick={() => {
                if (!title.trim() || !body.trim()) return setProblem("제목과 내용을 적어 주세요");
                if (title.trim() === section.title && body.trim() === sectionBodyText(section).trim()) return setProblem("바뀐 내용이 없어요");
                setProblem(null);
                setRegistering(true);
              }}
            >
              저장
            </Button>
          </div>
        </div>
      ) : (
        <GuideBody section={section} />
      )}

      <ChangeDialog
        open={registering}
        what={`통역사 가이드북 · ${title || section.title}`}
        defaultNotify
        busy={busy}
        onCancel={() => setRegistering(false)}
        onSubmit={submit}
      />
    </DocItem>
  );
}

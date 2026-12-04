"use client";

import * as React from "react";
import { ChevronDownIcon, ChevronsDownUpIcon, ChevronsUpDownIcon, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * 운영자 매뉴얼·통역사 가이드북의 접히는 항목.
 * 접힌 상태에서도 아이콘·제목·한 줄 미리보기·칩으로 내용을 가늠할 수 있게 해요.
 */
export function DocItem({
  id,
  icon: Icon,
  title,
  preview,
  badges,
  open,
  highlighted,
  onToggle,
  action,
  children,
  as: Tag = "section",
}: {
  id: string;
  icon: LucideIcon;
  title: string;
  preview?: string;
  badges?: React.ReactNode;
  open: boolean;
  highlighted?: boolean;
  onToggle: () => void;
  /** 펼쳤을 때 제목 줄 오른쪽 (수정 버튼 등) */
  action?: React.ReactNode;
  children: React.ReactNode;
  as?: "section" | "li";
}) {
  const bodyId = `${id}-body`;
  return (
    <Tag
      id={id}
      className={cn(
        "scroll-mt-24 rounded-xl border bg-background transition-shadow",
        open && "shadow-xs",
        highlighted && "border-primary ring-1 ring-primary"
      )}
    >
      <div className="flex items-start gap-2 p-3 sm:p-4">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={onToggle}
          className="flex min-w-0 flex-1 items-start gap-3 text-left"
        >
          <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary-hover">
            <Icon className="size-[18px]" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="font-semibold">{title}</span>
              {badges}
            </span>
            {preview && !open && <span className="mt-0.5 line-clamp-1 block text-[13px] text-muted-foreground">{preview}</span>}
          </span>
          <ChevronDownIcon className={cn("mt-2 size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
        </button>
        {open && action && <div className="shrink-0">{action}</div>}
      </div>
      {open && (
        <div id={bodyId} className="space-y-4 border-t px-3 py-4 sm:px-5">
          {children}
        </div>
      )}
    </Tag>
  );
}

/** 펼친 항목 안의 작은 블록: 아이콘 + 제목 */
export function DocBlock({
  icon: Icon,
  title,
  tone = "default",
  children,
}: {
  icon: LucideIcon;
  title: string;
  tone?: "default" | "rule" | "warn";
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        tone === "rule" && "rounded-lg border border-primary/25 bg-primary-soft/40 px-3 py-2.5",
        tone === "warn" && "rounded-lg bg-caution-soft/60 px-3 py-2.5"
      )}
    >
      <p className={cn("mb-1.5 flex items-center gap-1.5 text-xs font-semibold", tone === "rule" ? "text-primary-hover" : tone === "warn" ? "text-caution" : "text-muted-foreground")}>
        <Icon className="size-3.5" />
        {title}
      </p>
      {children}
    </div>
  );
}

/** 작은 숫자 칩 (예: "체크리스트 4") */
export function CountChip({ children }: { children: React.ReactNode }) {
  return <span className="rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-normal text-muted-foreground tabular-nums">{children}</span>;
}

/**
 * 어떤 항목이 펼쳐졌는지 + 모두 펼치기/접기.
 * 하나를 열면 다른 항목은 접혀요 (모두 펼치기를 누른 경우만 여러 개가 열려 있음)
 */
export function useOpenItems(allIds: string[], initial: string | null) {
  const [open, setOpen] = React.useState<Set<string>>(() => new Set(initial ? [initial] : []));
  // 지금 보고 있는 항목: 목차·주소로 고르거나 본문에서 직접 연 항목 (왼쪽 목차 표시와 맞춤)
  const [current, setCurrent] = React.useState<string | null>(initial);
  const [prev, setPrev] = React.useState(initial);
  // 주소·목차로 고른 항목이 바뀌면 그 항목을 펼침 (렌더 중 상태 맞추기)
  if (initial !== prev) {
    setPrev(initial);
    if (initial) {
      setOpen(new Set([initial]));
      setCurrent(initial);
    }
  }
  const toggle = (id: string) => {
    const closing = open.has(id);
    setOpen((s) => (s.has(id) && s.size === 1 ? new Set() : s.has(id) ? withoutId(s, id) : new Set([id])));
    setCurrent(closing ? (current === id ? null : current) : id);
  };
  const allOpen = allIds.length > 0 && allIds.every((id) => open.has(id));
  const setAll = (v: boolean) => {
    setOpen(v ? new Set(allIds) : new Set());
    if (!v) setCurrent(null);
  };
  return { isOpen: (id: string) => open.has(id), toggle, allOpen, setAll, current, keepOpen: (id: string) => setOpen((s) => new Set(s).add(id)) };
}

function withoutId(s: Set<string>, id: string) {
  const n = new Set(s);
  n.delete(id);
  return n;
}

export function ExpandAllButton({ allOpen, onChange }: { allOpen: boolean; onChange: (v: boolean) => void }) {
  return (
    <Button variant="outline" size="sm" onClick={() => onChange(!allOpen)}>
      {allOpen ? <ChevronsDownUpIcon /> : <ChevronsUpDownIcon />}
      {allOpen ? "모두 접기" : "모두 펼치기"}
    </Button>
  );
}

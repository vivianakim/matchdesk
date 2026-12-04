"use client";

import * as React from "react";
import Link from "next/link";
import { ChevronLeftIcon, InboxIcon, ScrollTextIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { formatShortTime } from "@/lib/demo-clock";
import { useTickets, type InboxTicket } from "@/lib/tickets/use-tickets";
import { selectTicket, useClearTicketOnLeave, useSelectedTicket } from "@/lib/tickets/selection";
import {
  filterTickets,
  improvementStats,
  signalSummary,
  sortTickets,
  type SourceFilter,
  type StatusFilter,
} from "@/lib/tickets/logic";
import { TICKET_TYPE_LABELS } from "@/lib/tickets/playbook";
import { TicketDetail } from "./ticket-detail";

const STATUS_FILTERS: { key: StatusFilter; label: string }[] = [
  { key: "active", label: "처리 필요" },
  { key: "resolved", label: "처리 완료" },
  { key: "all", label: "전체" },
];
const SOURCE_FILTERS: { key: SourceFilter; label: string }[] = [
  { key: "all", label: "전체" },
  { key: "hospital", label: "병원" },
  { key: "interpreter", label: "통역사" },
];

export const SOURCE_LABELS: Record<InboxTicket["source"], string> = {
  hospital: "병원",
  interpreter: "통역사",
  system: "자동 감지",
};
export const STATUS_LABELS: Record<InboxTicket["status"], string> = {
  open: "처리 전",
  in_progress: "처리 중",
  resolved: "처리 완료",
};

export function TicketsInbox() {
  const { tickets, error } = useTickets();
  const selectedId = useSelectedTicket();
  const [status, setStatus] = React.useState<StatusFilter>("active");
  const [source, setSource] = React.useState<SourceFilter>("all");

  // 이슈함을 떠나면 선택을 비움
  useClearTicketOnLeave();

  // 좁은 화면에서는 목록과 상세를 한 번에 하나씩: 문의를 고르면 상세로
  const [showDetail, setShowDetail] = React.useState(false);
  // 알림 바로가기 등으로 선택이 바뀌면 상세를 엶 (렌더 중 상태 맞추기)
  const [prevSelected, setPrevSelected] = React.useState(selectedId);
  if (selectedId !== prevSelected) {
    setPrevSelected(selectedId);
    if (selectedId) setShowDetail(true);
  }
  const openTicket = (id: string) => {
    selectTicket(id);
    setShowDetail(true);
    if (window.matchMedia("(max-width: 1023px)").matches) window.scrollTo({ top: 0 });
  };

  const rows = React.useMemo(() => (tickets ? sortTickets(filterTickets(tickets, status, source)) : []), [tickets, status, source]);
  const candidates = React.useMemo(() => (tickets ? improvementStats(tickets).filter((s) => s.isCandidate) : []), [tickets]);

  // 알림 바로가기로 연 이슈가 필터에 가려져 있으면 그래도 보여줌
  const selected = tickets?.find((t) => t.id === selectedId) ?? rows[0] ?? null;

  const active = tickets?.filter((t) => t.status !== "resolved") ?? [];
  const urgent = active.filter((t) => t.urgency === "urgent").length;

  if (error) {
    return <p className="rounded-xl border border-urgent/30 bg-urgent-soft p-4 text-urgent">{error}</p>;
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="mb-4">
        <h1 className="text-xl font-semibold">문의·이슈함</h1>
        {tickets ? (
          <p className="mt-1 text-[13px] text-muted-foreground">
            처리 필요 <span className="font-semibold text-foreground">{active.length}건</span>
            {urgent > 0 && (
              <>
                {" · "}
                <span className="font-semibold text-urgent">긴급 {urgent}건</span>
              </>
            )}
            {" · 답변 초안과 운영자 매뉴얼을 확인하고, 어떻게 해결했는지 남겨 주세요"}
          </p>
        ) : (
          <Skeleton className="mt-2 h-4 w-72" />
        )}
      </div>

      {candidates.length > 0 && (
        <div className="mb-4 space-y-2">
          {candidates.map((c) => (
            <div key={c.type} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-surface px-4 py-2.5">
              <p className="flex items-center gap-2 text-[13px]">
                <ScrollTextIcon className="size-4 shrink-0 text-primary" />
                <span>
                  <span className="font-semibold">{TICKET_TYPE_LABELS[c.type]}</span> · 개선 후보 · {signalSummary(c)}
                </span>
              </p>
              <Button variant="outline" size="sm" asChild>
                <Link href={`/improvements?type=${c.type}`}>모아 보기</Link>
              </Button>
            </div>
          ))}
        </div>
      )}

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-6 lg:grid-cols-[minmax(300px,380px)_1fr]">
        {/* 목록 */}
        <section aria-label="문의·이슈 목록" className={cn("min-h-0 flex-col lg:flex", showDetail ? "hidden" : "flex")}>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Segmented label="상태" items={STATUS_FILTERS} value={status} onChange={setStatus} />
            <Segmented label="출처" items={SOURCE_FILTERS} value={source} onChange={setSource} />
          </div>
          <div className="space-y-2 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pr-1">
            {!tickets ? (
              Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-24 rounded-xl" />)
            ) : rows.length === 0 ? (
              <div className="flex flex-col items-center rounded-xl border border-dashed bg-surface px-6 py-14 text-center">
                <InboxIcon className="mb-3 size-6 text-muted-foreground" />
                <p className="font-semibold">해당하는 문의·이슈가 없어요</p>
              </div>
            ) : (
              rows.map((t) => <TicketRow key={t.id} t={t} active={t.id === selected?.id} onClick={() => openTicket(t.id)} />)
            )}
          </div>
        </section>

        {/* 상세 */}
        <section aria-label="문의·이슈 상세" className={cn("min-h-0 min-w-0 lg:block lg:overflow-y-auto", showDetail ? "block" : "hidden")}>
          <Button variant="ghost" size="sm" className="-ml-2 mb-2 text-muted-foreground lg:hidden" onClick={() => setShowDetail(false)}>
            <ChevronLeftIcon />
            목록으로
          </Button>
          {!tickets ? (
            <Skeleton className="h-96 rounded-xl" />
          ) : selected ? (
            <TicketDetail key={selected.id} t={selected} candidate={candidates.find((c) => c.type === selected.type) ?? null} />
          ) : (
            <p className="py-14 text-center text-muted-foreground">왼쪽에서 문의·이슈를 골라 주세요</p>
          )}
        </section>
      </div>
    </div>
  );
}

function Segmented<K extends string>({
  label,
  items,
  value,
  onChange,
}: {
  label: string;
  items: { key: K; label: string }[];
  value: K;
  onChange: (k: K) => void;
}) {
  return (
    <div role="tablist" aria-label={label} className="flex rounded-lg border bg-surface p-0.5">
      {items.map((f) => (
        <button
          key={f.key}
          role="tab"
          aria-selected={value === f.key}
          onClick={() => onChange(f.key)}
          className={cn(
            "rounded-md px-2.5 py-1 text-xs transition-colors",
            value === f.key ? "bg-background font-semibold text-foreground shadow-xs ring-1 ring-border" : "text-muted-foreground hover:text-foreground"
          )}
        >
          {f.label}
        </button>
      ))}
    </div>
  );
}

function TicketRow({ t, active, onClick }: { t: InboxTicket; active: boolean; onClick: () => void }) {
  const done = t.status === "resolved";
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "relative w-full overflow-hidden rounded-xl border bg-background p-3 pl-4 text-left transition-colors hover:bg-surface",
        active && "border-primary ring-1 ring-primary"
      )}
    >
      <span className={cn("absolute inset-y-0 left-0 w-1", done ? "bg-done" : t.urgency === "urgent" ? "bg-urgent" : "bg-border")} />
      <div className="flex items-center justify-between gap-2">
        <p className={cn("truncate font-semibold", done && "text-muted-foreground")}>{TICKET_TYPE_LABELS[t.type]}</p>
        {t.urgency === "urgent" && !done && <span className="shrink-0 text-xs font-semibold text-urgent">긴급</span>}
      </div>
      <p className="mt-0.5 truncate text-[13px] text-muted-foreground">
        {[SOURCE_LABELS[t.source], t.hospitalName ?? "일반 문의", t.interpreterName].filter(Boolean).join(" · ")}
      </p>
      {t.memo && <p className="mt-1 truncate text-xs text-muted-foreground">{t.memo}</p>}
      <div className="mt-2 flex items-center justify-between text-[11px] text-muted-foreground">
        <span>{formatShortTime(t.reportedAt)}</span>
        <span className={cn("rounded-md px-1.5 py-0.5", t.status === "open" ? "bg-muted text-foreground" : t.status === "in_progress" ? "bg-primary-soft text-primary-hover" : "")}>
          {done ? (t.handling === "exception" ? "예외 적용" : "규정대로") : STATUS_LABELS[t.status]}
        </span>
      </div>
    </button>
  );
}

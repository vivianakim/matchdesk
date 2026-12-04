"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { selectRequest, useSelectedRequest } from "@/lib/board/selection";
import { Skeleton } from "@/components/ui/skeleton";
import { useDemoClock } from "@/lib/demo-clock";
import { useBoard } from "@/lib/board/use-board";
import { COLUMNS, DATE_FILTERS, groupIntoColumns, unassignedSummary, type ColumnKey, type DateFilter } from "@/lib/board/columns";
import { RequestCard } from "./request-card";
import { RequestPanelHost } from "./request-panel-host";
import { NewRequestButtons } from "./new-request";
import { BoardCalendar } from "./board-calendar";

export function KanbanBoard() {
  const { now, ready } = useDemoClock();
  const { requests, error } = useBoard();
  const [filter, setFilter] = React.useState<DateFilter>("all");
  // 달력에서 고른 날 (서울 00:00). 고르면 기간 탭 대신 그 날만
  const [day, setDay] = React.useState<number | null>(null);
  const selectedId = useSelectedRequest();
  // 휴대폰에서는 한 칸씩: 미배정부터
  const [mobileCol, setMobileCol] = React.useState<ColumnKey>("unassigned");

  const loading = !requests || !ready;
  const columns = React.useMemo(() => (requests ? groupIntoColumns(requests, now, filter, day) : null), [requests, now, filter, day]);
  const summary = React.useMemo(() => (requests ? unassignedSummary(requests, now) : null), [requests, now]);

  if (error) {
    return <p className="rounded-xl border border-urgent/30 bg-urgent-soft p-4 text-urgent">{error}</p>;
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* 3초 안에 보이는 요약 + 기간 필터 */}
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">배정 현황</h1>
          {summary ? (
            <p className="mt-1 text-[13px] text-muted-foreground">
              미배정 <span className="font-semibold text-foreground">{summary.total}건</span>
              {summary.urgent > 0 && (
                <>
                  {" · "}
                  <span className="font-semibold text-urgent">24시간 이내 {summary.urgent}건</span>
                </>
              )}
              {summary.caution > 0 && (
                <>
                  {" · "}
                  <span className="font-semibold text-caution">72시간 이내 {summary.caution}건</span>
                </>
              )}
              {" · 빨간 카드부터 눌러 배정해 주세요"}
            </p>
          ) : (
            <Skeleton className="mt-2 h-4 w-72" />
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <NewRequestButtons />
        <div role="tablist" aria-label="기간" className="flex rounded-lg border bg-surface p-0.5">
          {DATE_FILTERS.map((f) => (
            <button
              key={f.key}
              role="tab"
              aria-selected={day === null && filter === f.key}
              onClick={() => {
                setFilter(f.key);
                setDay(null);
              }}
              className={cn(
                "rounded-md px-3 py-1 text-[13px] transition-colors",
                day === null && filter === f.key
                  ? "bg-background font-semibold text-foreground shadow-xs ring-1 ring-border"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
          <BoardCalendar requests={requests} now={now} day={day} onPick={setDay} onClear={() => setDay(null)} />
        </div>
      </div>

      {/* 휴대폰: 칸 고르기 (칸별 건수 함께) */}
      <div role="tablist" aria-label="칸 고르기" className="mb-3 grid grid-cols-4 rounded-lg border bg-surface p-0.5 md:hidden">
        {COLUMNS.map((col) => (
          <button
            key={col.key}
            role="tab"
            aria-selected={mobileCol === col.key}
            onClick={() => setMobileCol(col.key)}
            className={cn(
              "flex flex-col items-center rounded-md py-1.5 text-[13px] leading-tight transition-colors",
              mobileCol === col.key
                ? "bg-background font-semibold text-foreground shadow-xs ring-1 ring-border"
                : "text-muted-foreground"
            )}
          >
            <span className="flex items-center gap-1 whitespace-nowrap">
              <span className={cn("size-1.5 rounded-full", col.dot)} />
              {col.label}
            </span>
            <span className="text-xs tabular-nums">{loading ? "–" : (columns?.[col.key] ?? []).length}</span>
          </button>
        ))}
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 md:grid-cols-4">
        {COLUMNS.map((col) => {
          const cards = columns?.[col.key] ?? [];
          return (
            <section key={col.key} aria-label={col.label} className={cn("min-h-0 flex-col rounded-xl bg-surface md:flex", col.key === mobileCol ? "flex" : "hidden")}>
              <div className="hidden items-center gap-2 px-4 pt-3 pb-2 md:flex">
                <span className={cn("size-2 rounded-full", col.dot)} />
                <h2 className="font-semibold">{col.label}</h2>
                <span className="text-xs text-muted-foreground tabular-nums">{loading ? "" : cards.length}</span>
              </div>
              <div className="space-y-2 p-3 md:min-h-0 md:flex-1 md:overflow-y-auto md:pt-0">
                {loading ? (
                  Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-[76px] rounded-xl" />)
                ) : cards.length === 0 ? (
                  <p className="px-1 py-6 text-center text-[13px] text-muted-foreground">
                    {col.key === "unassigned" ? "미배정 요청이 없어요" : "해당하는 요청이 없어요"}
                  </p>
                ) : (
                  cards.map((r) => (
                    <RequestCard
                      key={r.id}
                      r={r}
                      column={col.key}
                      now={now}
                      selected={r.id === selectedId}
                      onSelect={() => selectRequest(r.id)}
                    />
                  ))
                )}
              </div>
            </section>
          );
        })}
      </div>

      <RequestPanelHost requests={requests} now={now} />
    </div>
  );
}

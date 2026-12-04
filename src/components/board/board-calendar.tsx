"use client";

import * as React from "react";
import { CalendarDaysIcon, ChevronLeftIcon, ChevronRightIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { kstStartOfDay } from "@/lib/time";
import {
  CALENDAR_WEEKDAYS,
  dayMarks,
  formatDayLabel,
  kstYearMonth,
  monthCells,
  shiftMonth,
} from "@/lib/board/calendar";
import type { BoardRequest } from "@/lib/board/use-board";

/**
 * 배정 현황 날짜 고르기: 작은 월별 달력
 * - 미배정이 있는 날은 빨간 점, 요청만 있는 날은 회색 점
 * - 날짜를 누르면 그 날 현황만 (onPick), ✕로 풀기 (onClear)
 */
export function BoardCalendar({
  requests,
  now,
  day,
  onPick,
  onClear,
}: {
  requests: BoardRequest[] | null;
  now: number;
  day: number | null;
  onPick: (dayStart: number) => void;
  onClear: () => void;
}) {
  const [open, setOpen] = React.useState(false);
  const [view, setView] = React.useState(() => kstYearMonth(day ?? now));
  const today = kstStartOfDay(now);
  const marks = React.useMemo(() => (requests ? dayMarks(requests) : new Map()), [requests]);
  const cells = React.useMemo(() => monthCells(view.year, view.month), [view]);

  const onOpenChange = (next: boolean) => {
    // 열 때마다 고른 날(없으면 데모 시각의 오늘)이 있는 달부터
    if (next) setView(kstYearMonth(day ?? now));
    setOpen(next);
  };

  return (
    <div className="flex items-center">
      <Popover open={open} onOpenChange={onOpenChange}>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            aria-label={day !== null ? `${formatDayLabel(day)} 보는 중, 날짜 바꾸기` : "날짜 골라 보기"}
            className={cn(day !== null && "rounded-r-none border-primary/50 bg-primary-soft text-primary-hover hover:bg-primary-soft")}
          >
            <CalendarDaysIcon />
            {day !== null ? formatDayLabel(day) : "날짜"}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-[292px] p-3">
          <div className="flex items-center justify-between">
            <Button variant="ghost" size="icon-sm" aria-label="이전 달" onClick={() => setView((v) => shiftMonth(v.year, v.month, -1))}>
              <ChevronLeftIcon />
            </Button>
            <p className="text-sm font-semibold tabular-nums" aria-live="polite">
              {view.year}년 {view.month}월
            </p>
            <Button variant="ghost" size="icon-sm" aria-label="다음 달" onClick={() => setView((v) => shiftMonth(v.year, v.month, 1))}>
              <ChevronRightIcon />
            </Button>
          </div>

          <div role="grid" aria-label={`${view.year}년 ${view.month}월`} className="grid grid-cols-7 gap-y-0.5 text-center">
            {CALENDAR_WEEKDAYS.map((w, i) => (
              <span key={w} className={cn("py-1 text-[11px] text-muted-foreground", i === 0 && "text-urgent/80")}>
                {w}
              </span>
            ))}
            {cells.map((c) => {
              const m = marks.get(c.start);
              const selected = day === c.start;
              const isToday = c.start === today;
              return (
                <button
                  key={c.start}
                  type="button"
                  role="gridcell"
                  aria-selected={selected}
                  aria-label={`${formatDayLabel(c.start)}${m ? ` · 요청 ${m.total}건${m.unassigned ? `, 미배정 ${m.unassigned}건` : ""}` : ""}${isToday ? " · 오늘" : ""}`}
                  onClick={() => {
                    onPick(c.start);
                    setOpen(false);
                  }}
                  className={cn(
                    "mx-auto flex size-9 flex-col items-center justify-center rounded-lg text-[13px] tabular-nums transition-colors",
                    selected ? "bg-primary font-semibold text-primary-foreground" : "hover:bg-muted",
                    !selected && isToday && "font-semibold ring-1 ring-primary",
                    !c.inMonth && !selected && "text-muted-foreground/50"
                  )}
                >
                  <span className="leading-none">{c.date}</span>
                  <span
                    aria-hidden
                    className={cn(
                      "mt-1 size-1 rounded-full",
                      !m ? "bg-transparent" : selected ? "bg-primary-foreground" : m.unassigned ? "bg-urgent" : "bg-muted-foreground/40"
                    )}
                  />
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between border-t pt-2 text-[11px] text-muted-foreground">
            <span className="flex items-center gap-3">
              <span className="flex items-center gap-1">
                <span className="size-1.5 rounded-full bg-urgent" />
                미배정 있음
              </span>
              <span className="flex items-center gap-1">
                <span className="size-1.5 rounded-full bg-muted-foreground/40" />
                요청 있음
              </span>
            </span>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs"
              onClick={() => {
                onPick(today);
                setOpen(false);
              }}
            >
              오늘
            </Button>
          </div>
        </PopoverContent>
      </Popover>
      {day !== null && (
        <Button
          variant="outline"
          size="sm"
          aria-label="날짜 선택 풀기"
          onClick={onClear}
          className="rounded-l-none border-l-0 border-primary/50 bg-primary-soft px-2 text-primary-hover hover:bg-primary-soft"
        >
          <XIcon />
        </Button>
      )}
    </div>
  );
}

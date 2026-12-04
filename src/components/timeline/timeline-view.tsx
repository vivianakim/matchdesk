"use client";

import * as React from "react";
import { ChevronLeftIcon, ChevronRightIcon, TriangleAlertIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { getBrowserSupabase } from "@/lib/supabase/browser";
import type { Language, LanguageSkill } from "@/lib/db/types";
import { LANGUAGES } from "@/lib/db/types";
import { LANGUAGE_NAMES } from "@/lib/db/taxonomy";
import { formatClock, formatDemoTime, useDemoClock } from "@/lib/demo-clock";
import { DAY, kstMinutes } from "@/lib/time";
import { urgencyOf, URGENCY_STYLES } from "@/lib/urgency";
import { useBoard, type BoardRequest } from "@/lib/board/use-board";
import { selectRequest } from "@/lib/board/selection";
import { RequestPanelHost } from "@/components/board/request-panel-host";
import {
  DAY_END_MIN,
  DAY_START_MIN,
  findConflicts,
  isInWeekOf,
  isOnDay,
  kstStartOfDay,
  layoutDay,
  minutesToPercent,
  workloadStats,
  type Conflict,
} from "@/lib/timeline/logic";

type InterpreterRow = { id: string; name: string; languages: LanguageSkill[] };
type SortKey = "name" | "load";

const HOURS = Array.from({ length: (DAY_END_MIN - DAY_START_MIN) / 60 + 1 }, (_, i) => DAY_START_MIN / 60 + i);
const LANE_HEIGHT = 26;
const SHORT_LANG: Record<Language, string> = { en: "EN", ja: "JA", zh: "ZH", th: "TH" };

function useInterpreters() {
  const [rows, setRows] = React.useState<InterpreterRow[] | null>(null);
  React.useEffect(() => {
    let cancelled = false;
    getBrowserSupabase()
      .from("interpreters")
      .select("id, name, languages")
      .order("name")
      .then(({ data }) => {
        if (!cancelled && data) setRows(data as InterpreterRow[]);
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return rows;
}

const hasInterpreter = (r: BoardRequest) => !!r.active;

export function TimelineView() {
  const { now, ready } = useDemoClock();
  const { requests, error } = useBoard();
  const interpreters = useInterpreters();
  const [picked, setPicked] = React.useState<number | null>(null); // null = 데모 시각의 오늘
  const [language, setLanguage] = React.useState<Language | "all">("all");
  const [sort, setSort] = React.useState<SortKey>("name");

  const today = kstStartOfDay(now);
  const day = picked ?? today;

  const range = React.useMemo(() => {
    if (!requests?.length) return null;
    const starts = requests.map((r) => kstStartOfDay(r.startsAt));
    return { min: Math.min(...starts), max: Math.max(...starts) };
  }, [requests]);

  const view = React.useMemo(() => {
    if (!requests || !interpreters) return null;
    const dayRequests = requests.filter((r) => isOnDay(r.startsAt, day));
    const assigned = requests.filter(hasInterpreter);

    // 이번 주 업무량: 전체 통역사 기준 (필터와 무관)
    const weekCount = new Map(interpreters.map((i) => [i.id, 0]));
    for (const r of assigned) {
      if (isInWeekOf(r.startsAt, day)) weekCount.set(r.active!.interpreterId, (weekCount.get(r.active!.interpreterId) ?? 0) + 1);
    }
    const stats = workloadStats([...weekCount.values()]);

    const conflicts = new Map<string, Conflict>();
    const rows = interpreters
      .filter((i) => language === "all" || i.languages.some((l) => l.language === language))
      .map((i) => {
        const items = dayRequests.filter((r) => r.active?.interpreterId === i.id);
        for (const c of findConflicts(items)) conflicts.set(c.id, c);
        return { interpreter: i, layout: layoutDay(items), week: weekCount.get(i.id) ?? 0 };
      })
      .sort((a, b) => (sort === "load" ? b.week - a.week : 0) || a.interpreter.name.localeCompare(b.interpreter.name, "ko"));

    const unassigned = dayRequests.filter((r) => r.status === "unassigned" && (language === "all" || r.language === language));
    return {
      rows,
      stats,
      conflicts,
      unassigned: layoutDay(unassigned),
      unassignedCount: unassigned.length,
      dayTotal: dayRequests.filter(hasInterpreter).length,
    };
  }, [requests, interpreters, day, language, sort]);

  if (error) return <p className="rounded-xl border border-urgent/30 bg-urgent-soft p-4 text-urgent">{error}</p>;

  const nowLeft = day === today ? minutesToPercent(kstMinutes(now)) : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">타임라인</h1>
          {view ? (
            <p className="mt-1 text-[13px] text-muted-foreground">
              이 날 통역 <span className="font-semibold text-foreground">{view.dayTotal}건</span>
              {view.unassignedCount > 0 && <> · 미배정 <span className="font-semibold text-foreground">{view.unassignedCount}건</span></>}
              {view.conflicts.size > 0 && <> · <span className="font-semibold text-urgent">일정 문제 {view.conflicts.size}건</span></>}
              {" · "}이번 주 최다 <span className="font-semibold text-foreground">{view.stats.max}건</span> · 최소{" "}
              <span className="font-semibold text-foreground">{view.stats.min}건</span> · 표준편차{" "}
              <span className="font-semibold text-foreground">{view.stats.stdDev}</span>
            </p>
          ) : (
            <Skeleton className="mt-2 h-4 w-96" />
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Segmented
            label="언어"
            value={language}
            onChange={setLanguage}
            items={[{ key: "all", label: "전체" }, ...LANGUAGES.map((l) => ({ key: l, label: LANGUAGE_NAMES[l].ko }))]}
          />
          <Segmented
            label="정렬"
            value={sort}
            onChange={setSort}
            items={[
              { key: "name", label: "이름순" },
              { key: "load", label: "업무량순" },
            ]}
          />
          <div className="flex items-center gap-1">
            <Button variant="outline" size="icon-sm" aria-label="이전 날" disabled={!range || day <= range.min} onClick={() => setPicked(day - DAY)}>
              <ChevronLeftIcon />
            </Button>
            <span className="min-w-28 text-center text-[13px] font-semibold tabular-nums">
              {ready ? formatDemoTime(day).split(" ").slice(0, 3).join(" ") : ""}
            </span>
            <Button variant="outline" size="icon-sm" aria-label="다음 날" disabled={!range || day >= range.max} onClick={() => setPicked(day + DAY)}>
              <ChevronRightIcon />
            </Button>
            <Button variant="ghost" size="sm" disabled={day === today} onClick={() => setPicked(null)}>
              오늘
            </Button>
          </div>
        </div>
      </div>

      <Legend />

      <div className="min-h-0 flex-1 overflow-auto rounded-xl border md:overflow-x-hidden">
        {/* 시간 눈금 */}
        <div className="sticky top-0 z-20 grid min-w-[680px] grid-cols-[124px_1fr] md:min-w-0 md:grid-cols-[176px_1fr] border-b bg-background">
          <div className="border-r px-3 py-1.5 text-xs text-muted-foreground">통역사 · 이번 주 배정</div>
          <div className="relative h-7">
            {HOURS.map((h) => (
              <span
                key={h}
                className="absolute top-1.5 -translate-x-1/2 text-[11px] text-muted-foreground tabular-nums first:translate-x-0 last:-translate-x-full"
                style={{ left: `${minutesToPercent(h * 60)}%` }}
              >
                {h}
              </span>
            ))}
          </div>
        </div>

        {!view ? (
          <div className="space-y-1 p-2">
            {Array.from({ length: 10 }, (_, i) => (
              <Skeleton key={i} className="h-8" />
            ))}
          </div>
        ) : (
          <>
            {view.unassignedCount > 0 && (
              <div className="grid min-w-[680px] grid-cols-[124px_1fr] md:min-w-0 md:grid-cols-[176px_1fr] border-b bg-surface">
                <div className="border-r px-3 py-1.5">
                  <p className="text-[13px] font-semibold">미배정</p>
                  <p className="text-[11px] text-muted-foreground">{view.unassignedCount}건 · 눌러서 배정</p>
                </div>
                <Track lanes={view.unassigned.lanes} nowLeft={nowLeft}>
                  {view.unassigned.placed.map((r) => {
                    const u = URGENCY_STYLES[urgencyOf(r.startsAt, now)];
                    return (
                      <Block
                        key={r.id}
                        r={r}
                        className={cn("border bg-background text-foreground hover:bg-surface", u.text)}
                        barClass={u.bar}
                        label={`${r.hospital.name} · ${LANGUAGE_NAMES[r.language].ko}`}
                      />
                    );
                  })}
                </Track>
              </div>
            )}

            {view.rows.map(({ interpreter: i, layout, week }) => (
              <div key={i.id} className="grid min-w-[680px] grid-cols-[124px_1fr] md:min-w-0 md:grid-cols-[176px_1fr] border-b last:border-b-0">
                <div className="flex items-center gap-2 border-r px-3 py-1">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-semibold">{i.name}</p>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {i.languages.map((l) => `${SHORT_LANG[l.language]} ${l.grade}`).join(" · ")}
                    </p>
                  </div>
                  <div className="w-10 shrink-0" title={`이번 주 배정 ${week}건`}>
                    <p className="text-right text-xs tabular-nums">{week}</p>
                    <div className="mt-0.5 h-1 rounded-full bg-muted">
                      <div className="h-1 rounded-full bg-primary" style={{ width: `${view.stats.max ? (week / view.stats.max) * 100 : 0}%` }} />
                    </div>
                  </div>
                </div>
                <Track lanes={layout.lanes} nowLeft={nowLeft}>
                  {layout.placed.map((r) => {
                    const conflict = view.conflicts.get(r.id);
                    return (
                      <Block
                        key={r.id}
                        r={r}
                        className={statusClass(r)}
                        conflict={conflict}
                        label={r.hospital.name}
                      />
                    );
                  })}
                </Track>
              </div>
            ))}
          </>
        )}
      </div>

      <RequestPanelHost requests={requests} now={now} />
    </div>
  );
}

function statusClass(r: BoardRequest) {
  if (r.status === "completed") return "bg-done text-white hover:opacity-90";
  if (r.status === "in_progress") return "bg-in-progress text-white hover:opacity-90";
  if (r.active?.status === "proposed") return "border border-dashed border-assigned bg-primary-soft text-primary-hover hover:opacity-90";
  return "bg-assigned text-white hover:opacity-90";
}

function Track({ lanes, nowLeft, children }: { lanes: number; nowLeft: number | null; children: React.ReactNode }) {
  return (
    <div className="relative" style={{ height: lanes * LANE_HEIGHT + 8 }}>
      {HOURS.slice(1, -1).map((h) => (
        <div key={h} className="absolute inset-y-0 w-px bg-border/60" style={{ left: `${minutesToPercent(h * 60)}%` }} />
      ))}
      {children}
      {nowLeft !== null && <div aria-hidden className="absolute inset-y-0 z-10 w-0.5 bg-foreground/70" style={{ left: `${nowLeft}%` }} />}
    </div>
  );
}

function Block({
  r,
  className,
  barClass,
  conflict,
  label,
}: {
  r: BoardRequest & { left: number; width: number; lane: number };
  className: string;
  barClass?: string;
  conflict?: Conflict;
  label: string;
}) {
  const end = r.startsAt + r.durationMinutes * 60_000;
  const warning =
    conflict?.kind === "overlap"
      ? "앞 일정과 시간이 겹쳐요"
      : conflict
        ? `이동 시간이 부족해요 (필요 ${conflict.neededMinutes}분, 여유 ${conflict.gapMinutes}분)`
        : null;
  const who = r.active?.interpreterName;
  return (
    <button
      type="button"
      onClick={() => selectRequest(r.id)}
      title={[`${r.hospital.name} · ${r.procedure.name}`, `${formatClock(r.startsAt)}–${formatClock(end)}`, who, warning].filter(Boolean).join("\n")}
      className={cn(
        "absolute z-[5] flex h-[22px] items-center gap-1 overflow-hidden rounded px-1.5 text-left text-[11px] whitespace-nowrap transition-opacity",
        className,
        conflict && "ring-2 ring-urgent"
      )}
      style={{ left: `${r.left}%`, width: `${r.width}%`, top: 4 + r.lane * LANE_HEIGHT }}
    >
      {barClass && <span className={cn("absolute inset-y-0 left-0 w-1", barClass)} />}
      {conflict && <TriangleAlertIcon className="size-3 shrink-0" />}
      <span className={cn("truncate", barClass && "pl-1")}>{label}</span>
    </button>
  );
}

function Legend() {
  const items = [
    { label: "수락 대기", className: "border border-dashed border-assigned bg-primary-soft" },
    { label: "배정완료", className: "bg-assigned" },
    { label: "진행중", className: "bg-in-progress" },
    { label: "완료", className: "bg-done" },
  ];
  return (
    <div className="mb-2 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
      {items.map((i) => (
        <span key={i.label} className="flex items-center gap-1.5">
          <span className={cn("size-3 rounded-sm", i.className)} />
          {i.label}
        </span>
      ))}
      <span className="flex items-center gap-1.5">
        <span className="h-3 w-0.5 bg-foreground/70" />
        데모 시각
      </span>
      <span className="flex items-center gap-1.5">
        <span className="size-3 rounded-sm ring-2 ring-urgent" />
        겹침·이동 시간 부족
      </span>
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

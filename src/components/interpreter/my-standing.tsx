"use client";

import * as React from "react";
import { CheckIcon, ChevronDownIcon, ShieldCheckIcon } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useLocale } from "@/i18n/locale-provider";
import { fill } from "@/i18n/dictionaries/ko";
import { LANGUAGE_NAMES } from "@/lib/db/taxonomy";
import { formatShortTime, useDemoClock } from "@/lib/demo-clock";
import { GRADE_CRITERIA_BY_GRADE } from "@/lib/interpreters/grades";
import { RELIABILITY_EVENT_LABELS } from "@/lib/interpreters/reliability";
import { getMyStanding, type MyStanding } from "@/app/actions/standing";
import { useInterpreter } from "./interpreter-context";

/** 내 일정 탭 위: 신뢰도 점수와 언어별 등급 (누르면 감점 기록·다음 등급 조건) */
export function MyStandingCard({ interpreterId }: { interpreterId: string }) {
  const { t, locale } = useLocale();
  const { now } = useDemoClock();
  const [data, setData] = React.useState<MyStanding | null>(null);
  const [open, setOpen] = React.useState(false);
  // 확정 취소·체크인 등으로 내 배정이 바뀌면 다시 계산
  const { assignments } = useInterpreter();
  const version = assignments?.map((a) => `${a.id}:${a.status}:${a.checkin?.checkedInAt ?? ""}`).join("|") ?? "";

  React.useEffect(() => {
    let cancelled = false;
    getMyStanding(interpreterId).then((res) => {
      if (!cancelled && res.ok) setData(res.data);
    });
    return () => {
      cancelled = true;
    };
  }, [interpreterId, now, version]);

  if (!data) return <Skeleton className="h-16 rounded-xl" />;
  const s = t.standing;
  const tone = data.reliability >= 90 ? "text-primary-hover" : data.reliability >= 70 ? "text-caution" : "text-urgent";

  return (
    <section className="rounded-xl border bg-background">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left"
      >
        <ShieldCheckIcon className={cn("size-5 shrink-0", tone)} />
        <div className="min-w-0 flex-1">
          <p className="text-xs text-muted-foreground">{s.title}</p>
          <p className="truncate text-[13px]">
            <span className={cn("text-base font-semibold tabular-nums", tone)}>{data.reliability}</span>
            <span className="text-muted-foreground"> / 100 · </span>
            {data.languages.map((l) => `${LANGUAGE_NAMES[l.language][locale]} ${l.grade}`).join(" · ")}
          </p>
        </div>
        <span className="flex shrink-0 items-center gap-0.5 text-xs text-muted-foreground">
          {open ? s.hide : s.show}
          <ChevronDownIcon className={cn("size-4 transition-transform", open && "rotate-180")} />
        </span>
      </button>

      {open && (
        <div className="space-y-4 border-t px-4 py-3 text-[13px]">
          <div className="space-y-1.5">
            <p className="font-semibold">{s.reliability}</p>
            <p className="text-xs text-muted-foreground">{s.why}</p>
            {data.events.length === 0 ? (
              <p className="rounded-lg bg-surface px-3 py-2 text-xs">{s.noEvents}</p>
            ) : (
              <ul className="divide-y rounded-lg border">
                {data.events.map((e, i) => (
                  <li key={i} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                    <span className="min-w-0 truncate">
                      {RELIABILITY_EVENT_LABELS[e.kind][locale]} · {e.hospitalName} · {formatShortTime(e.startsAt, locale)}
                    </span>
                    <span className="shrink-0 font-semibold text-urgent tabular-nums">−{e.points}</span>
                  </li>
                ))}
              </ul>
            )}
            <p className="text-xs text-muted-foreground">{fill(s.onTime, { n: data.onTime, p: data.recovered })}</p>
            <p className="rounded-lg bg-surface px-3 py-2 text-xs leading-5">{s.how}</p>
          </div>

          <div className="space-y-2">
            <p className="font-semibold">
              {s.grades} <span className="text-xs font-normal text-muted-foreground">· {s.assumed}</span>
            </p>
            {data.languages.map((l) => {
              const c = GRADE_CRITERIA_BY_GRADE[l.grade];
              return (
                <div key={l.language} className="rounded-lg border px-3 py-2.5">
                  <p className="font-semibold">
                    {LANGUAGE_NAMES[l.language][locale]} {l.grade}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {s.scope}: {c.scope[locale]}
                  </p>
                  {l.next ? (
                    <div className="mt-2">
                      <p className="text-xs font-semibold">{fill(s.next, { grade: l.next.rule.to })}</p>
                      <ul className="mt-1 space-y-0.5 text-xs">
                        {l.next.checks.map((ch) => (
                          <li key={ch.key} className={cn("flex items-center gap-1.5", ch.ok ? "text-primary-hover" : "text-muted-foreground")}>
                            <CheckIcon className={cn("size-3.5", !ch.ok && "opacity-30")} />
                            {fill(ch.key === "sessions" ? s.sessions : ch.key === "reliability" ? s.reliabilityNeed : s.ratingNeed, {
                              have: ch.have === null ? "–" : ch.key === "rating" ? ch.have.toFixed(1) : ch.have,
                              need: ch.need,
                            })}
                          </li>
                        ))}
                        <li className="flex items-center gap-1.5 text-muted-foreground">
                          <CheckIcon className="size-3.5 opacity-30" />
                          {fill(s.also, { text: l.next.rule.other[locale] })}
                        </li>
                      </ul>
                    </div>
                  ) : (
                    <p className="mt-1 text-xs text-primary-hover">{s.top}</p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}

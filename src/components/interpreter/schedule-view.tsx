"use client";

import Link from "next/link";
import { CalendarDaysIcon, CheckCircle2Icon } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { useLocale } from "@/i18n/locale-provider";
import { fill } from "@/i18n/dictionaries/ko";
import { formatClock, formatShortTime, useDemoClock } from "@/lib/demo-clock";
import { doneToday, groupUpcoming, relativeDay } from "@/lib/interpreter/field";
import { useInterpreter } from "./interpreter-context";
import { AssignmentCard } from "./assignment-card";
import { ConfirmedActions } from "./confirmed-actions";
import { MyStandingCard } from "./my-standing";

/** 내 일정 탭: 다가오는 통역을 날짜별로 + 오늘 마친 통역 */
export function ScheduleView() {
  const { t, locale } = useLocale();
  const { now } = useDemoClock();
  const { current, assignments, loading } = useInterpreter();

  const groups = assignments ? groupUpcoming(assignments) : [];
  const done = assignments ? doneToday(assignments, now) : [];
  const total = groups.reduce((s, g) => s + g.items.length, 0);

  const dayLabel = (dayStart: number) => {
    const rel = relativeDay(dayStart, now);
    const date = formatShortTime(dayStart, locale).split(" ").slice(0, 2).join(" "); // "11/7 (토)"
    return rel ? `${t.schedule[rel]} · ${date}` : date;
  };

  return (
    <>
      <h1 className="text-xl font-semibold">{t.schedule.title}</h1>
      {total > 0 && <p className="mt-1 text-[13px] text-muted-foreground">{fill(t.schedule.subtitle, { n: total })}</p>}
      {current && (
        <div className="mt-4">
          <MyStandingCard interpreterId={current.id} />
        </div>
      )}

      {loading ? (
        <Skeleton className="mt-4 h-56 rounded-xl" />
      ) : total === 0 && done.length === 0 ? (
        <div className="mt-4 flex flex-col items-center rounded-xl border border-dashed bg-surface px-6 py-14 text-center">
          <CalendarDaysIcon className="mb-3 size-6 text-muted-foreground" />
          <p className="font-semibold">{t.schedule.empty}</p>
          <p className="mt-1 text-[13px] text-muted-foreground">{t.schedule.emptyHint}</p>
        </div>
      ) : (
        <div className="mt-4 space-y-5">
          {groups.map((g) => (
            <section key={g.dayStart} className="space-y-2">
              <h2 className="text-[13px] font-semibold text-muted-foreground">{dayLabel(g.dayStart)}</h2>
              {g.items.map((a) => (
                <AssignmentCard key={a.id} a={a}>
                  {a.status === "proposed" ? (
                    <Link
                      href="/interpreter/requests"
                      className="flex min-h-11 items-center justify-center rounded-lg bg-caution-soft text-sm font-semibold text-caution"
                    >
                      {t.schedule.waiting} · {t.schedule.waitingHint}
                    </Link>
                  ) : a.request.status === "in_progress" ? (
                    <Link
                      href="/interpreter/field"
                      className="flex min-h-11 items-center justify-center gap-1.5 rounded-lg bg-primary-soft text-sm font-semibold text-primary-hover"
                    >
                      <span className="size-1.5 rounded-full bg-in-progress" />
                      {t.schedule.inProgress} · {t.schedule.goField}
                    </Link>
                  ) : (
                    <ConfirmedActions a={a} />
                  )}
                </AssignmentCard>
              ))}
            </section>
          ))}

          {done.length > 0 && (
            <section className="space-y-2">
              <h2 className="text-[13px] font-semibold text-muted-foreground">{t.schedule.doneToday}</h2>
              <ul className="divide-y rounded-xl border bg-background">
                {done.map((a) => (
                  <li key={a.id} className="flex items-center gap-2 px-4 py-3 text-[13px]">
                    <CheckCircle2Icon className="size-4 shrink-0 text-done" />
                    <span className="min-w-0 flex-1 truncate">
                      {a.request.hospital.name} · {locale === "en" ? (a.request.procedure.nameEn ?? a.request.procedure.name) : a.request.procedure.name}
                    </span>
                    <span className="shrink-0 text-xs text-done-text">
                      {formatClock(a.checkin!.checkedInAt!)}–{formatClock(a.checkin!.checkedOutAt!)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </>
  );
}

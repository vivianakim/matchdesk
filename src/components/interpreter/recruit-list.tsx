"use client";

import * as React from "react";
import { toast } from "sonner";
import { ClockIcon, Loader2Icon, MapPinIcon, MegaphoneIcon, UsersIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useLocale } from "@/i18n/locale-provider";
import { fill } from "@/i18n/dictionaries/ko";
import { LANGUAGE_NAMES } from "@/lib/db/taxonomy";
import { formatShortTime, useDemoClock } from "@/lib/demo-clock";
import { formatTimeLeftIn } from "@/lib/urgency";
import { placeName } from "@/lib/i18n-places";
import { applyToRecruitment, getRecruitmentsFor, type OpenRecruitment, type RecruitResult } from "@/app/actions/recruit";

/**
 * 통역사 앱: 모집 중인 요청에 지원 / 지원 취소, 최근 모집 결과.
 * 선착순이 아니라 마감 때 점수로 확정돼요.
 */
export function RecruitList({ interpreterId }: { interpreterId: string }) {
  const { t, locale } = useLocale();
  const { now } = useDemoClock();
  const [data, setData] = React.useState<{ now: number; open: OpenRecruitment[]; results: RecruitResult[] } | null>(null);
  const [reloadKey, setReloadKey] = React.useState(0);
  const [busy, setBusy] = React.useState<string | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    getRecruitmentsFor(interpreterId).then((res) => {
      if (cancelled) return;
      if (res.ok) setData(res.data);
      else toast.error(res.error);
    });
    return () => {
      cancelled = true;
    };
  }, [interpreterId, now, reloadKey]);

  // 다른 탭에서 모집이 열리거나 닫혀도 따라오게 30초마다 다시 불러요
  React.useEffect(() => {
    const id = setInterval(() => setReloadKey((k) => k + 1), 30_000);
    return () => clearInterval(id);
  }, []);

  const act = async (o: OpenRecruitment) => {
    setBusy(o.requestId);
    const withdraw = o.mine === "applied";
    const res = await applyToRecruitment(o.requestId, interpreterId, withdraw);
    setBusy(null);
    if (!res.ok) {
      toast.error(res.error);
    } else {
      toast.success(withdraw ? t.recruit.withdrawn : t.recruit.applied);
    }
    setReloadKey((k) => k + 1);
  };

  if (!data) return <Skeleton className="h-44 rounded-xl" />;

  return (
    <section className="space-y-3">
      <div>
        <h2 className="flex items-center gap-2 text-base font-semibold">
          <MegaphoneIcon className="size-4 text-primary" />
          {t.recruit.title}
          {data.open.length > 0 && (
            <span className="rounded-full bg-primary px-1.5 text-[11px] leading-5 text-primary-foreground">{data.open.length}</span>
          )}
        </h2>
        <p className="mt-0.5 text-[13px] text-muted-foreground">{t.recruit.subtitle}</p>
      </div>

      {data.open.length === 0 ? (
        <div className="rounded-xl border border-dashed bg-surface px-6 py-8 text-center">
          <p className="text-[13px] font-semibold">{t.recruit.empty}</p>
          <p className="mt-1 text-xs text-muted-foreground">{t.recruit.emptyHint}</p>
        </div>
      ) : (
        data.open.map((o) => {
          const minsLeft = Math.ceil((o.closesAt - data.now) / 60_000);
          const applied = o.mine === "applied";
          return (
            <article key={o.requestId} className={cn("rounded-xl border bg-background p-4", applied && "border-primary/40")}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{locale === "en" ? o.procedureNameEn : o.procedureName}</p>
                  <p className="text-[13px] text-muted-foreground">
                    {formatTimeLeftIn(o.startsAt, data.now, locale)}
                  </p>
                </div>
                <span className="shrink-0 rounded-md bg-primary-soft px-1.5 py-0.5 text-xs font-semibold text-primary-hover">
                  {minsLeft > 0 ? fill(t.recruit.closesIn, { n: minsLeft }) : t.recruit.closingNow}
                </span>
              </div>
              <ul className="mt-3 space-y-1.5 text-[13px]">
                <li className="flex items-center gap-2">
                  <ClockIcon className="size-4 shrink-0 text-muted-foreground" />
                  {formatShortTime(o.startsAt, locale)} · {fill(t.request.minutes, { n: o.durationMinutes })}
                </li>
                <li className="flex items-center gap-2">
                  <MapPinIcon className="size-4 shrink-0 text-muted-foreground" />
                  {o.hospitalName} · {placeName(o.hospitalDistrict, locale)} {placeName(o.hospitalNeighborhood, locale)}
                </li>
                <li className="flex items-center gap-2 text-muted-foreground">
                  <UsersIcon className="size-4 shrink-0" />
                  {t.request.patient}: {LANGUAGE_NAMES[o.language][locale]} · {o.patientNationality} ·{" "}
                  {fill(t.recruit.applicants, { n: o.applicantCount })}
                </li>
              </ul>
              {(o.isSurgery || o.isFirstVisit) && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {o.isSurgery && <span className="rounded-md bg-muted px-2 py-0.5 text-xs">{t.request.surgery}</span>}
                  {o.isFirstVisit && <span className="rounded-md bg-muted px-2 py-0.5 text-xs">{t.request.firstVisit}</span>}
                </div>
              )}
              <Button
                className="mt-3 h-11 w-full"
                variant={applied ? "outline" : "default"}
                disabled={busy !== null}
                onClick={() => act(o)}
              >
                {busy === o.requestId && <Loader2Icon className="animate-spin" />}
                {applied ? `${t.recruit.appliedBadge} · ${t.recruit.withdraw}` : t.recruit.apply}
              </Button>
            </article>
          );
        })
      )}

      <details className="rounded-lg bg-surface px-3 py-2 text-xs text-muted-foreground">
        <summary className="cursor-pointer font-semibold text-foreground">{t.recruit.howTitle}</summary>
        <p className="mt-1">{t.recruit.how}</p>
      </details>

      {data.results.length > 0 && (
        <div className="space-y-2 pt-2">
          <h3 className="text-[13px] font-semibold">{t.recruit.results}</h3>
          {data.results.map((x) => {
            const text =
              x.result === "confirmed"
                ? t.recruit.confirmed
                : x.result === "standby"
                  ? fill(t.recruit.standby, { n: x.standbyRank ?? 1 })
                  : t.recruit.notSelected;
            const [badge, hint] = text.split(" · ");
            return (
              <div key={x.requestId} className="rounded-xl border px-3 py-2.5 text-[13px]">
                <div className="flex items-start justify-between gap-3">
                  <p className="min-w-0 truncate font-semibold">
                    {x.hospitalName} · {locale === "en" ? x.procedureNameEn : x.procedureName}
                  </p>
                  <span
                    className={cn(
                      "shrink-0 rounded-md px-1.5 py-0.5 text-xs",
                      x.result === "confirmed"
                        ? "bg-primary-soft font-semibold text-primary-hover"
                        : x.result === "standby"
                          ? "bg-caution-soft text-caution"
                          : "bg-muted text-muted-foreground"
                    )}
                  >
                    {badge}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {formatShortTime(x.startsAt, locale)}
                  {hint && ` · ${hint}`}
                </p>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

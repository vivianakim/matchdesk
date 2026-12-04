"use client";

import { BookOpenIcon, ClockIcon, MapPinIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLocale } from "@/i18n/locale-provider";
import { fill } from "@/i18n/dictionaries/ko";
import { LANGUAGE_NAMES, SUBCATEGORIES } from "@/lib/db/taxonomy";
import { formatShortTime, useDemoClock } from "@/lib/demo-clock";
import { formatTimeLeftIn } from "@/lib/urgency";
import { placeName } from "@/lib/i18n-places";
import type { MyAssignment } from "@/lib/interpreter/use-interpreter-data";

/** 통역사 화면의 배정 카드 (배정 요청·내 일정 공용). 아래쪽에 버튼 등을 children으로 */
export function AssignmentCard({ a, children }: { a: MyAssignment; children?: React.ReactNode }) {
  const { locale, t } = useLocale();
  const { now } = useDemoClock();
  const r = a.request;
  const procedureName = locale === "en" ? (r.procedure.nameEn ?? r.procedure.name) : r.procedure.name;
  const sub = SUBCATEGORIES[r.procedure.subcategoryId];
  const soon = r.startsAt - now <= 24 * 3_600_000;

  return (
    <article className="rounded-xl border bg-background p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-semibold">{procedureName}</p>
          <p className="text-[13px] text-muted-foreground">{locale === "en" ? sub.en : sub.ko}</p>
        </div>
        <span className={cn("shrink-0 text-xs font-semibold", soon ? "text-urgent" : "text-muted-foreground")}>
          {formatTimeLeftIn(r.startsAt, now, locale)}
        </span>
      </div>

      <ul className="mt-3 space-y-1.5 text-[13px]">
        <li className="flex items-center gap-2">
          <ClockIcon className="size-4 shrink-0 text-muted-foreground" />
          {formatShortTime(r.startsAt, locale)} · {fill(t.request.minutes, { n: r.durationMinutes })}
        </li>
        <li className="flex items-center gap-2">
          <MapPinIcon className="size-4 shrink-0 text-muted-foreground" />
          {r.hospital.name} · {placeName(r.hospital.district, locale)} {placeName(r.hospital.neighborhood, locale)}
        </li>
        <li className="flex items-center gap-2 text-muted-foreground">
          <span className="w-4 shrink-0 text-center text-[11px]">{r.language.toUpperCase()}</span>
          {t.request.patient}: {LANGUAGE_NAMES[r.language][locale]} · {r.patientNationality}
        </li>
      </ul>

      {(r.procedure.isSurgery || r.isFirstVisit || r.specialTags.length > 0) && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {r.procedure.isSurgery && <Tag>{t.request.surgery}</Tag>}
          {r.isFirstVisit && <Tag>{t.request.firstVisit}</Tag>}
          {r.specialTags.map((tag) => (
            <Tag key={tag}>{t.request.tags[tag]}</Tag>
          ))}
        </div>
      )}
      {r.notes && <p className="mt-2 rounded-lg bg-surface px-3 py-2 text-[13px]">{r.notes}</p>}

      {r.hospital.guideUrl && (
        <a
          href={r.hospital.guideUrl}
          target="_blank"
          rel="noreferrer"
          className="mt-3 inline-flex min-h-11 items-center gap-1.5 text-[13px] font-semibold text-primary"
        >
          <BookOpenIcon className="size-4" />
          {t.request.guide}
        </a>
      )}

      {children && <div className="mt-4">{children}</div>}
    </article>
  );
}

function Tag({ children }: { children: React.ReactNode }) {
  return <span className="rounded-md bg-muted px-2 py-0.5 text-xs">{children}</span>;
}

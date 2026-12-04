"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { BookOpenTextIcon, CheckIcon, Loader2Icon, MegaphoneIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useLocale } from "@/i18n/locale-provider";
import { fill } from "@/i18n/dictionaries/ko";
import { useDemoClock } from "@/lib/demo-clock";
import { formatShortTime } from "@/lib/demo-clock-format";
import { isScheduled, type PolicyChange } from "@/lib/changes/logic";
import { ackPolicyChange } from "@/app/actions/changes";
import { ChangeDiff } from "@/components/changes/change-diff";
import { useInterpreter } from "./interpreter-context";
import { usePolicyNotices } from "./policy-notices";

/** 운영 기준 변경 공지: 요약, 이유, 바뀐 부분, 시행 시각, 확인했어요 */
export function NoticesView() {
  const { t } = useLocale();
  const { notices } = usePolicyNotices();
  const focused = useSearchParams().get("id");
  const ready = notices !== null;

  React.useEffect(() => {
    if (focused && ready) document.getElementById(`notice-${focused}`)?.scrollIntoView();
  }, [focused, ready]);

  return (
    <>
      <h1 className="text-xl font-semibold">{t.notices.title}</h1>
      <p className="mt-1 text-[13px] text-muted-foreground">{t.notices.subtitle}</p>
      {!notices ? (
        <Skeleton className="mt-4 h-48 rounded-xl" />
      ) : notices.length === 0 ? (
        <div className="mt-4 flex flex-col items-center rounded-xl border border-dashed bg-surface px-6 py-14 text-center">
          <MegaphoneIcon className="mb-3 size-6 text-muted-foreground" />
          <p className="font-semibold">{t.notices.empty}</p>
        </div>
      ) : (
        <ul className="mt-4 space-y-3">
          {notices.map((c) => (
            <NoticeCard key={c.id} c={c} focused={focused === c.id} />
          ))}
        </ul>
      )}
    </>
  );
}

function NoticeCard({ c, focused }: { c: PolicyChange; focused: boolean }) {
  const { locale, t } = useLocale();
  const { now } = useDemoClock();
  const { current } = useInterpreter();
  const [busy, setBusy] = React.useState(false);
  const mine = c.acks.find((a) => a.interpreterId === current?.id);
  const acked = mine?.ackedAt ?? null;
  const scheduled = isScheduled(c, now);
  const guideItems = c.items.filter((i) => i.doc === "guide");

  return (
    <li id={`notice-${c.id}`} className={cn("scroll-mt-2 space-y-3 rounded-xl border p-3", focused && "border-primary ring-1 ring-primary", !acked && "bg-background")}>
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <span className={cn("rounded-md px-1.5 py-0.5 font-semibold", scheduled ? "bg-caution-soft text-caution" : "bg-muted text-foreground")}>
          {fill(scheduled ? t.notices.scheduled : t.notices.active, { time: formatShortTime(c.effectiveAt, locale) })}
        </span>
        {!acked && <span className="rounded-md bg-urgent-soft px-1.5 py-0.5 font-semibold text-urgent">{t.notices.needsAck}</span>}
        {locale === "en" && <span className="rounded-md bg-muted px-1.5 py-0.5 text-muted-foreground">{t.guide.translationPending}</span>}
      </div>

      <div>
        <p className="text-sm font-semibold">{c.summary}</p>
        <p className="mt-1 text-[13px]">
          <span className="text-xs font-semibold text-muted-foreground">{t.notices.reason}</span>
          <br />
          {c.reason}
        </p>
      </div>

      <div className="space-y-2">
        <p className="text-xs font-semibold text-muted-foreground">{t.notices.changed}</p>
        {c.items.map((item) => (
          <div key={`${item.doc}-${item.key}`} className="space-y-1">
            <p className="text-[13px] font-semibold">{item.title}</p>
            <ChangeDiff item={item} labels={{ before: t.notices.before, after: t.notices.after, added: t.notices.added }} />
          </div>
        ))}
      </div>

      {guideItems.map((item) => (
        <Link key={item.key} href={`/interpreter/guide?section=${item.key}`} className="flex min-h-11 items-center gap-1.5 text-[13px] font-semibold text-primary-hover">
          <BookOpenTextIcon className="size-4" />
          {fill(t.notices.openGuide, { title: item.title })}
        </Link>
      ))}

      {acked ? (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <CheckIcon className="size-3.5" />
          {fill(t.notices.ackedAt, { time: formatShortTime(acked, locale) })}
        </p>
      ) : (
        mine &&
        current && (
          <Button
            className="h-11 w-full"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              const res = await ackPolicyChange(c.id, current.id);
              setBusy(false);
              if (res.ok) toast.success(t.notices.ackToast);
              else toast.error(res.error);
            }}
          >
            {busy && <Loader2Icon className="animate-spin" />}
            {t.notices.ack}
          </Button>
        )
      )}
    </li>
  );
}

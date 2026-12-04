"use client";

import * as React from "react";
import { toast } from "sonner";
import { Loader2Icon, LogInIcon, LogOutIcon, MapPinIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useLocale } from "@/i18n/locale-provider";
import { fill } from "@/i18n/dictionaries/ko";
import { formatClock, useDemoClock } from "@/lib/demo-clock";
import { pickFieldSession } from "@/lib/interpreter/field";
import { checkIn, checkOut } from "@/app/actions/interpreter";
import { useInterpreter } from "./interpreter-context";
import { AssignmentCard } from "./assignment-card";

/** 현장 탭: 체크인·체크아웃 */
export function FieldView() {
  const { t } = useLocale();
  const { now } = useDemoClock();
  const { current, assignments, loading } = useInterpreter();
  const [busy, setBusy] = React.useState(false);

  const session = assignments ? pickFieldSession(assignments, now) : null;

  const run = async (fn: () => ReturnType<typeof checkIn>, success: string) => {
    setBusy(true);
    const res = await fn();
    setBusy(false);
    if (res.ok) toast.success(success);
    else toast.error(t.errors[res.code ?? "unknown"]);
  };

  return (
    <>
      <h1 className="text-xl font-semibold">{t.field.title}</h1>

      {loading ? (
        <Skeleton className="mt-4 h-64 rounded-xl" />
      ) : !session || !current ? (
        <div className="mt-4 flex flex-col items-center rounded-xl border border-dashed bg-surface px-6 py-14 text-center">
          <MapPinIcon className="mb-3 size-6 text-muted-foreground" />
          <p className="font-semibold">{t.field.empty}</p>
          <p className="mt-1 text-[13px] text-muted-foreground">{t.field.emptyHint}</p>
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          <p className="flex items-center gap-1.5 text-[13px] font-semibold">
            {session.mode === "in_session" && <span className="size-2 rounded-full bg-in-progress" />}
            {session.mode === "in_session" ? t.field.now : t.field.next}
          </p>

          <AssignmentCard a={session.assignment}>
            {session.mode === "in_session" ? (
              <div className="space-y-3">
                <p className="text-[13px] text-muted-foreground">
                  {fill(t.field.checkedInAt, { time: formatClock(session.checkedInAt) })}
                  {session.lateMinutes > 0 && (
                    <span className="ml-1.5 font-semibold text-caution">· {fill(t.field.late, { n: session.lateMinutes })}</span>
                  )}
                  <span className="ml-1.5">
                    · {fill(t.field.elapsed, { n: Math.max(0, Math.floor((now - session.checkedInAt) / 60_000)) })}
                  </span>
                </p>
                <Button
                  className="h-12 w-full text-base"
                  disabled={busy}
                  onClick={() => run(() => checkOut(session.assignment.id, current.id), t.field.checkedOut)}
                >
                  {busy ? <Loader2Icon className="animate-spin" /> : <LogOutIcon />}
                  {t.field.checkOut}
                </Button>
              </div>
            ) : (
              <div className="space-y-2">
                <Button
                  className="h-12 w-full text-base"
                  disabled={busy || !session.canCheckIn}
                  onClick={() => run(() => checkIn(session.assignment.id, current.id), t.field.checkedIn)}
                >
                  {busy ? <Loader2Icon className="animate-spin" /> : <LogInIcon />}
                  {t.field.checkIn}
                </Button>
                {!session.canCheckIn && (
                  <p className="text-center text-xs text-muted-foreground">
                    {fill(t.field.checkInOpensAt, { time: formatClock(session.opensAt) })}
                  </p>
                )}
              </div>
            )}
          </AssignmentCard>
        </div>
      )}
    </>
  );
}

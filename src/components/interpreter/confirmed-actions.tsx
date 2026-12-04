"use client";

import * as React from "react";
import { toast } from "sonner";
import { BellRingIcon, CheckCircle2Icon, Loader2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useLocale } from "@/i18n/locale-provider";
import { useDemoClock } from "@/lib/demo-clock";
import { HOUR } from "@/lib/time";
import { reconfirmState } from "@/lib/interpreter/reconfirm";
import { WITHDRAW_REASON_CODES, type WithdrawReasonCode } from "@/lib/interpreter/constants";
import type { MyAssignment } from "@/lib/interpreter/use-interpreter-data";
import { reconfirmAssignment, withdrawAssignment } from "@/app/actions/interpreter";
import { RELIABILITY } from "@/lib/interpreters/reliability";
import { useInterpreter } from "./interpreter-context";

/** 내 일정의 확정 카드 아래: 전날 일정 확인, 확정 후 취소 */
export function ConfirmedActions({ a }: { a: MyAssignment }) {
  const { t } = useLocale();
  const { now } = useDemoClock();
  const { current } = useInterpreter();
  const [busy, setBusy] = React.useState(false);
  const [withdrawing, setWithdrawing] = React.useState(false);

  if (a.status !== "accepted" || a.request.status !== "assigned" || a.checkin?.checkedInAt) return null;
  const state = reconfirmState({ startsAt: a.request.startsAt, confirmedAt: a.confirmedAt, reconfirmedAt: a.reconfirmedAt }, now);

  return (
    <div className="space-y-2">
      {(state === "asked" || state === "missing") && (
        <div className={cn("rounded-lg px-3 py-2.5", state === "missing" ? "bg-urgent-soft" : "bg-caution-soft")}>
          <p className={cn("flex items-center gap-1.5 text-[13px] font-semibold", state === "missing" ? "text-urgent" : "text-caution")}>
            <BellRingIcon className="size-4" />
            {state === "missing" ? t.reconfirm.missing : t.reconfirm.ask}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">{t.reconfirm.askHint}</p>
          <Button
            className="mt-2 h-11 w-full"
            disabled={busy || !current}
            onClick={async () => {
              if (!current) return;
              setBusy(true);
              const res = await reconfirmAssignment(a.id, current.id);
              setBusy(false);
              if (res.ok) toast.success(t.reconfirm.toast);
              else toast.error(t.errors[res.code ?? "unknown"]);
            }}
          >
            {busy && <Loader2Icon className="animate-spin" />}
            {t.reconfirm.button}
          </Button>
        </div>
      )}
      {state === "done" && (
        <p className="flex items-center gap-1.5 text-xs text-primary-hover">
          <CheckCircle2Icon className="size-4" />
          {t.reconfirm.done}
        </p>
      )}
      <div className="flex justify-end">
        <button type="button" className="min-h-11 px-1 text-xs text-muted-foreground underline underline-offset-2" onClick={() => setWithdrawing(true)}>
          {t.withdraw.open}
        </button>
      </div>
      <WithdrawDialog a={a} open={withdrawing} now={now} onClose={() => setWithdrawing(false)} />
    </div>
  );
}

function WithdrawDialog({ a, open, now, onClose }: { a: MyAssignment; open: boolean; now: number; onClose: () => void }) {
  const { t } = useLocale();
  const { current } = useInterpreter();
  const [code, setCode] = React.useState<WithdrawReasonCode | null>(null);
  const [note, setNote] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const noteMissing = code === "other" && note.trim().length === 0;
  const late = a.request.startsAt - now < RELIABILITY.lateCancelHours * HOUR;

  const close = () => {
    if (busy) return;
    setCode(null);
    setNote("");
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent className="max-w-[360px]">
        <DialogHeader>
          <DialogTitle>{t.withdraw.title}</DialogTitle>
          <DialogDescription>{t.withdraw.description}</DialogDescription>
        </DialogHeader>
        <p className={cn("rounded-lg px-3 py-2 text-[13px] font-semibold", late ? "bg-urgent-soft text-urgent" : "bg-caution-soft text-caution")}>
          {late ? t.withdraw.penaltyLate : t.withdraw.penaltyEarly}
        </p>
        <div role="radiogroup" aria-label={t.withdraw.title} className="space-y-2">
          {WITHDRAW_REASON_CODES.map((c) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={code === c}
              onClick={() => setCode(c)}
              className={cn(
                "flex min-h-11 w-full items-center rounded-lg border px-3 text-left text-sm transition-colors",
                code === c ? "border-primary bg-primary-soft font-semibold text-primary-hover" : "hover:bg-surface"
              )}
            >
              {t.withdraw.reasons[c]}
            </button>
          ))}
        </div>
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder={t.withdraw.notePlaceholder} maxLength={200} rows={2} />
        <DialogFooter className="grid grid-cols-2 gap-2 sm:grid-cols-2">
          <Button variant="outline" className="h-11" onClick={close} disabled={busy}>
            {t.withdraw.cancel}
          </Button>
          <Button
            variant="destructive"
            className="h-11"
            disabled={!code || noteMissing || busy || !current}
            onClick={async () => {
              if (!code || !current) return;
              setBusy(true);
              const res = await withdrawAssignment({ assignmentId: a.id, interpreterId: current.id, reasonCode: code, note });
              setBusy(false);
              if (res.ok) {
                toast.success(t.withdraw.done);
                setCode(null);
                setNote("");
                onClose();
              } else toast.error(t.errors[res.code ?? "unknown"]);
            }}
          >
            {busy && <Loader2Icon className="animate-spin" />}
            {t.withdraw.send}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

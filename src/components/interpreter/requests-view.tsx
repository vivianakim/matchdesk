"use client";

import * as React from "react";
import { toast } from "sonner";
import { Loader2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useLocale } from "@/i18n/locale-provider";
import { fill } from "@/i18n/dictionaries/ko";
import { respondToAssignment } from "@/app/actions/interpreter";
import { DECLINE_REASON_CODES, type DeclineReasonCode } from "@/lib/interpreter/constants";
import type { MyAssignment } from "@/lib/interpreter/use-interpreter-data";
import { useInterpreter } from "./interpreter-context";
import { AssignmentCard } from "./assignment-card";
import { RecruitList } from "./recruit-list";

/** 배정 요청 탭: 수락 대기 중인 배정에 수락·거절 */
export function RequestsView() {
  const { t } = useLocale();
  const { current, assignments, loading } = useInterpreter();
  const [busy, setBusy] = React.useState<{ id: string; action: "accept" | "decline" } | null>(null);
  const [declining, setDeclining] = React.useState<MyAssignment | null>(null);

  const pending = assignments?.filter((a) => a.status === "proposed") ?? [];

  const respond = async (a: MyAssignment, accept: boolean, reasonCode?: DeclineReasonCode, reasonNote?: string) => {
    if (!current) return false;
    setBusy({ id: a.id, action: accept ? "accept" : "decline" });
    const res = await respondToAssignment({ assignmentId: a.id, interpreterId: current.id, accept, reasonCode, reasonNote });
    setBusy(null);
    if (!res.ok) {
      toast.error(t.errors[res.code ?? "unknown"]);
      return false;
    }
    toast.success(accept ? t.requests.accepted : t.requests.declined);
    return true;
  };

  return (
    <>
      <h1 className="text-xl font-semibold">{t.requests.title}</h1>

      <div className="mt-4 space-y-6">
        {current && <RecruitList interpreterId={current.id} />}

        {/* 운영자가 한 명에게 바로 보낸 배정 (예외 처리용) */}
        {!loading && pending.length > 0 && (
          <section className="space-y-3">
            <div>
              <h2 className="text-base font-semibold">{t.requests.direct}</h2>
              <p className="mt-0.5 text-[13px] text-muted-foreground">{fill(t.requests.subtitle, { n: pending.length })}</p>
            </div>
            {pending.map((a) => (
              <AssignmentCard key={a.id} a={a}>
                <div className="grid grid-cols-2 gap-2">
                  <Button variant="outline" className="h-11" disabled={busy !== null} onClick={() => setDeclining(a)}>
                    {t.requests.decline}
                  </Button>
                  <Button className="h-11" disabled={busy !== null} onClick={() => respond(a, true)}>
                    {busy?.id === a.id && busy.action === "accept" && <Loader2Icon className="animate-spin" />}
                    {t.requests.accept}
                  </Button>
                </div>
              </AssignmentCard>
            ))}
          </section>
        )}
        {loading && <Skeleton className="h-56 rounded-xl" />}
        {!loading && (assignments?.some((a) => a.status === "accepted") ?? false) && (
          <p className="text-center text-xs text-muted-foreground">{t.requests.acceptedHint}</p>
        )}
      </div>

      <DeclineDialog
        assignment={declining}
        submitting={busy?.action === "decline"}
        onClose={() => setDeclining(null)}
        onSubmit={async (code, note) => {
          if (declining && (await respond(declining, false, code, note))) setDeclining(null);
        }}
      />
    </>
  );
}

function DeclineDialog({
  assignment,
  submitting,
  onClose,
  onSubmit,
}: {
  assignment: MyAssignment | null;
  submitting: boolean;
  onClose: () => void;
  onSubmit: (code: DeclineReasonCode, note: string) => void;
}) {
  const { t } = useLocale();
  const [code, setCode] = React.useState<DeclineReasonCode | null>(null);
  const [note, setNote] = React.useState("");
  const noteMissing = code === "other" && note.trim().length === 0;

  return (
    <Dialog
      open={!!assignment}
      onOpenChange={(open) => {
        if (open || submitting) return;
        setCode(null);
        setNote("");
        onClose();
      }}
    >
      <DialogContent className="max-w-[360px]">
        <DialogHeader>
          <DialogTitle>{t.decline.title}</DialogTitle>
          <DialogDescription>{t.decline.description}</DialogDescription>
        </DialogHeader>
        <div role="radiogroup" aria-label={t.decline.title} className="space-y-2">
          {DECLINE_REASON_CODES.map((c) => (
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
              {t.decline.reasons[c]}
            </button>
          ))}
        </div>
        <Textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={t.decline.notePlaceholder}
          maxLength={200}
          rows={2}
        />
        <DialogFooter className="grid grid-cols-2 gap-2 sm:grid-cols-2">
          <Button variant="outline" className="h-11" onClick={onClose} disabled={submitting}>
            {t.decline.cancel}
          </Button>
          <Button className="h-11" disabled={!code || noteMissing || submitting} onClick={() => code && onSubmit(code, note)}>
            {submitting && <Loader2Icon className="animate-spin" />}
            {t.decline.send}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

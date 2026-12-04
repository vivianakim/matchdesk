"use client";

import * as React from "react";
import { ChevronDownIcon, Loader2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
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
import { effectiveSectionsForType } from "@/lib/docs/edits";
import { useDocEdits } from "@/lib/docs/use-doc-edits";
import { ISSUE_TYPES, type IssueTypeCode } from "@/lib/interpreter/constants";
import { GuideSectionBody } from "./guide-view";

/** 문의·이슈 보고 창: 유형을 고르면 연결된 가이드북 항목을 먼저 보여줘요 */
export function IssueDialog({
  open,
  linkedTo,
  onClose,
  onSolved,
  onSubmit,
}: {
  open: boolean;
  /** 이 문의가 연결되는 통역 (없으면 일반 문의) */
  linkedTo: string;
  onClose: () => void;
  onSolved: (type: IssueTypeCode, section: string) => Promise<void>;
  onSubmit: (type: IssueTypeCode, urgency: "normal" | "urgent", memo: string) => Promise<void>;
}) {
  const { locale, t } = useLocale();
  const edits = useDocEdits();
  const [type, setType] = React.useState<IssueTypeCode | null>(null);
  const [urgency, setUrgency] = React.useState<"normal" | "urgent">("normal");
  const [memo, setMemo] = React.useState("");
  const [sending, setSending] = React.useState(false);
  // 연결된 가이드북 항목을 보고도 보고하겠다고 고른 상태
  const [stillReport, setStillReport] = React.useState(false);
  const [openSection, setOpenSection] = React.useState<string | null>(null);

  const linkedFor = (c: IssueTypeCode) => effectiveSectionsForType(c, locale, edits).slice(0, 2);
  const linked = type ? linkedFor(type) : [];
  const checkingGuide = linked.length > 0 && !stillReport;

  const reset = () => {
    setType(null);
    setUrgency("normal");
    setMemo("");
    setStillReport(false);
    setOpenSection(null);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (o || sending) return;
        reset();
        onClose();
      }}
    >
      <DialogContent className="max-h-[85svh] max-w-[360px] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t.issue.title}</DialogTitle>
          <DialogDescription>{t.issue.description}</DialogDescription>
        </DialogHeader>

        <p className="rounded-lg bg-surface px-3 py-2 text-xs text-muted-foreground">{linkedTo}</p>

        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-muted-foreground">{t.issue.type}</p>
          <div role="radiogroup" aria-label={t.issue.type} className="grid grid-cols-2 gap-2">
            {ISSUE_TYPES.map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={type === c}
                onClick={() => {
                  setType(c);
                  setStillReport(false);
                  setOpenSection(linkedFor(c)[0]?.id ?? null);
                }}
                className={cn(
                  "min-h-11 rounded-lg border px-2 text-left text-[13px] leading-tight transition-colors",
                  type === c ? "border-primary bg-primary-soft font-semibold text-primary-hover" : "hover:bg-surface"
                )}
              >
                {t.issue.types[c]}
              </button>
            ))}
          </div>
        </div>

        {checkingGuide ? (
          <>
            <div className="space-y-2 rounded-lg bg-surface p-3">
              <p className="text-xs font-semibold text-primary-hover">{t.issue.checkFirst}</p>
              {linked.map((s) => {
                const expanded = openSection === s.id;
                return (
                  <div key={s.id} className="rounded-lg border bg-background">
                    <button
                      type="button"
                      aria-expanded={expanded}
                      onClick={() => setOpenSection(expanded ? null : s.id)}
                      className="flex min-h-11 w-full items-center justify-between gap-2 px-3 py-2 text-left text-[13px] font-semibold"
                    >
                      {s.title}
                      <ChevronDownIcon className={cn("size-4 shrink-0 text-muted-foreground transition-transform", expanded && "rotate-180")} />
                    </button>
                    {expanded && (
                      <div className="space-y-2 px-3 pb-3 text-[13px]">
                        <GuideSectionBody section={s} />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <DialogFooter className="grid grid-cols-2 gap-2 sm:grid-cols-2">
              <Button
                className="h-11"
                disabled={sending}
                onClick={async () => {
                  if (!type) return;
                  setSending(true);
                  await onSolved(type, openSection ?? linked[0].id);
                  setSending(false);
                  reset();
                }}
              >
                {sending && <Loader2Icon className="animate-spin" />}
                {t.issue.solved}
              </Button>
              <Button variant="outline" className="h-11" disabled={sending} onClick={() => setStillReport(true)}>
                {t.issue.stillReport}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-muted-foreground">{t.issue.urgency}</p>
              <div role="radiogroup" aria-label={t.issue.urgency} className="grid grid-cols-2 gap-2">
                {(["normal", "urgent"] as const).map((u) => (
                  <button
                    key={u}
                    type="button"
                    role="radio"
                    aria-checked={urgency === u}
                    onClick={() => setUrgency(u)}
                    className={cn(
                      "min-h-11 rounded-lg border text-sm transition-colors",
                      urgency === u
                        ? u === "urgent"
                          ? "border-urgent bg-urgent-soft font-semibold text-urgent"
                          : "border-primary bg-primary-soft font-semibold text-primary-hover"
                        : "hover:bg-surface"
                    )}
                  >
                    {u === "urgent" ? t.issue.urgent : t.issue.normal}
                  </button>
                ))}
              </div>
            </div>

            <Textarea value={memo} onChange={(e) => setMemo(e.target.value)} placeholder={t.issue.memoPlaceholder} maxLength={300} rows={3} />

            <DialogFooter className="grid grid-cols-2 gap-2 sm:grid-cols-2">
              <Button variant="outline" className="h-11" disabled={sending} onClick={() => { reset(); onClose(); }}>
                {t.issue.cancel}
              </Button>
              <Button
                className="h-11"
                disabled={!type || sending}
                onClick={async () => {
                  if (!type) return;
                  setSending(true);
                  await onSubmit(type, urgency, memo);
                  setSending(false);
                  reset();
                }}
              >
                {sending && <Loader2Icon className="animate-spin" />}
                {t.issue.send}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

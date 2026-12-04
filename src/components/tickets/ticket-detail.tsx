"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { BookOpenTextIcon, Loader2Icon, ScrollTextIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { formatDemoTime, formatShortTime } from "@/lib/demo-clock";
import { LANGUAGE_NAMES } from "@/lib/db/taxonomy";
import { selectRequest } from "@/lib/board/selection";
import { resolveTicket, startTicket } from "@/app/actions/tickets";
import type { InboxTicket } from "@/lib/tickets/use-tickets";
import { signalSummary, type ImprovementStat } from "@/lib/tickets/logic";
import { PLAYBOOKS, TICKET_TYPE_LABELS, manualSectionFor } from "@/lib/tickets/playbook";
import { ContactLinks } from "@/components/contact-links";
import { ReplyCard } from "./reply-card";
import { SOURCE_LABELS, STATUS_LABELS } from "./tickets-inbox";

/** 이슈 상세 + 답변 초안 + 규정 찾아가기 + 처리·코멘트 (PRD 8번) */
export function TicketDetail({ t, candidate }: { t: InboxTicket; candidate: ImprovementStat | null }) {
  const router = useRouter();
  const playbook = PLAYBOOKS[t.type];
  const [busy, setBusy] = React.useState(false);

  return (
    <div className="space-y-4">
      {/* 이슈 내용 */}
      <div className="rounded-xl border p-5">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-md bg-muted px-1.5 py-0.5">{SOURCE_LABELS[t.source]}</span>
          <span className="rounded-md bg-muted px-1.5 py-0.5">{STATUS_LABELS[t.status]}</span>
          {t.urgency === "urgent" && <span className="rounded-md bg-urgent-soft px-1.5 py-0.5 font-semibold text-urgent">긴급</span>}
          <span className="ml-auto text-muted-foreground">접수 {formatDemoTime(t.reportedAt)}</span>
        </div>
        <h2 className="mt-2 text-base font-semibold">{TICKET_TYPE_LABELS[t.type]}</h2>
        <p className="mt-0.5 text-[13px] text-muted-foreground">
          {[t.hospitalName ?? "일반 문의", t.interpreterName].filter(Boolean).join(" · ")}
        </p>
        {t.memo && <p className="mt-3 rounded-lg bg-surface px-3 py-2 text-[13px]">{t.memo}</p>}
        <ContactLinks
          className="mt-3"
          contacts={[
            ...(t.hospitalName ? [{ label: "병원", name: t.hospitalName, phone: t.hospitalPhone }] : []),
            // 병원 문의는 문의를 보낸 통역사가 없어 요청에 배정된 통역사를 보여줘요
            ...(t.interpreterName
              ? [{ label: "통역사", name: t.interpreterName, phone: t.interpreterPhone }]
              : t.interpreterOnRequest
                ? [{ label: "통역사", name: t.interpreterOnRequest, phone: t.interpreterOnRequestPhone }]
                : []),
          ]}
        />
        {t.request && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-[13px]">
            <span>
              관련 요청: {formatShortTime(t.request.startsAt)} · {t.request.procedureName} · {LANGUAGE_NAMES[t.request.language].ko}
            </span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                selectRequest(t.request!.id);
                router.push("/");
              }}
            >
              요청 보기
            </Button>
          </div>
        )}
      </div>

      <ReplyCard t={t} />

      {/* 기본 규정 찾아가기 */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-5">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-muted-foreground">관련 규정</p>
          <p className="mt-0.5 text-[13px] font-semibold">{playbook.title}</p>
          {candidate && (
            <p className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-primary-hover">
              <ScrollTextIcon className="size-3.5" />
              개선 후보 · {signalSummary(candidate)}
            </p>
          )}
        </div>
        <Button variant="outline" asChild>
          <Link href={`/manual?section=${manualSectionFor(t.type)}&from=${t.id}`}>
            <BookOpenTextIcon />
            비슷한 기본 규정 찾아가기
          </Link>
        </Button>
      </div>

      {/* 처리 */}
      {t.status === "resolved" ? (
        <div className="rounded-xl border p-5 text-[13px]">
          <p className="font-semibold">
            {t.handling === "exception" ? "예외 적용으로 처리했어요" : "규정대로 처리했어요"}
            {t.resolvedAt && <span className="ml-2 font-normal text-muted-foreground">{formatShortTime(t.resolvedAt)}</span>}
          </p>
          {t.resolutionNote && (
            <div className="mt-3">
              <p className="mb-1 text-xs font-semibold text-muted-foreground">{t.handling === "exception" ? "예외 사유" : "처리 코멘트"}</p>
              <p className="rounded-lg bg-surface px-3 py-2">{t.resolutionNote}</p>
            </div>
          )}
        </div>
      ) : (
        <HandlingForm
          t={t}
          allowException={playbook.exceptionExamples !== null}
          busy={busy}
          onStart={async () => {
            setBusy(true);
            const res = await startTicket(t.id);
            setBusy(false);
            if (res.ok) toast.success("처리 중으로 바꿨어요");
            else toast.error(res.error);
          }}
          onResolve={async (handling, note) => {
            setBusy(true);
            const res = await resolveTicket({ ticketId: t.id, handling, note });
            setBusy(false);
            if (res.ok) toast.success("처리 완료로 바꿨어요");
            else toast.error(res.error);
          }}
        />
      )}
    </div>
  );
}

function HandlingForm({
  t,
  allowException,
  busy,
  onStart,
  onResolve,
}: {
  t: InboxTicket;
  allowException: boolean;
  busy: boolean;
  onStart: () => void;
  onResolve: (handling: "as_rule" | "exception", note: string) => void;
}) {
  const [handling, setHandling] = React.useState<"as_rule" | "exception" | null>(null);
  const [note, setNote] = React.useState("");
  const [noteError, setNoteError] = React.useState(false);
  const noteRef = React.useRef<HTMLTextAreaElement>(null);
  const noteMissing = handling === "exception" && note.trim().length === 0;
  const showNoteError = noteError && noteMissing;

  const options = [
    { key: "as_rule" as const, label: "규정대로", hint: "기본 규정에 따라 처리해요" },
    ...(allowException ? [{ key: "exception" as const, label: "예외 적용", hint: "예외 사유를 꼭 적어 주세요" }] : []),
  ];

  return (
    <div className="space-y-3 rounded-xl border p-5">
      <h3 className="font-semibold">어떻게 처리할까요?</h3>
      <div role="radiogroup" aria-label="처리 방식" className={cn("grid gap-2", allowException && "grid-cols-2")}>
        {options.map((o) => (
          <button
            key={o.key}
            type="button"
            role="radio"
            aria-checked={handling === o.key}
            onClick={() => {
              setHandling(o.key);
              setNoteError(false);
            }}
            className={cn(
              "rounded-lg border px-3 py-2 text-left transition-colors",
              handling === o.key ? "border-primary bg-primary-soft" : "hover:bg-surface"
            )}
          >
            <p className={cn("text-sm", handling === o.key && "font-semibold text-primary-hover")}>{o.label}</p>
            <p className="text-xs text-muted-foreground">{o.hint}</p>
          </button>
        ))}
      </div>

      <div className="space-y-1.5">
        <label htmlFor="resolution-note" className="text-xs font-semibold text-muted-foreground">
          {handling === "exception" ? "예외 사유 (필수)" : "처리 코멘트 (선택)"}
        </label>
        <Textarea
          ref={noteRef}
          id="resolution-note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={handling === "exception" ? "왜 예외로 처리했고 어떻게 해결했는지 적어 주세요" : "어떻게 해결했는지 적어 주세요"}
          maxLength={300}
          rows={3}
          aria-invalid={showNoteError}
          aria-describedby={showNoteError ? "resolution-note-error" : undefined}
        />
        {showNoteError && (
          <p id="resolution-note-error" role="alert" className="text-xs font-semibold text-urgent">
            예외 사유를 적어 주세요
          </p>
        )}
      </div>

      <div className="flex justify-end gap-2">
        {t.status === "open" && (
          <Button variant="outline" disabled={busy} onClick={onStart}>
            처리 시작
          </Button>
        )}
        <Button
          disabled={busy || !handling}
          onClick={() => {
            if (!handling) return;
            if (noteMissing) {
              setNoteError(true);
              noteRef.current?.focus();
              return;
            }
            onResolve(handling, note);
          }}
        >
          {busy && <Loader2Icon className="animate-spin" />}
          처리 완료
        </Button>
      </div>
    </div>
  );
}

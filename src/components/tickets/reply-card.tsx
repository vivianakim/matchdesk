"use client";

import * as React from "react";
import { toast } from "sonner";
import { Loader2Icon, RefreshCwIcon, SendIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { formatShortTime } from "@/lib/demo-clock";
import { sendTicketReply } from "@/app/actions/tickets";
import type { ReplyMethod } from "@/lib/db/types";
import { useDocEdits } from "@/lib/docs/use-doc-edits";
import { draftTitle, draftsForTicket, type Draft } from "@/lib/tickets/drafts";
import { HOSPITAL_CHANNEL_LABEL, INTERPRETER_CHANNEL_LABEL } from "@/lib/tickets/templates";
import type { InboxTicket } from "@/lib/tickets/use-tickets";

const METHOD_LABELS: Record<ReplyMethod, string> = {
  as_is: "그대로 보냈어요",
  edited: "고쳐서 보냈어요",
  direct: "직접 답변했어요",
  no_draft: "초안 없이 직접 답변했어요",
};

/** 답변 초안: 이슈 유형에 연결된 답변 템플릿 */
export function ReplyCard({ t }: { t: InboxTicket }) {
  const edits = useDocEdits();
  const drafts = React.useMemo(() => draftsForTicket(t, edits), [t, edits]);
  const destination = t.source === "hospital" ? HOSPITAL_CHANNEL_LABEL : INTERPRETER_CHANNEL_LABEL;

  if (t.reply) {
    const title = draftTitle(t.reply.draftId, edits);
    return (
      <div className="rounded-xl border p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">보낸 답변</h3>
          <span className="text-xs text-muted-foreground">
            {destination} · {formatShortTime(t.reply.at)}
          </span>
        </div>
        <p className="mt-0.5 text-xs font-semibold text-primary-hover">
          {METHOD_LABELS[t.reply.method]}
          {title && <span className="font-normal text-muted-foreground"> · {title}</span>}
        </p>
        <p className="mt-3 rounded-lg bg-surface px-3 py-2 text-[13px] whitespace-pre-line">{t.reply.text}</p>
      </div>
    );
  }
  if (t.status === "resolved") return null;

  return <DraftForm key={drafts.map((d) => d.id).join()} t={t} drafts={drafts} destination={destination} />;
}

function DraftForm({ t, drafts, destination }: { t: InboxTicket; drafts: Draft[]; destination: string }) {
  const [index, setIndex] = React.useState(0);
  const [mode, setMode] = React.useState<"view" | "edit" | "direct">("view");
  const [text, setText] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const draft = drafts[index] ?? null;

  const send = async (method: ReplyMethod, body: string, used: Draft | null) => {
    setBusy(true);
    const res = await sendTicketReply({
      ticketId: t.id,
      draftId: used?.id ?? null,
      method,
      text: body,
    });
    setBusy(false);
    if (res.ok) toast.success("답변을 보냈어요");
    else toast.error(res.error);
  };

  const writing = mode !== "view" || !draft;

  return (
    <div className="space-y-3 rounded-xl border p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">답변 초안</h3>
        <span className="text-xs text-muted-foreground">보낼 곳: {destination}</span>
      </div>

      {draft ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[13px] font-semibold text-primary-hover">
            답변 템플릿 · {draft.title}
          </p>
          {drafts.length > 1 && mode === "view" && (
            <Button variant="ghost" size="sm" onClick={() => setIndex((index + 1) % drafts.length)}>
              <RefreshCwIcon />
              다른 답변 보기 ({index + 1}/{drafts.length})
            </Button>
          )}
        </div>
      ) : (
        <p className="rounded-lg bg-surface px-3 py-2 text-[13px] font-semibold">맞는 답변이 없어요</p>
      )}

      {draft && mode === "view" && <p className="rounded-lg bg-surface px-3 py-2 text-[13px] whitespace-pre-line">{draft.text}</p>}

      {writing && (
        <Textarea
          aria-label="답변"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="답변을 적어 주세요"
          maxLength={1500}
          rows={mode === "edit" ? 8 : 4}
        />
      )}

      <div className="flex flex-wrap justify-end gap-2">
        {!draft && (
          <Button disabled={busy || !text.trim()} onClick={() => send("no_draft", text, null)}>
            {busy ? <Loader2Icon className="animate-spin" /> : <SendIcon />}
            직접 답변 보내기
          </Button>
        )}
        {draft && mode === "view" && (
          <>
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => {
                setText("");
                setMode("direct");
              }}
            >
              직접 답변
            </Button>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => {
                setText(draft.text);
                setMode("edit");
              }}
            >
              고쳐서 보내기
            </Button>
            <Button disabled={busy} onClick={() => send("as_is", draft.text, draft)}>
              {busy ? <Loader2Icon className="animate-spin" /> : <SendIcon />}
              그대로 보내기
            </Button>
          </>
        )}
        {draft && mode !== "view" && (
          <>
            <Button variant="ghost" disabled={busy} onClick={() => setMode("view")}>
              초안으로 돌아가기
            </Button>
            <Button
              disabled={busy || !text.trim()}
              onClick={() => {
                if (mode === "direct") send("direct", text, null);
                else if (text.trim() === draft.text.trim()) send("as_is", draft.text, draft);
                else send("edited", text, draft);
              }}
            >
              {busy ? <Loader2Icon className="animate-spin" /> : <SendIcon />}
              보내기
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

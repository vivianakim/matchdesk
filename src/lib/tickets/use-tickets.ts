"use client";

import * as React from "react";
import { getBrowserSupabase } from "@/lib/supabase/browser";
import type { AssignmentStatus, Language, Ticket, TicketReply } from "@/lib/db/types";
import type { SignalTicket, TicketFilterRow } from "./logic";

export type InboxTicket = TicketFilterRow &
  SignalTicket & {
    memo: string | null;
    hospitalName: string | null;
    hospitalPhone: string | null;
    interpreterName: string | null;
    interpreterPhone: string | null;
    /** 요청에 배정된 통역사 (병원 답변 템플릿에 채워요) */
    interpreterOnRequest: string | null;
    interpreterOnRequestPhone: string | null;
    request: { id: string; startsAt: number; language: Language; procedureName: string } | null;
  };

type Row = Ticket & {
  exception_cleared: boolean;
  hospital: { name: string; phone: string | null } | null;
  interpreter: { name: string; phone: string | null } | null;
  reply: (Pick<TicketReply, "draft_id" | "method" | "sent_text" | "demo_at"> & { signal_cleared: boolean }) | null;
  request: {
    id: string;
    starts_at: string;
    language: Language;
    procedure: { name: string } | null;
    assignments: { status: AssignmentStatus; interpreter: { name: string; phone: string | null } | null }[];
  } | null;
};

const SELECT = `
  *,
  hospital:hospitals(name, phone),
  interpreter:interpreters(name, phone),
  reply:ticket_replies(draft_id, method, sent_text, demo_at, signal_cleared),
  request:requests(id, starts_at, language, procedure:procedure_types(name), assignments(status, interpreter:interpreters(name, phone)))
`;

function toInbox(r: Row): InboxTicket {
  const active = r.request?.assignments.find((a) => a.status === "accepted" || a.status === "proposed");
  return {
    id: r.id,
    source: r.source,
    type: r.type,
    urgency: r.urgency,
    status: r.status,
    handling: r.handling,
    resolutionNote: r.resolution_note,
    exceptionCleared: r.exception_cleared,
    reportedAt: Date.parse(r.reported_at),
    resolvedAt: r.resolved_at ? Date.parse(r.resolved_at) : null,
    memo: r.memo,
    reply: r.reply
      ? {
          draftId: r.reply.draft_id,
          method: r.reply.method,
          text: r.reply.sent_text,
          at: Date.parse(r.reply.demo_at),
          signalCleared: r.reply.signal_cleared,
        }
      : null,
    hospitalName: r.hospital?.name ?? null,
    hospitalPhone: r.hospital?.phone ?? null,
    interpreterName: r.interpreter?.name ?? null,
    interpreterPhone: r.interpreter?.phone ?? null,
    interpreterOnRequest: active?.interpreter?.name ?? null,
    interpreterOnRequestPhone: active?.interpreter?.phone ?? null,
    request: r.request
      ? {
          id: r.request.id,
          startsAt: Date.parse(r.request.starts_at),
          language: r.request.language,
          procedureName: r.request.procedure?.name ?? "",
        }
      : null,
  };
}

/** 문의·이슈 전체. 새 이슈·처리 변경·답변·데모 초기화를 실시간으로 반영 */
export function useTickets() {
  const [tickets, setTickets] = React.useState<InboxTicket[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    const supabase = getBrowserSupabase();
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const fetchAll = () =>
      supabase
        .from("tickets")
        .select(SELECT)
        .then(({ data, error }) => {
          if (cancelled) return;
          if (error) {
            setError("문의·이슈를 불러오지 못했어요");
            return;
          }
          setError(null);
          setTickets((data as unknown as Row[]).map(toInbox));
        });

    const refetchSoon = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(fetchAll, 250);
    };

    fetchAll();
    const channel = supabase
      .channel("tickets")
      .on("postgres_changes", { event: "*", schema: "public", table: "tickets" }, refetchSoon)
      .on("postgres_changes", { event: "*", schema: "public", table: "ticket_replies" }, refetchSoon)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "demo_state" }, refetchSoon)
      .subscribe();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  }, []);

  return { tickets, error };
}

"use client";

import * as React from "react";
import { getBrowserSupabase } from "@/lib/supabase/browser";
import type { IssueTypeCode } from "./constants";

export type InquiryStatus = "waiting" | "answered" | "resolved";

export type Inquiry = {
  id: string;
  type: IssueTypeCode;
  urgent: boolean;
  memo: string | null;
  reportedAt: number;
  status: InquiryStatus;
  reply: { text: string; at: number } | null;
};

/** 통역사에게 보여줄 상태: 답변이 있으면 답변 완료, 답변 없이 끝났으면 처리 완료, 나머지는 확인 중 */
export function inquiryStatus(ticketStatus: "open" | "in_progress" | "resolved", hasReply: boolean): InquiryStatus {
  if (hasReply) return "answered";
  return ticketStatus === "resolved" ? "resolved" : "waiting";
}

type Row = {
  id: string;
  type: IssueTypeCode;
  urgency: "normal" | "urgent";
  memo: string | null;
  status: "open" | "in_progress" | "resolved";
  reported_at: string;
  reply: { sent_text: string; demo_at: string } | null;
};

/** 이 통역사가 보낸 문의와 운영자 답변 (최신순). 운영자 내부 기록인 처리 코멘트는 가져오지 않아요 */
export function useInquiries(interpreterId: string | null) {
  const [inquiries, setInquiries] = React.useState<Inquiry[] | null>(null);

  React.useEffect(() => {
    if (!interpreterId) return;
    const supabase = getBrowserSupabase();
    let cancelled = false;
    const fetchRows = () =>
      supabase
        .from("tickets")
        .select("id, type, urgency, memo, status, reported_at, reply:ticket_replies(sent_text, demo_at)")
        .eq("interpreter_id", interpreterId)
        .eq("source", "interpreter")
        .order("reported_at", { ascending: false })
        .then(({ data }) => {
          if (cancelled || !data) return;
          setInquiries(
            (data as unknown as Row[]).map((r) => ({
              id: r.id,
              type: r.type,
              urgent: r.urgency === "urgent",
              memo: r.memo,
              reportedAt: Date.parse(r.reported_at),
              status: inquiryStatus(r.status, !!r.reply),
              reply: r.reply ? { text: r.reply.sent_text, at: Date.parse(r.reply.demo_at) } : null,
            }))
          );
        });
    fetchRows();
    const channel = supabase
      .channel(`inquiries-${interpreterId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "tickets" }, fetchRows)
      .on("postgres_changes", { event: "*", schema: "public", table: "ticket_replies" }, fetchRows)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "demo_state" }, fetchRows)
      .subscribe();
    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [interpreterId]);

  return inquiries;
}

"use client";

import * as React from "react";
import { getBrowserSupabase } from "@/lib/supabase/browser";
import type { TicketType } from "@/lib/db/types";
import type { AudienceKind, ChangeItem, ChangeSource, PolicyChange } from "./logic";

type Row = {
  id: string;
  source: ChangeSource;
  ticket_type: TicketType | null;
  reason: string;
  summary: string;
  effective_at: string;
  notify: boolean;
  audience_kind: AudienceKind | null;
  audience_value: string | null;
  items: ChangeItem[];
  registered_at: string;
  renotified_at: string | null;
  acks: { interpreter_id: string; acked_at: string | null; interpreter: { name: string } | null }[];
};

const SELECT = "*, acks:policy_acks(interpreter_id, acked_at, interpreter:interpreters(name))";

const toChange = (r: Row): PolicyChange => ({
  id: r.id,
  source: r.source,
  ticketType: r.ticket_type,
  reason: r.reason,
  summary: r.summary,
  effectiveAt: Date.parse(r.effective_at),
  notify: r.notify,
  audienceKind: r.audience_kind,
  audienceValue: r.audience_value,
  items: r.items,
  registeredAt: Date.parse(r.registered_at),
  renotifiedAt: r.renotified_at ? Date.parse(r.renotified_at) : null,
  acks: r.acks
    .map((a) => ({ interpreterId: a.interpreter_id, name: a.interpreter?.name ?? "", ackedAt: a.acked_at ? Date.parse(a.acked_at) : null }))
    .sort((a, b) => a.name.localeCompare(b.name, "ko")),
});

/**
 * 변경 기록 (최신순). interpreterId를 주면 그 통역사가 알림 대상인 변경만 가져와요.
 */
export function usePolicyChanges(interpreterId?: string | null) {
  const [changes, setChanges] = React.useState<PolicyChange[] | null>(null);
  const scoped = interpreterId !== undefined;

  React.useEffect(() => {
    if (scoped && !interpreterId) return;
    const supabase = getBrowserSupabase();
    let cancelled = false;
    const fetchAll = () => {
      let q = supabase.from("policy_changes").select(scoped ? "*, acks:policy_acks!inner(interpreter_id, acked_at, interpreter:interpreters(name))" : SELECT);
      if (scoped) q = q.eq("acks.interpreter_id", interpreterId!);
      return q.order("registered_at", { ascending: false }).order("created_at", { ascending: false }).then(({ data }) => {
        if (!cancelled && data) setChanges((data as unknown as Row[]).map(toChange));
      });
    };
    fetchAll();
    const channel = supabase
      .channel(`policy-changes-${interpreterId ?? "all"}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "policy_changes" }, fetchAll)
      .on("postgres_changes", { event: "*", schema: "public", table: "policy_acks" }, fetchAll)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "demo_state" }, fetchAll)
      .subscribe();
    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [interpreterId, scoped]);

  return changes;
}

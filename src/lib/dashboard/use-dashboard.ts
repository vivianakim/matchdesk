"use client";

import * as React from "react";
import { getBrowserSupabase } from "@/lib/supabase/browser";
import type { AssignmentStatus, RequestSource, RequestStatus } from "@/lib/db/types";
import type { MetricRequest } from "./metrics";

type Row = {
  id: string;
  status: RequestStatus;
  starts_at: string;
  received_at: string;
  source: RequestSource;
  hospital: { name: string } | null;
  procedure: { name: string } | null;
  recruit_closed_at: string | null;
  cancel_kind: "hospital_cancel" | "patient_no_show" | null;
  compensation_pct: number | null;
  assignments: {
    id: string;
    status: AssignmentStatus;
    reason_code: string | null;
    confirmed_at: string;
    responded_at: string | null;
    applied_at: string | null;
    interpreter_id: string;
  }[];
};

/** 신뢰도 계산에 쓰는 원본 (lib/interpreters/reliability.ts) */
export type ReliabilityInput = {
  assignments: { id: string; request_id: string; interpreter_id: string; status: AssignmentStatus; responded_at: string | null }[];
  checkins: { assignment_id: string; checked_in_at: string | null; checked_out_at: string | null }[];
  requests: { id: string; starts_at: string }[];
};

const toMetric = (r: Row): MetricRequest => ({
  id: r.id,
  status: r.status,
  startsAt: Date.parse(r.starts_at),
  receivedAt: Date.parse(r.received_at),
  source: r.source,
  label: [r.hospital?.name, r.procedure?.name].filter(Boolean).join(" · "),
  recruitClosedAt: r.recruit_closed_at ? Date.parse(r.recruit_closed_at) : null,
  cancelKind: r.cancel_kind,
  compensationPct: r.compensation_pct,
  assignments: r.assignments.map((a) => ({
    status: a.status,
    reasonCode: a.reason_code,
    confirmedAt: Date.parse(a.confirmed_at),
    interpreterId: a.interpreter_id,
    appliedAt: a.applied_at ? Date.parse(a.applied_at) : null,
  })),
});

/** 대시보드 원본 데이터. 배정·요청 변경과 데모 초기화를 실시간으로 반영 */
export function useDashboardData() {
  const [requests, setRequests] = React.useState<MetricRequest[] | null>(null);
  const [interpreters, setInterpreters] = React.useState<{ id: string; name: string }[] | null>(null);
  const [reliability, setReliability] = React.useState<ReliabilityInput | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    const supabase = getBrowserSupabase();
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const fetchAll = () =>
      Promise.all([
        supabase
          .from("requests")
          .select(
            "id, status, starts_at, received_at, source, recruit_closed_at, cancel_kind, compensation_pct, hospital:hospitals(name), procedure:procedure_types(name), assignments(id, status, reason_code, confirmed_at, responded_at, applied_at, interpreter_id)"
          ),
        supabase.from("interpreters").select("id, name"),
        supabase.from("checkins").select("assignment_id, checked_in_at, checked_out_at"),
      ]).then(([r, i, c]) => {
        if (cancelled) return;
        if (r.error || i.error || c.error) {
          setError("대시보드 데이터를 불러오지 못했어요");
          return;
        }
        setError(null);
        const rows = r.data as unknown as Row[];
        setRequests(rows.map(toMetric));
        setInterpreters(i.data);
        setReliability({
          requests: rows.map((x) => ({ id: x.id, starts_at: x.starts_at })),
          assignments: rows.flatMap((x) => x.assignments.map((a) => ({ id: a.id, request_id: x.id, interpreter_id: a.interpreter_id, status: a.status, responded_at: a.responded_at }))),
          checkins: c.data,
        });
      });

    const refetchSoon = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(fetchAll, 250);
    };

    fetchAll();
    const channel = supabase
      .channel("dashboard")
      .on("postgres_changes", { event: "*", schema: "public", table: "requests" }, refetchSoon)
      .on("postgres_changes", { event: "*", schema: "public", table: "assignments" }, refetchSoon)
      .on("postgres_changes", { event: "*", schema: "public", table: "checkins" }, refetchSoon)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "demo_state" }, refetchSoon)
      .subscribe();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  }, []);

  return { requests, interpreters, reliability, error };
}

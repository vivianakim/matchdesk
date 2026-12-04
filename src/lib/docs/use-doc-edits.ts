"use client";

import * as React from "react";
import { getBrowserSupabase } from "@/lib/supabase/browser";
import type { GuideDeflection, ImprovementTarget, TicketType } from "@/lib/db/types";
import type { DocEdit } from "./edits";

type EditRow = { doc: DocEdit["doc"]; key: string; title: string | null; body: string; issue_types: TicketType[] };

const EMPTY: DocEdit[] = [];

/** 운영자가 고친 문서. 저장하면 바로, 데모 초기화하면 원본으로 돌아가요 */
export function useDocEdits(): DocEdit[] {
  const [edits, setEdits] = React.useState<DocEdit[]>(EMPTY);

  React.useEffect(() => {
    const supabase = getBrowserSupabase();
    let cancelled = false;
    const fetchAll = () =>
      supabase
        .from("doc_edits")
        .select("doc, key, title, body, issue_types")
        .then(({ data }) => {
          if (cancelled || !data) return;
          setEdits((data as EditRow[]).map((r) => ({ doc: r.doc, key: r.key, title: r.title, body: r.body, issueTypes: r.issue_types })));
        });
    fetchAll();
    const channel = supabase
      .channel(`doc-edits-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "doc_edits" }, fetchAll)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "demo_state" }, fetchAll)
      .subscribe();
    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, []);

  return edits;
}

export type ImprovementAction = { id: string; type: TicketType; target: ImprovementTarget; summary: string; at: number };

type ActionRow = { id: string; ticket_type: TicketType; target: ImprovementTarget; summary: string; demo_at: string };

/** 개선 처리 이력 + "이걸로 해결됐어요" 기록 */
export function useImprovementRecords() {
  const [actions, setActions] = React.useState<ImprovementAction[] | null>(null);
  const [deflections, setDeflections] = React.useState<Pick<GuideDeflection, "id" | "issue_type">[] | null>(null);

  React.useEffect(() => {
    const supabase = getBrowserSupabase();
    let cancelled = false;
    const fetchAll = () =>
      Promise.all([
        supabase.from("improvement_actions").select("id, ticket_type, target, summary, demo_at").order("demo_at", { ascending: false }),
        supabase.from("guide_deflections").select("id, issue_type"),
      ]).then(([a, d]) => {
        if (cancelled) return;
        if (a.data) setActions((a.data as ActionRow[]).map((r) => ({ id: r.id, type: r.ticket_type, target: r.target, summary: r.summary, at: Date.parse(r.demo_at) })));
        if (d.data) setDeflections(d.data);
      });
    fetchAll();
    const channel = supabase
      .channel(`improvement-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "improvement_actions" }, fetchAll)
      .on("postgres_changes", { event: "*", schema: "public", table: "guide_deflections" }, fetchAll)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "demo_state" }, fetchAll)
      .subscribe();
    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, []);

  return { actions, deflections };
}

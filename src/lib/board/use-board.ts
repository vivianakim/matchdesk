"use client";

import * as React from "react";
import { getBrowserSupabase } from "@/lib/supabase/browser";
import type {
  AssignmentStatus,
  Language,
  ProcedureSubcategoryId,
  RequestSource,
  RequestStatus,
  SpecialTag,
} from "@/lib/db/types";
import type { CancelKind } from "@/lib/requests/cancel";

/** 칸반 카드 한 장에 필요한 정보 */
export type BoardRequest = {
  id: string;
  status: RequestStatus;
  startsAt: number;
  durationMinutes: number;
  language: Language;
  patientNationality: string;
  isFirstVisit: boolean;
  specialTags: SpecialTag[];
  notes: string | null;
  source: RequestSource;
  receivedAt: number;
  hospital: { id: string; name: string; lat: number; lng: number; phone: string | null };
  procedure: { id: string; name: string; subcategoryId: ProcedureSubcategoryId; isSurgery: boolean };
  /** 살아 있는 배정 (제안됨·수락) */
  active: { id: string; status: AssignmentStatus; interpreterId: string; interpreterName: string; interpreterPhone: string | null; confirmedAt: number; reconfirmedAt: number | null } | null;
  /** 이 요청을 거절·펑크한 통역사 수 */
  declinedCount: number;
  checkin: { checkedInAt: number | null; checkedOutAt: number | null } | null;
  /** 모집 후 점수 확정: 모집 시각과 지원 시각들 (지금까지 들어온 지원 수는 데모 시각으로 셈) */
  recruit: { startedAt: number; closesAt: number; closedAt: number | null; appliedAt: number[] } | null;
  /** 예비 순서 (확정자가 빠지면 1순위가 넘겨받음) */
  standby: { interpreterId: string; name: string; rank: number }[];
  /** 병원 취소·환자 노쇼 기록 (취소된 요청만) */
  cancel: { kind: CancelKind; note: string | null; at: number; pct: number; interpreterName: string | null } | null;
};

type CheckinRow = { checked_in_at: string | null; checked_out_at: string | null };

type Row = {
  id: string;
  status: RequestStatus;
  starts_at: string;
  duration_minutes: number;
  language: Language;
  patient_nationality: string;
  is_first_visit: boolean;
  special_tags: SpecialTag[];
  notes: string | null;
  source: RequestSource;
  received_at: string;
  recruit_started_at: string | null;
  recruit_closes_at: string | null;
  recruit_closed_at: string | null;
  cancel_kind: CancelKind | null;
  cancel_note: string | null;
  cancelled_at: string | null;
  compensation_pct: number | null;
  compensated: { name: string } | null;
  hospital: { id: string; name: string; lat: number; lng: number; phone: string | null } | null;
  procedure: { id: string; name: string; subcategory_id: ProcedureSubcategoryId; is_surgery: boolean } | null;
  assignments: {
    id: string;
    status: AssignmentStatus;
    interpreter_id: string;
    confirmed_at: string;
    applied_at: string | null;
    standby_rank: number | null;
    reconfirmed_at: string | null;
    interpreter: { name: string; phone: string | null } | null;
    // assignment_id 가 unique 라서 1:1 관계 → 객체 또는 null 로 옴
    checkins: CheckinRow | CheckinRow[] | null;
  }[];
};

const SELECT = `
  id, status, starts_at, duration_minutes, language, patient_nationality, is_first_visit,
  special_tags, notes, source, received_at,
  cancel_kind, cancel_note, cancelled_at, compensation_pct,
  recruit_started_at, recruit_closes_at, recruit_closed_at,
  compensated:interpreters!requests_compensated_interpreter_id_fkey(name),
  hospital:hospitals(id, name, lat, lng, phone),
  procedure:procedure_types(id, name, subcategory_id, is_surgery),
  assignments(id, status, interpreter_id, confirmed_at, applied_at, standby_rank, reconfirmed_at, interpreter:interpreters(name, phone), checkins(checked_in_at, checked_out_at))
`;

const ms = (s: string | null) => (s ? Date.parse(s) : null);

function toBoardRequest(r: Row): BoardRequest {
  const active = r.assignments.find((a) => a.status === "proposed" || a.status === "accepted") ?? null;
  const rawCheckin = active?.checkins ?? null;
  const checkin = Array.isArray(rawCheckin) ? (rawCheckin[0] ?? null) : rawCheckin;
  return {
    id: r.id,
    status: r.status,
    startsAt: Date.parse(r.starts_at),
    durationMinutes: r.duration_minutes,
    language: r.language,
    patientNationality: r.patient_nationality,
    isFirstVisit: r.is_first_visit,
    specialTags: r.special_tags,
    notes: r.notes,
    source: r.source,
    receivedAt: Date.parse(r.received_at),
    hospital: r.hospital ?? { id: "", name: "알 수 없는 병원", lat: 0, lng: 0, phone: null },
    procedure: r.procedure
      ? { id: r.procedure.id, name: r.procedure.name, subcategoryId: r.procedure.subcategory_id, isSurgery: r.procedure.is_surgery }
      : { id: "", name: "알 수 없는 시술", subcategoryId: "petit", isSurgery: false },
    active: active
      ? {
          id: active.id,
          status: active.status,
          interpreterId: active.interpreter_id,
          interpreterName: active.interpreter?.name ?? "",
          interpreterPhone: active.interpreter?.phone ?? null,
          confirmedAt: Date.parse(active.confirmed_at),
          reconfirmedAt: active.reconfirmed_at ? Date.parse(active.reconfirmed_at) : null,
        }
      : null,
    declinedCount: r.assignments.filter((a) => a.status === "declined" || a.status === "no_show" || a.status === "withdrawn").length,
    checkin: checkin ? { checkedInAt: ms(checkin.checked_in_at), checkedOutAt: ms(checkin.checked_out_at) } : null,
    recruit:
      r.recruit_started_at && r.recruit_closes_at
        ? {
            startedAt: Date.parse(r.recruit_started_at),
            closesAt: Date.parse(r.recruit_closes_at),
            closedAt: ms(r.recruit_closed_at),
            appliedAt: r.assignments
              .filter((a) => a.status === "applied" && a.applied_at && Date.parse(a.applied_at) >= Date.parse(r.recruit_started_at!))
              .map((a) => Date.parse(a.applied_at!)),
          }
        : null,
    standby: r.assignments
      .filter((a) => a.status === "standby" && a.standby_rank)
      .map((a) => ({ interpreterId: a.interpreter_id, name: a.interpreter?.name ?? "", rank: a.standby_rank! }))
      .sort((a, b) => a.rank - b.rank),
    cancel:
      r.status === "cancelled" && r.cancel_kind && r.cancelled_at
        ? { kind: r.cancel_kind, note: r.cancel_note, at: Date.parse(r.cancelled_at), pct: r.compensation_pct ?? 0, interpreterName: r.compensated?.name ?? null }
        : null,
  };
}

/**
 * 칸반 데이터. 요청·배정·체크인이 바뀌면(다른 화면·다른 사람 포함) 다시 불러와요.
 */
export function useBoard() {
  const [requests, setRequests] = React.useState<BoardRequest[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    const supabase = getBrowserSupabase();
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const fetchAll = () =>
      supabase
        .from("requests")
        .select(SELECT)
        // 취소된 요청도 불러와 완료 칸에 "취소 · 보전 n%"로 보여 줌 (예전 방식으로 취소된 기록은 제외)
        .or("status.neq.cancelled,cancel_kind.not.is.null")
        .order("starts_at")
        .then(({ data, error }) => {
          if (cancelled) return;
          if (error) {
            setError("요청을 불러오지 못했어요");
            return;
          }
          setError(null);
          setRequests((data as unknown as Row[]).map(toBoardRequest));
        });

    // 변경이 한꺼번에 여러 건 오면(초기화 등) 한 번만 다시 불러옴
    const refetchSoon = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(fetchAll, 250);
    };

    fetchAll();
    const channel = supabase
      .channel("board")
      .on("postgres_changes", { event: "*", schema: "public", table: "requests" }, refetchSoon)
      .on("postgres_changes", { event: "*", schema: "public", table: "assignments" }, refetchSoon)
      .on("postgres_changes", { event: "*", schema: "public", table: "checkins" }, refetchSoon)
      // 데모 초기화는 TRUNCATE라 행 단위 알림이 오지 않음 → 시계가 바뀌면(초기화 포함) 다시 불러옴
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "demo_state" }, refetchSoon)
      .subscribe();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  }, []);

  return { requests, error };
}

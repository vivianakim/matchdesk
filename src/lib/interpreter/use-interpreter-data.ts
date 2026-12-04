"use client";

import * as React from "react";
import { getBrowserSupabase } from "@/lib/supabase/browser";
import type {
  AssignmentStatus,
  Language,
  LanguageSkill,
  ProcedureSubcategoryId,
  RequestStatus,
  SpecialTag,
} from "@/lib/db/types";

export type InterpreterOption = { id: string; name: string; languages: LanguageSkill[] };

/** 통역사 선택 목록 (이름순) */
export function useInterpreterOptions() {
  const [options, setOptions] = React.useState<InterpreterOption[] | null>(null);
  React.useEffect(() => {
    let cancelled = false;
    getBrowserSupabase()
      .from("interpreters")
      .select("id, name, languages")
      .order("name")
      .then(({ data }) => {
        if (!cancelled && data) setOptions(data as InterpreterOption[]);
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return options;
}

export type MyAssignment = {
  id: string;
  status: AssignmentStatus;
  confirmedAt: number;
  respondedAt: number | null;
  /** 전날 일정 확인 시각 */
  reconfirmedAt: number | null;
  request: {
    id: string;
    status: RequestStatus;
    startsAt: number;
    durationMinutes: number;
    language: Language;
    patientNationality: string;
    isFirstVisit: boolean;
    specialTags: SpecialTag[];
    notes: string | null;
    hospital: { name: string; district: string; neighborhood: string; guideUrl: string | null };
    procedure: { name: string; nameEn: string | null; subcategoryId: ProcedureSubcategoryId; isSurgery: boolean };
  };
  checkin: { id: string; checkedInAt: number | null; checkedOutAt: number | null } | null;
};

const SELECT = `
  id, status, confirmed_at, responded_at, reconfirmed_at,
  request:requests(
    id, status, starts_at, duration_minutes, language, patient_nationality, is_first_visit, special_tags, notes,
    hospital:hospitals(name, district, neighborhood, guide_url),
    procedure:procedure_types(name, name_en, subcategory_id, is_surgery)
  ),
  checkins(id, checked_in_at, checked_out_at)
`;

type CheckinRow = { id: string; checked_in_at: string | null; checked_out_at: string | null };
type Row = {
  id: string;
  status: AssignmentStatus;
  confirmed_at: string;
  responded_at: string | null;
  reconfirmed_at: string | null;
  request: {
    id: string;
    status: RequestStatus;
    starts_at: string;
    duration_minutes: number;
    language: Language;
    patient_nationality: string;
    is_first_visit: boolean;
    special_tags: SpecialTag[];
    notes: string | null;
    hospital: { name: string; district: string; neighborhood: string; guide_url: string | null };
    procedure: { name: string; name_en: string | null; subcategory_id: ProcedureSubcategoryId; is_surgery: boolean };
  };
  checkins: CheckinRow | CheckinRow[] | null;
};

const ms = (s: string | null) => (s ? Date.parse(s) : null);

function toMyAssignment(r: Row): MyAssignment {
  const c = Array.isArray(r.checkins) ? (r.checkins[0] ?? null) : r.checkins;
  const q = r.request;
  return {
    id: r.id,
    status: r.status,
    confirmedAt: Date.parse(r.confirmed_at),
    respondedAt: ms(r.responded_at),
    reconfirmedAt: ms(r.reconfirmed_at),
    request: {
      id: q.id,
      status: q.status,
      startsAt: Date.parse(q.starts_at),
      durationMinutes: q.duration_minutes,
      language: q.language,
      patientNationality: q.patient_nationality,
      isFirstVisit: q.is_first_visit,
      specialTags: q.special_tags,
      notes: q.notes,
      hospital: {
        name: q.hospital.name,
        district: q.hospital.district,
        neighborhood: q.hospital.neighborhood,
        guideUrl: q.hospital.guide_url,
      },
      procedure: {
        name: q.procedure.name,
        nameEn: q.procedure.name_en,
        subcategoryId: q.procedure.subcategory_id,
        isSurgery: q.procedure.is_surgery,
      },
    },
    checkin: c ? { id: c.id, checkedInAt: ms(c.checked_in_at), checkedOutAt: ms(c.checked_out_at) } : null,
  };
}

/**
 * 현재 통역사의 살아 있는 배정(수락 대기·수락). 시작 시각순.
 * 운영자 배정, 체크인 등 변경이 생기면 다시 불러와요.
 */
export function useMyAssignments(interpreterId: string | null) {
  const [state, setState] = React.useState<{ id: string | null; items: MyAssignment[] | null }>({ id: null, items: null });

  React.useEffect(() => {
    if (!interpreterId) return;
    const supabase = getBrowserSupabase();
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const fetchAll = () =>
      supabase
        .from("assignments")
        .select(SELECT)
        .eq("interpreter_id", interpreterId)
        .in("status", ["proposed", "accepted"])
        .then(({ data }) => {
          if (cancelled || !data) return;
          const items = (data as unknown as Row[])
            .map(toMyAssignment)
            .filter((a) => a.request.status !== "cancelled")
            .sort((a, b) => a.request.startsAt - b.request.startsAt);
          setState({ id: interpreterId, items });
        });

    const refetchSoon = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(fetchAll, 250);
    };

    fetchAll();
    const channel = supabase
      .channel(`interpreter-${interpreterId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "assignments", filter: `interpreter_id=eq.${interpreterId}` }, refetchSoon)
      .on("postgres_changes", { event: "*", schema: "public", table: "checkins" }, refetchSoon)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "requests" }, refetchSoon)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "demo_state" }, refetchSoon)
      .subscribe();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  }, [interpreterId]);

  // 다른 통역사로 바꾼 직후에는 이전 사람 데이터를 보여주지 않음
  const items = state.id === interpreterId ? state.items : null;
  return { items, loading: !!interpreterId && items === null };
}

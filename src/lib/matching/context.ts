/**
 * DB 행(스냅샷) → 매칭 입력. DB 조회와 분리해 두어 시드 데이터로도 테스트할 수 있어요.
 */
import type {
  Assignment,
  Checkin,
  Grade,
  ExperienceStat,
  Hospital,
  InterpretationRequest,
  Interpreter,
  InterpreterSpecialty,
  ProcedureSubcategoryId,
  ProcedureType,
  VisitStat,
} from "@/lib/db/types";
import { MINUTE } from "@/lib/time";
import { reliabilityMap } from "@/lib/interpreters/reliability";
import type { Booking, MatchingInput, MatchingWeights } from "./types";

export type MatchingSnapshot = {
  procedure_types: ProcedureType[];
  hospitals: Hospital[];
  interpreters: Interpreter[];
  interpreter_specialties: InterpreterSpecialty[];
  requests: InterpretationRequest[];
  assignments: Assignment[];
  visit_stats: VisitStat[];
  experience_stats: ExperienceStat[];
  /** 설정 화면에서 저장한 가중치 (없으면 기본값) */
  weights?: MatchingWeights;
  /** 설정의 등급별 숙련도 비율 (%) */
  gradeRatios?: Record<Grade, number>;
  /** 신뢰도 계산용 체크인 기록 (없으면 펑크·취소만 반영) */
  checkins?: Pick<Checkin, "assignment_id" | "checked_in_at" | "checked_out_at">[];
  /** 데모 시각 (신뢰도 90일 기간 기준, 없으면 전체 기록) */
  now?: number;
};

/** 스냅샷 하나로 여러 요청을 계산할 때 공통 부분을 한 번만 만들어요 */
export function createMatchingContext(snapshot: MatchingSnapshot) {
  const weights = snapshot.weights;
  const procedureById = new Map(snapshot.procedure_types.map((p) => [p.id, p]));
  const hospitalsById = new Map(snapshot.hospitals.map((h) => [h.id, h]));
  const requestById = new Map(snapshot.requests.map((r) => [r.id, r]));

  const bookings: Booking[] = snapshot.assignments
    .filter((a) => a.status === "proposed" || a.status === "accepted")
    .flatMap((a) => {
      const r = requestById.get(a.request_id);
      if (!r || r.status === "cancelled") return [];
      const start = Date.parse(r.starts_at);
      return [{ requestId: r.id, interpreterId: a.interpreter_id, hospitalId: r.hospital_id, start, end: start + r.duration_minutes * MINUTE }];
    });

  const visitCounts = new Map(snapshot.visit_stats.map((v) => [`${v.interpreter_id}:${v.hospital_id}`, v.visit_count]));
  const experienceCounts = new Map(
    snapshot.experience_stats.map((e) => [`${e.interpreter_id}:${e.subcategory_id}`, e.session_count])
  );
  const reliabilityFull = reliabilityMap(
    snapshot.interpreters.map((i) => i.id),
    snapshot.assignments,
    snapshot.checkins ?? [],
    snapshot.requests,
    snapshot.now
  );
  const reliability = new Map([...reliabilityFull].map(([id, r]) => [id, r.score]));

  const specialties = new Map<string, Set<ProcedureSubcategoryId>>();
  for (const s of snapshot.interpreter_specialties) {
    if (!specialties.has(s.interpreter_id)) specialties.set(s.interpreter_id, new Set());
    specialties.get(s.interpreter_id)!.add(s.subcategory_id);
  }

  /** 요청 하나의 매칭 입력. 이 요청을 거절·펑크한 통역사는 자동으로 제외 */
  function inputFor(requestId: string): MatchingInput {
    const request = requestById.get(requestId);
    if (!request) throw new Error(`요청을 찾을 수 없어요: ${requestId}`);
    const procedure = procedureById.get(request.procedure_type_id)!;
    const hospital = hospitalsById.get(request.hospital_id)!;
    const excludeInterpreterIds = new Set(
      snapshot.assignments
        .filter((a) => a.request_id === requestId && (a.status === "declined" || a.status === "no_show" || a.status === "withdrawn"))
        .map((a) => a.interpreter_id)
    );
    return {
      request,
      procedure,
      hospital,
      interpreters: snapshot.interpreters,
      hospitalsById,
      bookings,
      visitCounts,
      experienceCounts,
      specialties,
      weights,
      excludeInterpreterIds,
      reliability,
      gradeRatios: snapshot.gradeRatios,
    };
  }

  return { inputFor, procedureById, hospitalsById, requestById, reliability: reliabilityFull };
}

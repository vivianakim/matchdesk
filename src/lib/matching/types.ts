import type {
  Grade,
  Hospital,
  InterpretationRequest,
  Interpreter,
  ProcedureSubcategoryId,
  ProcedureType,
} from "@/lib/db/types";

/** 가중치 (합 100). 설정 화면에서 운영자가 조절 */
export type MatchingWeights = {
  hospitalExperience: number; // 병원 경험
  workload: number; // 업무량 균형
  proficiency: number; // 숙련도
  specialty: number; // 전문 분야
  reliability: number; // 신뢰도 (펑크·확정 후 취소·늦은 체크인)
  distance: number; // 거리
  rating: number; // 평점
};

export const DEFAULT_WEIGHTS: MatchingWeights = {
  hospitalExperience: 20,
  workload: 20,
  proficiency: 15,
  specialty: 15,
  reliability: 15,
  distance: 10,
  rating: 5,
};

/** 통역사의 기존 일정 (제안됨·수락된 배정) */
export type Booking = {
  requestId: string;
  interpreterId: string;
  hospitalId: string;
  start: number; // epoch ms
  end: number;
};

export type MatchingInput = {
  request: InterpretationRequest;
  procedure: ProcedureType;
  hospital: Hospital;
  interpreters: Interpreter[];
  hospitalsById: Map<string, Hospital>;
  /** 모든 통역사의 살아 있는 배정 (이 요청 것은 자동으로 무시) */
  bookings: Booking[];
  /** 통역사별 병원 방문 횟수: key = `${interpreterId}:${hospitalId}` (visit_stats) */
  visitCounts: Map<string, number>;
  /** 통역사별 세부 분야 경험 횟수: key = `${interpreterId}:${subcategoryId}` (experience_stats) */
  experienceCounts: Map<string, number>;
  /** 통역사별 전문 분야 */
  specialties: Map<string, Set<ProcedureSubcategoryId>>;
  weights?: MatchingWeights;
  /** 이 요청을 이미 거절·펑크한 통역사 등 제외할 사람 */
  excludeInterpreterIds?: Set<string>;
  /**
   * 모집 방식: 미리 받은 주간 근무 시간표로 거르지 않음 (지원 자체가 "그 시간에 가능"이라는 뜻).
   * 이때는 조건을 완화한 후보도 만들지 않아요.
   */
  ignoreAvailability?: boolean;
  /** 통역사별 신뢰도 점수 (0~100, 없으면 100) */
  reliability?: Map<string, number>;
  /** 등급별 숙련도 비율 (%, 없으면 S 100 · A 75 · B 50 · C 25) */
  gradeRatios?: Record<Grade, number>;
};

export type HardFilterReason = "language" | "availability" | "overlap" | "travel" | "grade" | "excluded";

export type RelaxedItem =
  | { kind: "travel"; neededMinutes: number; availableMinutes: number }
  | { kind: "grade"; grade: Grade }
  /** 근무 시간 밖: 근무일이지만 시간대가 다름(outside_hours) / 그 요일은 근무하지 않음(day_off) */
  | { kind: "availability"; detail: "outside_hours" | "day_off" };

export type ScoreBreakdown = {
  hospitalExperience: number;
  workload: number;
  proficiency: number;
  specialty: number;
  reliability: number;
  distance: number;
  rating: number;
  firstVisitBonus: number;
};

export type Candidate = {
  interpreter: Interpreter;
  grade: Grade;
  score: number; // 0~100, 소수 1자리
  breakdown: ScoreBreakdown;
  reasons: string[];
  relaxed: RelaxedItem[];
  /** 참고 정보 */
  facts: {
    hospitalVisits: number;
    subcategoryExperience: number;
    specialtyMatch: "subcategory" | "category" | "none";
    weekAssignments: number;
    distanceKm: number;
    distanceFrom: "home" | "previous";
    reliability: number;
  };
};

export type MatchingResult = {
  /** 점수순 TOP N (기본 5) */
  candidates: Candidate[];
  /** 조건을 완화한 후보인지 (정상 후보가 0명일 때만) */
  relaxed: boolean;
  /** 하드 필터에 걸려 빠진 인원 (사유별, 한 사람은 첫 번째 사유로만 집계) */
  excludedCounts: Partial<Record<HardFilterReason, number>>;
  /** 정상 조건을 통과한 전체 인원 */
  eligibleCount: number;
};

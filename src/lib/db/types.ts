/**
 * DB 테이블 타입 (supabase/migrations/*.sql 과 맞춰 유지).
 * 시간은 ISO 문자열(timestamptz)로 오가요.
 */

export const LANGUAGES = ["en", "ja", "zh", "th"] as const;
export type Language = (typeof LANGUAGES)[number];

export const GRADES = ["S", "A", "B", "C"] as const;
export type Grade = (typeof GRADES)[number];

/** 시술 대분류 (docs/PRD.md 4-2) */
export const PROCEDURE_CATEGORIES = ["plastic_surgery", "skin_aesthetic", "dental", "ophthalmology", "hair", "other"] as const;
export type ProcedureCategoryId = (typeof PROCEDURE_CATEGORIES)[number];

/** 시술 세부 분야 22개 — 매칭에는 이것만 씀 */
export const PROCEDURE_SUBCATEGORIES = [
  "eye", "nose", "facial_contour", "breast", "liposuction_graft", "surgical_lifting",
  "laser_pigment", "nonsurgical_lifting", "petit", "acne_scar", "skin_booster", "body_nonsurgical",
  "dental_aesthetic", "orthodontics", "implant_prosthetic",
  "vision_correction", "lens_implant",
  "hair_transplant", "hair_loss_treatment",
  "health_checkup", "weight_management", "korean_medicine",
] as const;
export type ProcedureSubcategoryId = (typeof PROCEDURE_SUBCATEGORIES)[number];

/** 병원 종류 — 화면 표시용, 매칭에 쓰지 않음 */
export const HOSPITAL_TYPES = [
  "plastic", "dermatology", "plastic_dermatology", "dental", "ophthalmology", "hair", "korean_medicine", "checkup",
] as const;
export type HospitalType = (typeof HOSPITAL_TYPES)[number];

export type RequestStatus = "unassigned" | "assigned" | "in_progress" | "completed" | "cancelled";
export type RequestSource = "app" | "manual";
export type SpecialTag = "companion" | "recovery_care" | "wheelchair" | "minor";
/**
 * applied: 모집에 지원 / standby: 예비 (standby_rank 1, 2) / not_selected: 다른 분이 확정
 * withdrawn: 통역사가 확정 후 취소 (신뢰도 감점)
 */
export type AssignmentStatus =
  | "proposed"
  | "accepted"
  | "declined"
  | "no_show"
  | "cancelled"
  | "applied"
  | "standby"
  | "not_selected"
  | "withdrawn";

export type IssueType = "late" | "hospital_delay" | "patient_complaint" | "procedure_change" | "terminology" | "other";
export type InquiryType = "schedule_change" | "interpreter_request";
export type TicketType = IssueType | InquiryType;
export type TicketHandling = "as_rule" | "exception";

export type LanguageSkill = { language: Language; grade: Grade };
/** weekday 0=일 ~ 6=토, 서울 시간 "HH:MM" */
export type AvailabilitySlot = { weekday: number; start: string; end: string };

export type ProcedureCategory = {
  id: ProcedureCategoryId;
  name: string;
  name_en: string;
  sort_order: number;
};

export type ProcedureSubcategory = {
  id: ProcedureSubcategoryId;
  category_id: ProcedureCategoryId;
  name: string;
  name_en: string;
  default_is_surgery: boolean;
  sort_order: number;
};

export type ProcedureType = {
  id: string;
  name: string;
  /** 통역사 화면 영어 이름 */
  name_en: string | null;
  subcategory_id: ProcedureSubcategoryId;
  default_minutes: number;
  /** 수술 여부. 수술이면 S/A 등급만 후보 */
  is_surgery: boolean;
};

export type Hospital = {
  id: string;
  name: string;
  district: string;
  neighborhood: string;
  lat: number;
  lng: number;
  hospital_type: HospitalType;
  guide_url: string | null;
  phone: string | null;
};

export type Interpreter = {
  id: string;
  name: string;
  languages: LanguageSkill[];
  availability: AvailabilitySlot[];
  home_area: string;
  home_lat: number;
  home_lng: number;
  rating: number | null;
  feedback_summary: string | null;
  phone: string | null;
};

export type InterpretationRequest = {
  id: string;
  hospital_id: string;
  procedure_type_id: string;
  starts_at: string;
  duration_minutes: number;
  language: Language;
  patient_nationality: string;
  is_first_visit: boolean;
  special_tags: SpecialTag[];
  notes: string | null;
  source: RequestSource;
  status: RequestStatus;
  received_at: string;
  /** 모집 후 점수 확정: 모집 시작·마감 예정·실제 마감 (데모 시계) */
  recruit_started_at?: string | null;
  recruit_closes_at?: string | null;
  recruit_closed_at?: string | null;
  /** 병원 취소·환자 노쇼 (0027) */
  cancel_kind?: "hospital_cancel" | "patient_no_show" | null;
  cancel_note?: string | null;
  cancelled_at?: string | null;
  compensation_pct?: number | null;
  compensated_interpreter_id?: string | null;
};

export type Assignment = {
  id: string;
  request_id: string;
  interpreter_id: string;
  score: number | null;
  reasons: string[];
  relaxed: string[];
  status: AssignmentStatus;
  reason_code: string | null;
  reason_note: string | null;
  confirmed_at: string;
  responded_at: string | null;
  /** 모집에 지원한 시각 */
  applied_at?: string | null;
  /** 예비 순서 (1, 2) */
  standby_rank?: number | null;
  /** 전날 일정 확인 시각 */
  reconfirmed_at?: string | null;
};

export type HospitalSubcategory = { hospital_id: string; subcategory_id: ProcedureSubcategoryId };
export type InterpreterSpecialty = { interpreter_id: string; subcategory_id: ProcedureSubcategoryId };
export type InterpreterExperienceSeed = {
  interpreter_id: string;
  subcategory_id: ProcedureSubcategoryId;
  session_count: number;
};
/** experience_stats 뷰: 세부 분야별 경험 = 시드 + 완료된 체크인 */
export type ExperienceStat = InterpreterExperienceSeed;

export type Visit = {
  id: string;
  interpreter_id: string;
  hospital_id: string;
  visit_count: number;
  last_visited_at: string | null;
};

/** visit_stats 뷰: 시드 + 완료된 체크인 */
export type VisitStat = {
  interpreter_id: string;
  hospital_id: string;
  visit_count: number;
  last_visited_at: string | null;
};

export type Checkin = {
  id: string;
  assignment_id: string;
  checked_in_at: string | null;
  checked_out_at: string | null;
  completed_by: "interpreter" | "operator" | null;
  actual_minutes: number | null;
};

export type Ticket = {
  id: string;
  /** system = 체크인 누락 등 시스템이 자동으로 만든 이슈 */
  source: "hospital" | "interpreter" | "system";
  type: TicketType;
  urgency: "normal" | "urgent";
  memo: string | null;
  request_id: string | null;
  hospital_id: string | null;
  interpreter_id: string | null;
  status: "open" | "in_progress" | "resolved";
  /** 처리 방식: 규정대로 / 예외 적용 */
  handling: TicketHandling | null;
  /** 어떻게 해결했는지 (예외 적용이면 필수) */
  resolution_note: string | null;
  reported_at: string;
  resolved_at: string | null;
};

/** 답변을 보낸 방식: 그대로 / 고쳐서 / 초안이 있는데 직접 / 초안이 없어 직접 */
export type ReplyMethod = "as_is" | "edited" | "direct" | "no_draft";

export type TicketReply = {
  id: string;
  ticket_id: string;
  draft_id: string | null;
  method: ReplyMethod;
  sent_text: string;
  demo_at: string;
};

/** "이걸로 해결됐어요" 기록 */
export type GuideDeflection = {
  id: string;
  interpreter_id: string;
  issue_type: string;
  guide_section: string;
  demo_at: string;
};

export type ImprovementTarget = "guide" | "manual" | "both" | "none";

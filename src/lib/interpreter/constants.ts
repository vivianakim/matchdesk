/** 통역사 거절 사유 코드 (respond_assignment DB 함수와 같은 목록) */
export const DECLINE_REASON_CODES = ["schedule_conflict", "personal", "distance", "short_notice", "other"] as const;
export type DeclineReasonCode = (typeof DECLINE_REASON_CODES)[number];

/** 확정 후 취소 사유 */
export const WITHDRAW_REASON_CODES = ["schedule_change", "illness", "emergency", "other"] as const;
export type WithdrawReasonCode = (typeof WITHDRAW_REASON_CODES)[number];

/** 현장 이슈 유형 6개 (PRD 7번) */
export const ISSUE_TYPES = ["late", "hospital_delay", "patient_complaint", "procedure_change", "terminology", "other"] as const;
export type IssueTypeCode = (typeof ISSUE_TYPES)[number];

/** 운영자 화면·알림용 한국어 이름 */
export const ISSUE_TYPE_LABELS: Record<IssueTypeCode, string> = {
  late: "지각·도착 지연",
  hospital_delay: "병원 대기 지연",
  patient_complaint: "환자 불만",
  procedure_change: "시술 변경·추가",
  terminology: "의료 용어·설명 어려움",
  other: "기타",
};

/** 통역사 화면 처리 실패 코드 → 사전 키 (한국어/영어로 보여줌) */
export type RespondErrorCode =
  | "not_found"
  | "already_answered"
  | "invalid_reason"
  | "note_required"
  | "not_accepted"
  | "too_early"
  | "too_late"
  | "already_checked_in"
  | "not_checked_in"
  | "already_checked_out"
  | "invalid_issue"
  | "unknown";

/** 체크인은 시작 1시간 전부터 (check_in DB 함수와 같은 값) */
export const CHECKIN_OPENS_BEFORE_MIN = 60;

/**
 * 상황 알림 문구. DB에는 kind + params 만 있고, 문구는 여기서 만들어요
 * (운영자 화면 = 한국어, 통역사 화면 = 한국어/영어).
 */
import { formatShortTime } from "@/lib/demo-clock-format";
import { ISSUE_TYPE_LABELS, type IssueTypeCode } from "@/lib/interpreter/constants";
import { LANGUAGE_NAMES } from "@/lib/db/taxonomy";
import type { Language } from "@/lib/db/types";

export type NotificationKind =
  | "assignment_proposed"
  | "assignment_accepted"
  | "assignment_declined"
  | "unassigned_72"
  | "unassigned_24"
  | "unassigned_6"
  | "new_request"
  | "checked_in"
  | "checked_out"
  | "checkin_missing"
  | "urgent_issue"
  | "request_cancelled"
  | "recruit_open"
  | "recruit_result"
  | "recruit_empty"
  | "confirmed_cancel"
  | "reconfirm_request"
  | "reconfirm_missing"
  | "reply_sent"
  | "policy_notice";

export type Severity = "info" | "warning" | "error";

export type NotificationRow = {
  id: string;
  kind: NotificationKind;
  severity: Severity;
  audience: "operator" | "interpreter";
  request_id: string | null;
  assignment_id: string | null;
  interpreter_id: string | null;
  params: {
    hospital?: string;
    procedure?: string;
    procedure_en?: string;
    interpreter?: string | null;
    starts_at?: string;
    hours?: number;
    language?: Language;
    late_minutes?: number;
    actual_minutes?: number;
    issue_type?: IssueTypeCode;
    ticket_id?: string | null;
    change_id?: string;
    summary?: string;
    cancel_kind?: "hospital_cancel" | "patient_no_show";
    compensation_pct?: number;
    /** 모집 마감 시각 */
    closes_at?: string;
    /** 모집 결과: 확정 / 예비 / 미선정 / 예비에서 이어받음 */
    result?: "confirmed" | "standby" | "not_selected" | "promoted";
    rank?: number | null;
    /** 확정 후 취소 사유, 시작까지 남은 시간, 이어받은 예비 통역사 */
    reason_code?: "schedule_change" | "illness" | "emergency" | "other";
    promoted?: string | null;
    /** 전날 확인 없음: 예비 1순위 이름 */
    standby?: string | null;
  };
  demo_at: string;
  read_at: string | null;
  /** 알림함에서 지운 시각 (지운 알림은 목록에서 숨김) */
  dismissed_at?: string | null;
  created_at: string;
};

/** 바로가기 버튼이 하는 일 */
export type NotificationAction = { label: string; target: "request" | "interpreter_requests" | "interpreter_schedule" | "interpreter_inquiries" | "interpreter_notice" | "tickets" } | null;

export type RenderedNotification = { title: string; body: string; action: NotificationAction };

const WITHDRAW_LABELS: Record<NonNullable<NotificationRow["params"]["reason_code"]>, string> = {
  schedule_change: "다른 일정",
  illness: "건강 문제",
  emergency: "급한 일",
  other: "기타",
};

export function renderNotification(n: NotificationRow, locale: "ko" | "en" = "ko"): RenderedNotification {
  const p = n.params;
  const hospital = p.hospital ?? "";
  const who = p.interpreter ?? "";
  const when = p.starts_at ? formatShortTime(Date.parse(p.starts_at), locale) : "";

  switch (n.kind) {
    case "assignment_proposed": {
      const procedure = locale === "en" ? (p.procedure_en ?? p.procedure) : p.procedure;
      return locale === "en"
        ? { title: "New assignment request", body: `${hospital} · ${procedure} · ${when}`, action: { label: "Review", target: "interpreter_requests" } }
        : { title: "새 배정 요청", body: `${hospital} · ${procedure} · ${when}`, action: { label: "확인하기", target: "interpreter_requests" } };
    }
    case "assignment_accepted":
      return {
        title: "배정 확정",
        body: `${who}님으로 ${hospital} 배정이 확정됐어요`,
        action: { label: "요청 보기", target: "request" },
      };
    case "assignment_declined":
      return {
        title: "배정 거절",
        body: `${who}님이 ${hospital} 배정을 거절했어요. 차순위 후보가 준비됐어요`,
        action: { label: "다시 배정하기", target: "request" },
      };
    case "unassigned_72": {
      // 종류 이름은 1단계를 뜻하고, 실제 시간은 설정값(params.hours)
      const hours = p.hours ?? 72;
      return {
        title: `미배정 ${hours}시간 전`,
        body: `${hospital} 요청이 아직 미배정이에요 (${when}, ${hours}시간 이내)`,
        action: { label: "배정하러 가기", target: "request" },
      };
    }
    case "unassigned_24":
    case "unassigned_6": {
      const hours = p.hours ?? (n.kind === "unassigned_24" ? 24 : 6);
      return {
        title: `미배정 ${hours}시간 전`,
        body: `${hospital} 요청이 시작까지 ${hours}시간도 안 남았는데 아직 미배정이에요 (${when})`,
        action: { label: "배정하러 가기", target: "request" },
      };
    }
    case "new_request":
      return {
        title: "새 요청",
        body: `${hospital} · ${p.language ? LANGUAGE_NAMES[p.language].ko : ""} · ${when}`,
        action: { label: "요청 보기", target: "request" },
      };
    case "checked_in": {
      const late = p.late_minutes ?? 0;
      return {
        title: late > 0 ? "체크인 (지각)" : "체크인",
        body: `${who}님이 ${hospital}에 도착했어요${late > 0 ? ` (${late}분 지각)` : ""}`,
        action: null,
      };
    }
    case "checked_out":
      return {
        title: "체크아웃",
        body: `${who}님이 ${hospital} 통역을 마쳤어요${p.actual_minutes !== undefined ? ` (실제 ${p.actual_minutes}분)` : ""}`,
        action: null,
      };
    case "checkin_missing":
      return {
        title: "체크인 누락",
        body: `${who}님이 아직 체크인하지 않았어요 (${hospital} ${when})`,
        action: { label: "이슈함 열기", target: "tickets" },
      };
    case "urgent_issue":
      return {
        title: "긴급 현장 이슈",
        body: `긴급 이슈: ${p.issue_type ? ISSUE_TYPE_LABELS[p.issue_type] : "현장 이슈"} · ${hospital || "일반 문의"} (${who})`,
        action: { label: "이슈 열기", target: "tickets" },
      };
    case "policy_notice":
      return locale === "en"
        ? { title: "Operating guidelines changed", body: p.summary ?? "", action: { label: "Review", target: "interpreter_notice" } }
        : { title: "운영 기준이 바뀌었어요", body: p.summary ?? "", action: { label: "확인하기", target: "interpreter_notice" } };
    case "recruit_open": {
      const procedure = locale === "en" ? (p.procedure_en ?? p.procedure) : p.procedure;
      const closes = p.closes_at ? formatShortTime(Date.parse(p.closes_at), locale) : "";
      return locale === "en"
        ? { title: "New request open for applications", body: `${hospital} · ${procedure} · ${when}${closes ? ` · closes ${closes}` : ""}`, action: { label: "Apply", target: "interpreter_requests" } }
        : { title: "모집 중인 요청", body: `${hospital} · ${procedure} · ${when}${closes ? ` · ${closes} 마감` : ""}`, action: { label: "지원하러 가기", target: "interpreter_requests" } };
    }
    case "recruit_result": {
      const r = p.result ?? "confirmed";
      const rank = p.rank ?? 1;
      if (locale === "en") {
        const title =
          r === "confirmed" ? "You're confirmed" : r === "promoted" ? "You're now confirmed (from standby)" : r === "standby" ? `Standby #${rank}` : "Another interpreter was confirmed";
        const tail = r === "standby" ? " · you take over if the confirmed interpreter can't go" : r === "not_selected" ? " · thanks for applying" : " · added to your Schedule";
        return { title, body: `${hospital} · ${when}${tail}`, action: null };
      }
      const title =
        r === "confirmed" ? "확정됐어요" : r === "promoted" ? "예비에서 확정으로 바뀌었어요" : r === "standby" ? `예비 ${rank}순위예요` : "다른 분으로 확정됐어요";
      const tail = r === "standby" ? " · 확정자가 못 오면 이어받아요" : r === "not_selected" ? " · 지원해 주셔서 고마워요" : " · 내 일정에 추가됐어요";
      return { title, body: `${hospital} · ${when}${tail}`, action: null };
    }
    case "recruit_empty":
      return {
        title: "지원자 없이 마감",
        body: `${hospital} 요청에 지원자가 없어요 (${when}). 다시 모집하거나 병원과 조율해 주세요`,
        action: { label: "요청 보기", target: "request" },
      };
    case "confirmed_cancel": {
      const reason = WITHDRAW_LABELS[p.reason_code ?? "other"];
      const left = p.hours !== undefined ? ` · 시작 ${p.hours}시간 전` : "";
      return {
        title: p.promoted ? "확정 후 취소 · 예비가 이어받음" : "확정 후 취소 · 다시 모집 필요",
        body: `${who}님이 ${hospital} (${when}) 통역을 취소했어요 (${reason}${left}). ${
          p.promoted ? `예비 1순위 ${p.promoted}님이 이어받았어요` : "예비가 없어 미배정으로 돌아갔어요"
        }`,
        action: { label: p.promoted ? "요청 보기" : "다시 모집하기", target: "request" },
      };
    }
    case "reconfirm_request": {
      const procedure = locale === "en" ? (p.procedure_en ?? p.procedure) : p.procedure;
      return locale === "en"
        ? { title: "Confirm tomorrow's session", body: `${hospital} · ${procedure} · ${when}`, action: { label: "Confirm", target: "interpreter_schedule" } }
        : { title: "내일 일정을 확인해 주세요", body: `${hospital} · ${procedure} · ${when}`, action: { label: "확인하러 가기", target: "interpreter_schedule" } };
    }
    case "reconfirm_missing":
      return {
        title: "전날 확인 없음",
        body: `${who}님이 내일 ${hospital} (${when}) 일정을 아직 확인하지 않았어요. ${
          p.standby ? `예비 1순위 ${p.standby}님에게 미리 연락해 두세요` : "예비가 없어요. 통역사에게 연락해 보세요"
        }`,
        action: { label: "요청 보기", target: "request" },
      };
    case "request_cancelled": {
      const pct = p.compensation_pct ?? 0;
      const noShow = p.cancel_kind === "patient_no_show";
      return locale === "en"
        ? {
            title: noShow ? "Patient no-show" : "Interpreting cancelled by the clinic",
            body: `${hospital} · ${when} · ${pct > 0 ? `The clinic covers ${pct}% of your fee` : "No fee coverage for this cancellation"}`,
            action: null,
          }
        : {
            title: noShow ? "환자 노쇼" : "병원이 통역을 취소했어요",
            body: `${hospital} · ${when} · ${pct > 0 ? `통역비 ${pct}%를 병원이 보전해요` : "이번 취소는 보전이 없어요"}`,
            action: null,
          };
    }
    case "reply_sent":
      return locale === "en"
        ? { title: "The operator replied", body: "Check the reply in My inquiries.", action: { label: "Open reply", target: "interpreter_inquiries" } }
        : { title: "운영자가 답변을 보냈어요", body: "문의 내역에서 답변을 확인해 주세요.", action: { label: "답변 보기", target: "interpreter_inquiries" } };
  }
}

/** 정보 알림만 자동으로 사라져요. 경고·오류는 X나 바로가기를 눌러야 사라짐 */
export const AUTO_DISMISS_MS: Record<Severity, number | null> = { info: 6000, warning: null, error: null };

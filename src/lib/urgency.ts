/**
 * 미배정 요청의 긴급도 (데모 시계 기준)
 * - urgent: 시술까지 24시간 이내 (빨강)
 * - caution: 72시간 이내 (주황)
 * - idle: 여유 있음 (노랑)
 * - overdue: 시작 시각이 지났는데 미배정
 */
import { HOUR } from "./time";

export type Urgency = "overdue" | "urgent" | "caution" | "idle";

export const URGENT_HOURS = 24;
export const CAUTION_HOURS = 72;

export function urgencyOf(startsAtMs: number, nowMs: number): Urgency {
  const left = startsAtMs - nowMs;
  if (left <= 0) return "overdue";
  if (left <= URGENT_HOURS * HOUR) return "urgent";
  if (left <= CAUTION_HOURS * HOUR) return "caution";
  return "idle";
}

/** 남은 시간 문구. 예: "18시간 남음", "3일 남음", "40분 남음", "2시간 지남" */
export function formatTimeLeft(startsAtMs: number, nowMs: number): string {
  return formatTimeLeftIn(startsAtMs, nowMs, "ko");
}

/** 통역사 화면용 한국어/영어. 예: "18시간 남음" / "in 18h", "2시간 지남" / "2h ago" */
export function formatTimeLeftIn(startsAtMs: number, nowMs: number, locale: "ko" | "en") {
  const diff = startsAtMs - nowMs;
  const minutes = Math.round(Math.abs(diff) / 60_000);
  const [n, unitKo, unitEn] =
    minutes < 60
      ? [minutes, "분", "m"]
      : minutes < 48 * 60
        ? [Math.floor(minutes / 60), "시간", "h"]
        : [Math.floor(minutes / 1440), "일", "d"];
  if (locale === "en") return diff >= 0 ? `in ${n}${unitEn}` : `${n}${unitEn} ago`;
  return diff >= 0 ? `${n}${unitKo} 남음` : `${n}${unitKo} 지남`;
}

/** 긴급도별 색 클래스 (세로선·글자) */
export const URGENCY_STYLES: Record<Urgency, { bar: string; text: string; label: string }> = {
  overdue: { bar: "bg-urgent", text: "text-urgent", label: "시작 지남" },
  urgent: { bar: "bg-urgent", text: "text-urgent", label: "24시간 이내" },
  caution: { bar: "bg-caution", text: "text-caution", label: "72시간 이내" },
  idle: { bar: "bg-idle", text: "text-idle-text", label: "여유 있음" },
};

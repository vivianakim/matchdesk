/**
 * 전날 일정 확인 (가정): 시작 전날 18시(한국 시간)에 확인 요청, 21시까지 확인이 없으면 운영자에게 알려요.
 * 전날 18시 이후에 확정된 배정은 확정 자체를 확인으로 봐요. DB 함수 generate_reconfirm_alerts 와 같은 규칙이에요.
 */
import { HOUR, kstStartOfDay } from "@/lib/time";

export const RECONFIRM = { askHoursBefore: 6, missingHoursBefore: 3 } as const;

export type ReconfirmState = "not_needed" | "upcoming" | "asked" | "missing" | "done";

export function reconfirmTimes(startsAt: number) {
  const day = kstStartOfDay(startsAt);
  return { askAt: day - RECONFIRM.askHoursBefore * HOUR, missingAt: day - RECONFIRM.missingHoursBefore * HOUR };
}

export function reconfirmState(a: { startsAt: number; confirmedAt: number; reconfirmedAt: number | null }, now: number): ReconfirmState {
  if (a.reconfirmedAt !== null) return "done";
  const { askAt, missingAt } = reconfirmTimes(a.startsAt);
  if (a.confirmedAt >= askAt || a.startsAt <= now) return "not_needed";
  if (now < askAt) return "upcoming";
  return now < missingAt ? "asked" : "missing";
}

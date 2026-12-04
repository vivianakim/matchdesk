/**
 * 통역사 화면 계산 (화면과 분리한 순수 함수)
 */
import { DAY, MINUTE, kstStartOfDay } from "@/lib/time";
import { CHECKIN_OPENS_BEFORE_MIN } from "./constants";
import type { MyAssignment } from "./use-interpreter-data";

const endOf = (a: MyAssignment) => a.request.startsAt + a.request.durationMinutes * MINUTE;

export type FieldSession =
  | { mode: "in_session"; assignment: MyAssignment; checkedInAt: number; lateMinutes: number }
  | { mode: "next"; assignment: MyAssignment; canCheckIn: boolean; opensAt: number }
  | null;

/**
 * 현장 탭에 보여줄 통역
 * 1. 체크인하고 아직 체크아웃 안 한 통역 (지금 통역 중)
 * 2. 없으면 수락한 통역 중 아직 안 끝난 가장 빠른 것 (다음 통역) — 시작 1시간 전부터 체크인 가능
 */
export function pickFieldSession(assignments: MyAssignment[], now: number): FieldSession {
  const accepted = assignments.filter((a) => a.status === "accepted").sort((a, b) => a.request.startsAt - b.request.startsAt);

  const inSession = accepted.find((a) => a.checkin?.checkedInAt && !a.checkin.checkedOutAt);
  if (inSession) {
    const checkedInAt = inSession.checkin!.checkedInAt!;
    return {
      mode: "in_session",
      assignment: inSession,
      checkedInAt,
      lateMinutes: Math.max(0, Math.floor((checkedInAt - inSession.request.startsAt) / MINUTE)),
    };
  }

  const next = accepted.find((a) => a.request.status === "assigned" && endOf(a) > now);
  if (!next) return null;
  const opensAt = next.request.startsAt - CHECKIN_OPENS_BEFORE_MIN * MINUTE;
  return { mode: "next", assignment: next, canCheckIn: now >= opensAt, opensAt };
}

export type ScheduleGroup = { dayStart: number; items: MyAssignment[] };

/** 내 일정: 아직 안 끝난 통역(수락 대기 포함)을 날짜별로, 시작 시각순 */
export function groupUpcoming(assignments: MyAssignment[]): ScheduleGroup[] {
  const upcoming = assignments
    .filter((a) => a.request.status === "assigned" || a.request.status === "in_progress")
    .sort((a, b) => a.request.startsAt - b.request.startsAt);
  const groups = new Map<number, MyAssignment[]>();
  for (const a of upcoming) {
    const day = kstStartOfDay(a.request.startsAt);
    if (!groups.has(day)) groups.set(day, []);
    groups.get(day)!.push(a);
  }
  return [...groups].map(([dayStart, items]) => ({ dayStart, items }));
}

/** 오늘(데모 시각 기준) 체크아웃까지 마친 통역 */
export function doneToday(assignments: MyAssignment[], now: number) {
  const today = kstStartOfDay(now);
  return assignments
    .filter((a) => a.checkin?.checkedOutAt && a.checkin.checkedOutAt >= today && a.checkin.checkedOutAt < today + DAY)
    .sort((a, b) => b.checkin!.checkedOutAt! - a.checkin!.checkedOutAt!);
}

/** 날짜 이름: 오늘 / 내일 / 그 외는 null (화면에서 날짜로 표시) */
export function relativeDay(dayStart: number, now: number): "today" | "tomorrow" | null {
  const today = kstStartOfDay(now);
  if (dayStart === today) return "today";
  if (dayStart === today + DAY) return "tomorrow";
  return null;
}

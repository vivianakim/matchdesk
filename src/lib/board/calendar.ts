/**
 * 배정 현황 날짜 고르기용 월별 달력 계산 (화면과 분리한 순수 함수, 서울 시간 기준)
 */
import { DAY, kst, kstStartOfDay } from "@/lib/time";
import type { BoardRequest } from "./use-board";

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];
export const CALENDAR_WEEKDAYS = WEEKDAYS;

/** 그 시각이 속한 서울 시간 기준 연·월 (월은 1~12) */
export function kstYearMonth(ms: number) {
  const d = new Date(ms + 9 * 3_600_000);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 };
}

/** 앞뒤 달로 이동 */
export function shiftMonth(year: number, month: number, delta: number) {
  const i = year * 12 + (month - 1) + delta;
  return { year: Math.floor(i / 12), month: (i % 12) + 1 };
}

export type CalendarCell = { start: number; date: number; inMonth: boolean };

/** 일요일부터 시작하는 6주(42칸) 달력. start = 그 날 서울 시간 00:00 */
export function monthCells(year: number, month: number): CalendarCell[] {
  const first = kst(year, month, 1);
  const lead = new Date(first + 9 * 3_600_000).getUTCDay();
  const begin = first - lead * DAY;
  return Array.from({ length: 42 }, (_, i) => {
    const start = begin + i * DAY;
    const d = new Date(start + 9 * 3_600_000);
    return { start, date: d.getUTCDate(), inMonth: d.getUTCMonth() + 1 === month };
  });
}

export type DayMark = { total: number; unassigned: number };

/** 날짜(서울 00:00)별 요청 수와 미배정 수 */
export function dayMarks(requests: BoardRequest[]) {
  const marks = new Map<number, DayMark>();
  for (const r of requests) {
    if (r.status === "cancelled") continue;
    const k = kstStartOfDay(r.startsAt);
    const m = marks.get(k) ?? { total: 0, unassigned: 0 };
    m.total += 1;
    if (r.status === "unassigned") m.unassigned += 1;
    marks.set(k, m);
  }
  return marks;
}

/** 예: "11/9 (월)" */
export function formatDayLabel(dayStart: number) {
  const d = new Date(dayStart + 9 * 3_600_000);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()} (${WEEKDAYS[d.getUTCDay()]})`;
}

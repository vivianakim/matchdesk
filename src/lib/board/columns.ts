/**
 * 칸반 칸 나누기·정렬·기간 필터 (화면과 분리한 순수 함수)
 */
import type { RequestStatus } from "@/lib/db/types";
import { DAY, HOUR, kstStartOfDay } from "@/lib/time";
import { CAUTION_HOURS, URGENT_HOURS } from "@/lib/urgency";
import type { BoardRequest } from "./use-board";

export type ColumnKey = "unassigned" | "assigned" | "in_progress" | "completed";

export const COLUMNS: { key: ColumnKey; label: string; dot: string }[] = [
  { key: "unassigned", label: "미배정", dot: "bg-urgent" },
  { key: "assigned", label: "배정완료", dot: "bg-assigned" },
  { key: "in_progress", label: "진행중", dot: "bg-in-progress" },
  { key: "completed", label: "완료", dot: "bg-done" },
];

export type DateFilter = "all" | "today" | "tomorrow" | "week";

export const DATE_FILTERS: { key: DateFilter; label: string }[] = [
  { key: "all", label: "전체" },
  { key: "today", label: "오늘" },
  { key: "tomorrow", label: "내일" },
  { key: "week", label: "7일 이내" },
];

/** 데모 시각 기준 기간에 드는지 (시작 시각 기준) */
export function inDateFilter(startsAt: number, now: number, filter: DateFilter) {
  if (filter === "all") return true;
  const today = kstStartOfDay(now);
  const [from, to] =
    filter === "today" ? [today, today + DAY] : filter === "tomorrow" ? [today + DAY, today + 2 * DAY] : [today, today + 7 * DAY];
  return startsAt >= from && startsAt < to;
}

const STATUS_TO_COLUMN: Partial<Record<RequestStatus, ColumnKey>> = {
  unassigned: "unassigned",
  assigned: "assigned",
  in_progress: "in_progress",
  completed: "completed",
  // 병원 취소·환자 노쇼는 끝난 일이라 완료 칸에 (카드에 "취소 · 보전 n%")
  cancelled: "completed",
};

/**
 * 칸별 카드 목록
 * - 미배정: 긴급한 순서 = 시작 시각이 빠른 순 (이미 지난 것이 맨 위)
 * - 배정완료·진행중: 시작 시각 빠른 순
 * - 완료: 최근 것이 위
 * - day: 달력에서 고른 날의 서울 시간 00:00 (고르면 기간 필터 대신 그 날만)
 */
export function groupIntoColumns(requests: BoardRequest[], now: number, filter: DateFilter, day: number | null = null) {
  const columns: Record<ColumnKey, BoardRequest[]> = { unassigned: [], assigned: [], in_progress: [], completed: [] };
  for (const r of requests) {
    const key = STATUS_TO_COLUMN[r.status];
    // 달력에서 날짜를 고르면 그 날(서울 00:00~24:00)만, 아니면 기간 필터
    const inRange = day !== null ? r.startsAt >= day && r.startsAt < day + DAY : inDateFilter(r.startsAt, now, filter);
    if (key && inRange) columns[key].push(r);
  }
  columns.unassigned.sort((a, b) => a.startsAt - b.startsAt);
  columns.assigned.sort((a, b) => a.startsAt - b.startsAt);
  columns.in_progress.sort((a, b) => a.startsAt - b.startsAt);
  columns.completed.sort((a, b) => b.startsAt - a.startsAt);
  return columns;
}

/** 상단 요약: 미배정 n건 중 24시간 이내(지난 것 포함) / 72시간 이내 */
export function unassignedSummary(requests: BoardRequest[], now: number) {
  const unassigned = requests.filter((r) => r.status === "unassigned");
  const urgent = unassigned.filter((r) => r.startsAt - now <= URGENT_HOURS * HOUR).length;
  const caution = unassigned.filter(
    (r) => r.startsAt - now > URGENT_HOURS * HOUR && r.startsAt - now <= CAUTION_HOURS * HOUR
  ).length;
  return { total: unassigned.length, urgent, caution };
}

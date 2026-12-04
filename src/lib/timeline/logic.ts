/**
 * 타임라인 계산 (화면과 분리한 순수 함수): 하루 블록 배치, 겹침·이동 시간 경고, 업무량 편중
 */
import { SAME_HOSPITAL_BUFFER_MIN, travelMinutes } from "@/lib/geo";
import { DAY, MINUTE, kstMinutes, kstStartOfDay, kstStartOfWeek } from "@/lib/time";

export const DAY_START_MIN = 8 * 60;
export const DAY_END_MIN = 20 * 60;
const SPAN = DAY_END_MIN - DAY_START_MIN;

/** 분 → 타임라인 위치(%). 범위를 벗어나면 끝에 맞춤 */
export function minutesToPercent(minutes: number) {
  return (Math.min(DAY_END_MIN, Math.max(DAY_START_MIN, minutes)) - DAY_START_MIN) / SPAN * 100;
}

export type TimelineItem = {
  id: string;
  startsAt: number;
  durationMinutes: number;
  hospital: { id: string; lat: number; lng: number };
};

export const endOf = (i: TimelineItem) => i.startsAt + i.durationMinutes * MINUTE;

export function isOnDay(startsAt: number, dayStart: number) {
  return startsAt >= dayStart && startsAt < dayStart + DAY;
}

export type Placed<T> = T & { left: number; width: number; lane: number };

/** 하루 블록 위치와 줄(lane): 시간이 겹치면 아래 줄로 내려요 */
export function layoutDay<T extends TimelineItem>(items: T[]): { placed: Placed<T>[]; lanes: number } {
  const sorted = [...items].sort((a, b) => a.startsAt - b.startsAt);
  const laneEnds: number[] = [];
  const placed = sorted.map((item) => {
    let lane = laneEnds.findIndex((end) => end <= item.startsAt);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(0);
    }
    laneEnds[lane] = endOf(item);
    const s = kstMinutes(item.startsAt);
    const left = minutesToPercent(s);
    return { ...item, left, width: Math.max(minutesToPercent(s + item.durationMinutes) - left, 1), lane };
  });
  return { placed, lanes: Math.max(1, laneEnds.length) };
}

export type Conflict = { id: string; kind: "overlap" | "travel"; neededMinutes?: number; gapMinutes?: number };

/** 한 통역사의 하루 일정에서 겹침과 이동 시간 부족을 찾아요 (뒤쪽 일정에 표시) */
export function findConflicts<T extends TimelineItem>(items: T[]): Conflict[] {
  const sorted = [...items].sort((a, b) => a.startsAt - b.startsAt);
  const out: Conflict[] = [];
  // 시작순으로 보되, 비교 대상은 "지금까지 가장 늦게 끝나는 일정" (긴 일정 안에 짧은 일정이 있어도 놓치지 않게)
  let latest: T | null = null;
  for (const cur of sorted) {
    if (latest) {
      const gap = (cur.startsAt - endOf(latest)) / MINUTE;
      if (gap < 0) {
        out.push({ id: cur.id, kind: "overlap" });
      } else {
        const needed =
          latest.hospital.id === cur.hospital.id ? SAME_HOSPITAL_BUFFER_MIN : travelMinutes(latest.hospital, cur.hospital);
        if (gap < needed) out.push({ id: cur.id, kind: "travel", neededMinutes: needed, gapMinutes: gap });
      }
    }
    if (!latest || endOf(cur) > endOf(latest)) latest = cur;
  }
  return out;
}

/** 업무량 편중 (PRD 2번): 최다·최소 차이, 표준편차. 배정 0건인 통역사도 포함 */
export function workloadStats(counts: number[]) {
  if (counts.length === 0) return { max: 0, min: 0, gap: 0, stdDev: 0, mean: 0 };
  const max = Math.max(...counts);
  const min = Math.min(...counts);
  const mean = counts.reduce((s, n) => s + n, 0) / counts.length;
  const variance = counts.reduce((s, n) => s + (n - mean) ** 2, 0) / counts.length;
  return { max, min, gap: max - min, stdDev: Math.round(Math.sqrt(variance) * 10) / 10, mean: Math.round(mean * 10) / 10 };
}

/** 그 주(월~일)에 드는지 */
export function isInWeekOf(startsAt: number, day: number) {
  const week = kstStartOfWeek(day);
  return startsAt >= week && startsAt < week + 7 * DAY;
}

export { kstStartOfDay };

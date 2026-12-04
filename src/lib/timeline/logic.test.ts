import { describe, expect, it } from "vitest";
import { kst } from "@/lib/time";
import { findConflicts, isInWeekOf, isOnDay, layoutDay, minutesToPercent, workloadStats, type TimelineItem } from "./logic";

const SINSA = { id: "h1", lat: 37.5207, lng: 127.023 };
const MYEONG = { id: "h2", lat: 37.5636, lng: 126.985 };
const item = (id: string, h: number, m: number, minutes: number, hospital = SINSA): TimelineItem => ({
  id,
  startsAt: kst(2026, 11, 5, h, m),
  durationMinutes: minutes,
  hospital,
});

describe("타임라인 위치", () => {
  it("08시 = 0%, 14시 = 50%, 20시 = 100%, 범위 밖은 끝에 맞춤", () => {
    expect(minutesToPercent(8 * 60)).toBe(0);
    expect(minutesToPercent(14 * 60)).toBe(50);
    expect(minutesToPercent(20 * 60)).toBe(100);
    expect(minutesToPercent(6 * 60)).toBe(0);
    expect(minutesToPercent(22 * 60)).toBe(100);
  });

  it("안 겹치면 한 줄, 겹치면 아래 줄로", () => {
    const { placed, lanes } = layoutDay([item("b", 11, 0, 60), item("a", 10, 0, 90), item("c", 12, 0, 30)]);
    expect(lanes).toBe(2);
    expect(Object.fromEntries(placed.map((p) => [p.id, p.lane]))).toEqual({ a: 0, b: 1, c: 0 });
    expect(placed.find((p) => p.id === "a")).toMatchObject({ left: expect.closeTo(16.67, 1), width: expect.closeTo(12.5, 1) });
    expect(layoutDay([]).lanes).toBe(1);
  });
});

describe("겹침·이동 시간 경고", () => {
  it("문제없으면 없음", () => {
    expect(findConflicts([item("a", 10, 0, 60), item("b", 13, 0, 60, MYEONG)])).toEqual([]);
  });
  it("시간이 겹치면 overlap", () => {
    expect(findConflicts([item("a", 10, 0, 90), item("b", 11, 0, 60)])).toEqual([{ id: "b", kind: "overlap" }]);
  });
  it("긴 일정 안에 짧은 일정이 있어도 다음 일정은 긴 일정과 비교", () => {
    const res = findConflicts([item("long", 11, 0, 240), item("inner", 12, 0, 40, MYEONG), item("next", 15, 10, 30, MYEONG)]);
    expect(res).toMatchObject([
      { id: "inner", kind: "overlap" },
      { id: "next", kind: "travel", gapMinutes: 10 },
    ]);
  });
  it("다른 병원인데 이동 시간이 모자라면 travel, 같은 병원은 15분이면 충분", () => {
    const tight = findConflicts([item("a", 10, 0, 60), item("b", 11, 20, 60, MYEONG)]);
    expect(tight).toMatchObject([{ id: "b", kind: "travel", gapMinutes: 20 }]);
    expect(tight[0].neededMinutes).toBeGreaterThan(20);
    expect(findConflicts([item("a", 10, 0, 60), item("b", 11, 15, 60)])).toEqual([]);
    expect(findConflicts([item("a", 10, 0, 60), item("b", 11, 10, 60)])).toMatchObject([{ kind: "travel", neededMinutes: 15 }]);
  });
});

describe("날짜", () => {
  it("날짜·주 판별 (주는 월~일)", () => {
    const day = kst(2026, 11, 5);
    expect(isOnDay(kst(2026, 11, 5, 23, 59), day)).toBe(true);
    expect(isOnDay(kst(2026, 11, 6), day)).toBe(false);
    expect(isInWeekOf(kst(2026, 11, 2), day)).toBe(true);
    expect(isInWeekOf(kst(2026, 11, 8, 23), day)).toBe(true);
    expect(isInWeekOf(kst(2026, 11, 9), day)).toBe(false);
  });
});

describe("업무량 편중", () => {
  it("최다·최소 차이와 표준편차 (0건 포함)", () => {
    expect(workloadStats([0, 2, 4])).toEqual({ max: 4, min: 0, gap: 4, stdDev: 1.6, mean: 2 });
    expect(workloadStats([])).toEqual({ max: 0, min: 0, gap: 0, stdDev: 0, mean: 0 });
  });
});

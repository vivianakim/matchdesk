import { describe, expect, it } from "vitest";
import { DAY, kst } from "@/lib/time";
import { dayMarks, formatDayLabel, kstYearMonth, monthCells, shiftMonth } from "./calendar";
import { groupIntoColumns } from "./columns";
import type { BoardRequest } from "./use-board";

const now = kst(2026, 11, 5, 9, 0);

function card(id: string, status: BoardRequest["status"], startsAt: number): BoardRequest {
  return {
    id,
    status,
    startsAt,
    durationMinutes: 60,
    language: "ja",
    patientNationality: "JP",
    isFirstVisit: false,
    specialTags: [],
    notes: null,
    source: "app",
    receivedAt: now - DAY,
    hospital: { id: "h", name: "A성형외과", lat: 37.52, lng: 127.02, phone: null },
    procedure: { id: "p", name: "보톡스", subcategoryId: "petit", isSurgery: false },
    active: null,
    declinedCount: 0,
    checkin: null,
    cancel: null,
    recruit: null,
    standby: [],
  };
}

describe("월별 달력 칸", () => {
  it("2026년 11월은 일요일에 시작해 첫 칸이 11/1", () => {
    const cells = monthCells(2026, 11);
    expect(cells).toHaveLength(42);
    expect(cells[0]).toMatchObject({ date: 1, inMonth: true, start: kst(2026, 11, 1) });
    expect(cells[29]).toMatchObject({ date: 30, inMonth: true });
    expect(cells[30]).toMatchObject({ date: 1, inMonth: false });
  });
  it("2026년 12월은 화요일 시작이라 앞 두 칸이 11월", () => {
    const cells = monthCells(2026, 12);
    expect(cells.slice(0, 3).map((c) => [c.date, c.inMonth])).toEqual([
      [29, false],
      [30, false],
      [1, true],
    ]);
  });
  it("서울 시간 기준 연·월과 달 넘기기", () => {
    expect(kstYearMonth(kst(2026, 11, 30, 23, 30))).toEqual({ year: 2026, month: 11 });
    expect(kstYearMonth(kst(2026, 12, 1, 0, 0))).toEqual({ year: 2026, month: 12 });
    expect(shiftMonth(2026, 12, 1)).toEqual({ year: 2027, month: 1 });
    expect(shiftMonth(2026, 1, -1)).toEqual({ year: 2025, month: 12 });
  });
  it("날짜 표시", () => {
    expect(formatDayLabel(kst(2026, 11, 9))).toBe("11/9 (월)");
  });
});

describe("날짜별 점과 그 날 보기", () => {
  const reqs = [
    card("u-9", "unassigned", kst(2026, 11, 9, 10)),
    card("a-9", "assigned", kst(2026, 11, 9, 23, 59)),
    card("a-10", "assigned", kst(2026, 11, 10, 0, 0)),
    card("c-4", "completed", kst(2026, 11, 4, 16)),
    card("x-9", "cancelled", kst(2026, 11, 9, 12)),
  ];
  it("미배정이 있는 날과 없는 날을 나눠 셈 (취소는 뺌)", () => {
    const m = dayMarks(reqs);
    expect(m.get(kst(2026, 11, 9))).toEqual({ total: 2, unassigned: 1 });
    expect(m.get(kst(2026, 11, 10))).toEqual({ total: 1, unassigned: 0 });
    expect(m.get(kst(2026, 11, 4))).toEqual({ total: 1, unassigned: 0 });
  });
  it("날짜를 고르면 기간 필터 대신 그 날 00:00~24:00만", () => {
    const cols = groupIntoColumns(reqs, now, "today", kst(2026, 11, 9));
    expect(cols.unassigned.map((r) => r.id)).toEqual(["u-9"]);
    expect(cols.assigned.map((r) => r.id)).toEqual(["a-9"]);
    // 그날 취소된 요청(x-9)은 완료 칸에
    expect(cols.completed.map((r) => r.id)).toEqual(["x-9"]);
  });
});

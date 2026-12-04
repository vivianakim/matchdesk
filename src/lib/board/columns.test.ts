import { describe, expect, it } from "vitest";
import { kst } from "@/lib/time";
import { groupIntoColumns, inDateFilter, unassignedSummary } from "./columns";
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
    receivedAt: now - 86_400_000,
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

const reqs = [
  card("u-later", "unassigned", kst(2026, 11, 10, 10)),
  card("u-soon", "unassigned", kst(2026, 11, 5, 13)),
  card("u-overdue", "unassigned", kst(2026, 11, 5, 8)),
  card("u-48h", "unassigned", kst(2026, 11, 7, 9)),
  card("a-2", "assigned", kst(2026, 11, 6, 10)),
  card("a-1", "assigned", kst(2026, 11, 5, 15)),
  card("p-1", "in_progress", kst(2026, 11, 5, 9)),
  card("c-old", "completed", kst(2026, 11, 2, 10)),
  card("c-new", "completed", kst(2026, 11, 4, 16)),
  card("x", "cancelled", kst(2026, 11, 5, 11)),
];

describe("칸반 칸 나누기", () => {
  const cols = groupIntoColumns(reqs, now, "all");
  const ids = (k: keyof typeof cols) => cols[k].map((r) => r.id);

  it("미배정은 긴급한 순서(시작 시각 빠른 순, 지난 것 맨 위)", () => {
    expect(ids("unassigned")).toEqual(["u-overdue", "u-soon", "u-48h", "u-later"]);
  });
  it("배정완료·진행중은 시작 시각순, 완료는 최근 것이 위", () => {
    expect(ids("assigned")).toEqual(["a-1", "a-2"]);
    expect(ids("in_progress")).toEqual(["p-1"]);
    // 병원 취소·환자 노쇼(x, 11/5)도 끝난 일이라 완료 칸, 최근 것이 위
    expect(ids("completed")).toEqual(["x", "c-new", "c-old"]);
  });
  it("취소된 요청은 완료 칸에만", () => {
    expect(ids("unassigned")).not.toContain("x");
    expect(ids("completed")).toContain("x");
  });
});

describe("기간 필터 (데모 시각 기준)", () => {
  it("오늘 / 내일 / 7일 이내", () => {
    expect(inDateFilter(kst(2026, 11, 5, 23, 59), now, "today")).toBe(true);
    expect(inDateFilter(kst(2026, 11, 6, 0, 0), now, "today")).toBe(false);
    expect(inDateFilter(kst(2026, 11, 6, 10), now, "tomorrow")).toBe(true);
    expect(inDateFilter(kst(2026, 11, 11, 23), now, "week")).toBe(true);
    expect(inDateFilter(kst(2026, 11, 12, 0), now, "week")).toBe(false);
  });
  it("필터가 모든 칸에 적용", () => {
    const today = groupIntoColumns(reqs, now, "today");
    expect(today.unassigned.map((r) => r.id)).toEqual(["u-overdue", "u-soon"]);
    expect(today.assigned.map((r) => r.id)).toEqual(["a-1"]);
    expect(today.completed.map((r) => r.id)).toEqual(["x"]);
  });
});

describe("미배정 요약", () => {
  it("24시간 이내(지난 것 포함)와 72시간 이내 건수", () => {
    expect(unassignedSummary(reqs, now)).toEqual({ total: 4, urgent: 2, caution: 1 });
  });
});

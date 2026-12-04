import { describe, expect, it } from "vitest";
import { DAY, HOUR, MINUTE } from "@/lib/time";
import { nextGradeProgress } from "./grades";
import { reliabilityOf, reliabilityRatio } from "./reliability";

const NOW = Date.parse("2026-11-05T00:00:00Z");
const iso = (ms: number) => new Date(ms).toISOString();

function setup(rows: { status: "accepted" | "no_show" | "withdrawn" | "declined"; start: number; respondedAt?: number; checkin?: [number | null, number | null] }[]) {
  const requests = new Map<string, { id: string; starts_at: string }>();
  const checkins = new Map<string, { checked_in_at: string | null; checked_out_at: string | null }>();
  const assignments = rows.map((r, i) => {
    requests.set(`r${i}`, { id: `r${i}`, starts_at: iso(r.start) });
    if (r.checkin) checkins.set(`a${i}`, { checked_in_at: r.checkin[0] === null ? null : iso(r.checkin[0]), checked_out_at: r.checkin[1] === null ? null : iso(r.checkin[1]) });
    return { id: `a${i}`, request_id: `r${i}`, interpreter_id: "x", status: r.status, responded_at: r.respondedAt === undefined ? null : iso(r.respondedAt) };
  });
  return reliabilityOf("x", assignments, checkins, requests, NOW);
}

const done = (start: number, lateMin = -10) => ({ status: "accepted" as const, start, checkin: [start + lateMin * MINUTE, start + HOUR] as [number, number] });

describe("신뢰도", () => {
  it("기록이 없으면 100점", () => {
    expect(setup([]).score).toBe(100);
  });

  it("펑크 −20, 24시간 이내 취소 −10, 그 전 취소 −4, 늦은 체크인 −3", () => {
    const r = setup([
      { status: "no_show", start: NOW - 3 * DAY },
      { status: "withdrawn", start: NOW + 10 * HOUR, respondedAt: NOW },
      { status: "withdrawn", start: NOW + 3 * DAY, respondedAt: NOW - DAY },
      done(NOW - 5 * DAY, 10),
    ]);
    expect(r.score).toBe(100 - 20 - 10 - 4 - 3);
    expect(r.events.map((e) => e.kind).sort()).toEqual(["early_cancel", "late_cancel", "late_checkin", "no_show"]);
  });

  it("거절은 감점하지 않아요 (확정 전이라서)", () => {
    expect(setup([{ status: "declined", start: NOW - DAY }]).score).toBe(100);
  });

  it("90일보다 오래된 기록은 빼요", () => {
    expect(setup([{ status: "no_show", start: NOW - 91 * DAY }]).score).toBe(100);
  });

  it("제시간에 마친 통역 10건마다 +2 회복, 잃은 점수까지만", () => {
    const rows = [{ status: "no_show" as const, start: NOW - DAY }, ...Array.from({ length: 25 }, (_, i) => done(NOW - (i + 2) * DAY))];
    const r = setup(rows);
    expect(r.onTime).toBe(25);
    expect(r.recovered).toBe(4);
    expect(r.score).toBe(84);
    expect(setup(Array.from({ length: 30 }, (_, i) => done(NOW - (i + 1) * DAY))).score).toBe(100);
  });

  it("점수 반영 비율: 50점 이하 0 ~ 100점 1", () => {
    expect(reliabilityRatio(100)).toBe(1);
    expect(reliabilityRatio(75)).toBe(0.5);
    expect(reliabilityRatio(40)).toBe(0);
  });
});

describe("다음 등급까지", () => {
  it("B → A: 100건 · 신뢰도 80 · 평점 4.5", () => {
    const p = nextGradeProgress("B", 120, 85, 4.4)!;
    expect(p.rule.to).toBe("A");
    expect(p.checks.find((c) => c.key === "rating")?.ok).toBe(false);
    expect(p.ready).toBe(false);
    expect(nextGradeProgress("B", 120, 85, 4.6)!.ready).toBe(true);
  });
  it("S는 다음 등급이 없어요", () => {
    expect(nextGradeProgress("S", 500, 100, 5)).toBeNull();
  });
});

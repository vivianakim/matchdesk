import { describe, expect, it } from "vitest";
import { HOUR, MINUTE, kst } from "@/lib/time";
import { rankApplicants, recruitState, recruitWindowMinutes, simulateApplicants } from "./logic";

const now = kst(2026, 11, 5, 9, 0);

describe("모집 시간 (긴급도별)", () => {
  it("24시간 이상 10분, 3~24시간 5분, 1~3시간 2분, 1시간 미만 0분(바로 확정)", () => {
    expect(recruitWindowMinutes(now + 30 * HOUR, now)).toBe(10);
    expect(recruitWindowMinutes(now + 24 * HOUR, now)).toBe(10);
    expect(recruitWindowMinutes(now + 5 * HOUR, now)).toBe(5);
    expect(recruitWindowMinutes(now + 2 * HOUR, now)).toBe(2);
    expect(recruitWindowMinutes(now + 30 * MINUTE, now)).toBe(0);
  });
});

describe("확정자와 예비 순서", () => {
  const apps = [
    { interpreterId: "fast", appliedAt: now, score: 60 },
    { interpreterId: "best", appliedAt: now + 3 * MINUTE, score: 82 },
    { interpreterId: "tie-early", appliedAt: now + MINUTE, score: 70 },
    { interpreterId: "tie-late", appliedAt: now + 4 * MINUTE, score: 70 },
  ];
  it("먼저 누른 사람이 아니라 점수가 높은 사람을 확정 (쏠림 줄이기)", () => {
    const r = rankApplicants(apps);
    expect(r.winner?.interpreterId).toBe("best");
  });
  it("예비는 2명, 점수가 같으면 먼저 지원한 순", () => {
    expect(rankApplicants(apps).standby.map((a) => a.interpreterId)).toEqual(["tie-early", "tie-late"]);
  });
  it("바로 확정(1시간 미만)은 먼저 지원한 사람", () => {
    expect(rankApplicants(apps, true).winner?.interpreterId).toBe("fast");
  });
  it("지원자가 없으면 확정자도 없음", () => {
    expect(rankApplicants([]).winner).toBeNull();
  });
});

describe("데모용 가상 지원자", () => {
  const ids = Array.from({ length: 10 }, (_, i) => `i${i}`);
  it("같은 요청은 같은 결과, 조건 맞는 사람 중에서만", () => {
    const a = simulateApplicants(ids, "req-1", now, 10);
    expect(simulateApplicants(ids, "req-1", now, 10)).toEqual(a);
    expect(a.every((x) => ids.includes(x.interpreterId))).toBe(true);
    expect(a.length).toBeGreaterThanOrEqual(1);
  });
  it("일부는 바로, 나머지는 마감 전까지", () => {
    const a = simulateApplicants(ids, "req-2", now, 10);
    expect(a.some((x) => x.appliedAt === now)).toBe(true);
    expect(a.every((x) => x.appliedAt <= now + 10 * MINUTE)).toBe(true);
  });
  it("조건 맞는 사람이 없으면 지원자도 없음", () => {
    expect(simulateApplicants([], "req-3", now, 10)).toEqual([]);
  });
});

describe("모집 상태", () => {
  it("없음 / 모집 중 / 마감", () => {
    expect(recruitState({ recruitClosesAt: null, recruitClosedAt: null })).toBe("idle");
    expect(recruitState({ recruitClosesAt: now, recruitClosedAt: null })).toBe("open");
    expect(recruitState({ recruitClosesAt: now, recruitClosedAt: now })).toBe("closed");
  });
});

import { describe, expect, it } from "vitest";
import { generateSeedData } from "@/lib/seed/generate";
import { HOUR, kst } from "@/lib/time";
import {
  averageAssignHours,
  bySource,
  cancelStats,
  compensationStats,
  improvementMetrics,
  improvementTable,
  isMissed,
  reliabilityDistribution,
  topShare,
  missedAttempts,
  unassignedRate,
  unassignedTrend,
  workload,
  zeroApplicantRate,
  type MetricAssignment,
  type MetricRequest,
} from "./metrics";

const now = kst(2026, 11, 5, 12);

const assign = (over: Partial<MetricAssignment> = {}): MetricAssignment => ({
  status: "accepted",
  reasonCode: null,
  confirmedAt: kst(2026, 11, 3, 9),
  interpreterId: "i1",
  ...over,
});
const req = (id: string, startsAt: number, assignments: MetricAssignment[] = [], over: Partial<MetricRequest> = {}): MetricRequest => ({
  id,
  status: "completed",
  startsAt,
  receivedAt: kst(2026, 11, 3, 7),
  source: "app",
  assignments,
  ...over,
});

describe("미배정률 (PRD 2번 정의)", () => {
  it("시작 시점까지 확정된 배정이 없으면 누락", () => {
    const start = kst(2026, 11, 4, 10);
    expect(isMissed(req("none", start))).toBe(true);
    expect(isMissed(req("ok", start, [assign()]))).toBe(false);
    expect(isMissed(req("late", start, [assign({ confirmedAt: kst(2026, 11, 4, 11) })]))).toBe(true);
    expect(isMissed(req("declined", start, [assign({ status: "declined" })]))).toBe(true);
    expect(isMissed(req("noshow", start, [assign({ status: "no_show" })]))).toBe(true);
  });

  it("시작 전 요청과 취소는 분모에서 빠짐", () => {
    const rows = [
      req("a", kst(2026, 11, 4, 10)),
      req("b", kst(2026, 11, 4, 11), [assign()]),
      req("future", kst(2026, 11, 6, 10)),
      req("cancel", kst(2026, 11, 4, 10), [], { status: "cancelled" }),
    ];
    expect(unassignedRate(rows, now)).toEqual({ rate: 50, missed: 1, total: 2 });
  });

  it("빨리감기로 시각이 지나면 아직 미배정인 요청이 누락으로 잡힘", () => {
    const rows = [req("u", kst(2026, 11, 5, 15), [], { status: "unassigned" })];
    expect(unassignedRate(rows, now).total).toBe(0);
    expect(unassignedRate(rows, kst(2026, 11, 5, 16))).toEqual({ rate: 100, missed: 1, total: 1 });
  });

  it("추이: 하루 단위, 요청 없는 날도 0으로", () => {
    const trend = unassignedTrend([req("a", kst(2026, 11, 3, 10)), req("b", kst(2026, 11, 5, 9), [assign()])], now);
    expect(trend.map((d) => [d.rate, d.total])).toEqual([[100, 1], [0, 0], [0, 1]]);
  });
});

describe("평균 배정 소요시간", () => {
  it("접수 → 확정 평균, 살아 있는 배정만", () => {
    const r = [
      req("a", kst(2026, 11, 4, 10), [assign({ confirmedAt: kst(2026, 11, 3, 9) })]), // 2시간
      req("b", kst(2026, 11, 4, 10), [assign({ confirmedAt: kst(2026, 11, 3, 11) })]), // 4시간
      req("c", kst(2026, 11, 4, 10), [assign({ status: "declined" })]),
    ];
    expect(averageAssignHours(r)).toEqual({ hours: 3, count: 2 });
    expect(averageAssignHours([])).toEqual({ hours: 0, count: 0 });
  });
});

describe("업무량", () => {
  const people = [{ id: "i1", name: "가" }, { id: "i2", name: "나" }, { id: "i3", name: "다" }];
  const rows = [
    req("a", kst(2026, 11, 4, 10), [assign()]),
    req("b", kst(2026, 11, 5, 10), [assign()]),
    req("c", kst(2026, 11, 5, 11), [assign({ interpreterId: "i2", status: "proposed" })]),
    req("nextweek", kst(2026, 11, 10, 10), [assign({ interpreterId: "i2" })]),
    req("dec", kst(2026, 11, 5, 11), [assign({ interpreterId: "i3", status: "declined" })]),
  ];
  it("이번 주(월~일) 많은 순, 0건 포함", () => {
    const res = workload(rows, people, now, "week");
    expect(res.list.map((x) => [x.name, x.count])).toEqual([["가", 2], ["나", 1], ["다", 0]]);
    expect(res.stats).toMatchObject({ max: 2, min: 0, gap: 2 });
  });
  it("전체 기간", () => {
    expect(workload(rows, people, now, "all").list.map((x) => x.count)).toEqual([2, 2, 0]);
  });
});

describe("확정 후 취소와 펑크", () => {
  it("확정됐던 배정 기준으로 따로 세고, 모집 전 거절은 빼요", () => {
    const res = cancelStats([
      req("a", now, [assign(), assign({ status: "declined", reasonCode: "distance" })]),
      req("b", now, [assign({ status: "withdrawn", reasonCode: "schedule_change" }), assign({ status: "no_show", reasonCode: "emergency" })]),
      req("c", now, [assign({ status: "applied" })]),
    ]);
    expect(res.withdrawn).toEqual({ count: 1, base: 3, rate: 33.3, reasons: [{ code: "schedule_change", label: "다른 일정", count: 1 }] });
    expect(res.noShow).toEqual({ count: 1, base: 3, rate: 33.3, reasons: [{ code: "emergency", label: "당일 긴급 상황", count: 1 }] });
  });

  it("배정이 없으면 0%", () => {
    expect(cancelStats([])).toMatchObject({ withdrawn: { rate: 0 }, noShow: { rate: 0 } });
  });
});

describe("모집·쏠림·신뢰도·보전", () => {
  it("지원 0명 비율: 마감된 모집 중 지원자가 없던 것", () => {
    const closed = now - HOUR;
    const res = zeroApplicantRate([
      req("a", now, [assign({ appliedAt: closed - 1 })], { recruitClosedAt: closed }),
      req("b", now, [], { recruitClosedAt: closed }),
      req("c", now, []), // 모집 안 함
    ]);
    expect(res).toEqual({ rate: 50, zero: 1, total: 2 });
  });

  it("상위 20%가 맡은 비율", () => {
    expect(topShare([10, 5, 3, 1, 1])).toEqual({ people: 1, of: 5, taken: 10, total: 20, rate: 50 });
    expect(topShare([2, 2, 2, 2, 2, 2]).people).toBe(2);
    expect(topShare([]).rate).toBe(0);
  });

  it("신뢰도 구간과 낮은 순", () => {
    const d = reliabilityDistribution([
      { id: "a", name: "가", score: 100 },
      { id: "b", name: "나", score: 77 },
      { id: "c", name: "다", score: 45 },
      { id: "d", name: "라", score: 90 },
    ]);
    expect(d.bands.map((b) => b.count)).toEqual([2, 1, 0, 1]);
    expect(d.lowest.map((p) => p.name)).toEqual(["다", "나", "라"]);
    expect(d.average).toBe(78);
  });

  it("병원 취소·환자 노쇼 보전 건수", () => {
    const c = (kind: "hospital_cancel" | "patient_no_show", pct: number) => req(kind + pct, now, [], { status: "cancelled", cancelKind: kind, compensationPct: pct });
    const res = compensationStats([c("patient_no_show", 100), c("hospital_cancel", 100), c("hospital_cancel", 50), c("hospital_cancel", 0), req("x", now)]);
    expect(res).toEqual({ hospitalCancel: 3, patientNoShow: 1, full: 2, half: 1, none: 1, total: 4 });
  });
});

describe("미배정으로 시작된 건의 시도", () => {
  const start = kst(2026, 11, 4, 10);
  const before = kst(2026, 11, 3, 9);

  it("미배정률과 같은 요청만 세고, 시도 많은 순으로 사유를 모아요", () => {
    const rows = [
      req("none", start, [], { label: "A · 필러" }),
      req("two", start, [assign({ status: "declined", reasonCode: "distance", confirmedAt: before }), assign({ status: "no_show", reasonCode: "illness", confirmedAt: before })]),
      req("one", start, [assign({ status: "declined", reasonCode: "personal", confirmedAt: before })]),
      req("assigned", start, [assign({ status: "declined", confirmedAt: before }), assign({ confirmedAt: before })]),
      req("future", kst(2026, 11, 7, 10), [assign({ status: "declined", confirmedAt: before })], { status: "unassigned" }),
    ];
    const res = missedAttempts(rows, now);
    expect(res.items.map((i) => [i.id, i.attempts])).toEqual([["two", 2], ["one", 1], ["none", 0]]);
    expect(res).toMatchObject({ none: 1, once: 1, many: 1 });
    expect(res.items[0]).toMatchObject({ declined: ["이동 거리"], noShow: ["건강 문제"] });
    expect(res.items[2].label).toBe("A · 필러");
    expect(res.items.length).toBe(unassignedRate(rows, now).missed);
  });

  it("시작 뒤에 한 시도는 세지 않아요", () => {
    const rows = [req("late", start, [assign({ status: "declined", confirmedAt: kst(2026, 11, 4, 11) })])];
    expect(missedAttempts(rows, now).items[0].attempts).toBe(0);
  });
});

describe("유입 경로", () => {
  it("경로별 요청 수와 누락률", () => {
    const res = bySource(
      [
        req("a", kst(2026, 11, 4, 10), [assign()]),
        req("b", kst(2026, 11, 4, 11), [], { source: "manual" }),
        req("c", kst(2026, 11, 4, 12), [assign()], { source: "manual" }),
        req("d", kst(2026, 11, 7, 12), [], { source: "manual", status: "unassigned" }),
      ],
      now
    );
    expect(res).toEqual([
      { source: "app", requests: 1, started: 1, missed: 0, rate: 0 },
      { source: "manual", requests: 3, started: 2, missed: 1, rate: 50 },
    ]);
  });
});

describe("개선 지표", () => {
  const base = {
    memo: null,
    resolutionNote: null,
    reportedAt: 1,
    resolvedAt: 2,
    exceptionCleared: false,
    source: "interpreter" as const,
  };
  const reply = (method: "as_is" | "edited" | "direct" | "no_draft") => ({ draftId: null, method, text: "x", at: 1, signalCleared: false });
  const rows = [
    { ...base, id: "a", type: "hospital_delay" as const, handling: "exception" as const, reply: reply("as_is") },
    { ...base, id: "b", type: "hospital_delay" as const, handling: "as_rule" as const, reply: reply("edited") },
    { ...base, id: "c", type: "hospital_delay" as const, handling: null, reply: reply("no_draft") },
    { ...base, id: "d", type: "late" as const, handling: "as_rule" as const, reply: reply("direct") },
    { ...base, id: "e", type: "schedule_change" as const, handling: null, reply: reply("as_is"), source: "hospital" as const },
  ];

  it("가이드북 해결 = 해결 ÷ (해결 + 실제 보고), 정확도 = 그대로 ÷ 초안 있던 답변, 초안 없음 = 없음 ÷ 답변", () => {
    expect(improvementMetrics(rows, 4)).toEqual({
      deflection: { count: 4, attempts: 8, rate: 50 },
      accuracy: { asIs: 2, withDraft: 4, rate: 50 },
      noDraft: { count: 1, replies: 5, rate: 20 },
    });
  });

  it("유형별 표는 개선 후보를 먼저 보여줘요", () => {
    const table = improvementTable(rows);
    expect(table[0]).toEqual({ type: "hospital_delay", handled: 2, exceptions: 1, edited: 1, noDraft: 1, total: 3, isCandidate: true });
    expect(table.find((r) => r.type === "late")).toMatchObject({ handled: 1, total: 0, isCandidate: false });
  });
});

describe("시드 데이터", () => {
  it("데모 시작 시점 지표가 말이 됨", () => {
    const seed = generateSeedData();
    const rows: MetricRequest[] = seed.requests.map((r) => ({
      id: r.id,
      status: r.status,
      startsAt: Date.parse(r.starts_at),
      receivedAt: Date.parse(r.received_at),
      source: r.source,
      assignments: seed.assignments
        .filter((a) => a.request_id === r.id)
        .map((a) => ({
          status: a.status,
          reasonCode: a.reason_code,
          confirmedAt: Date.parse(a.confirmed_at),
          interpreterId: a.interpreter_id,
          appliedAt: a.applied_at ? Date.parse(a.applied_at) : null,
        })),
      recruitClosedAt: r.recruit_closed_at ? Date.parse(r.recruit_closed_at) : null,
      cancelKind: r.cancel_kind ?? null,
      compensationPct: r.compensation_pct ?? null,
    }));
    const start = kst(2026, 11, 5, 9);
    const u = unassignedRate(rows, start);
    expect(u.total).toBeGreaterThan(25);
    expect(u.rate).toBeGreaterThan(0);
    expect(u.rate).toBeLessThan(40);
    expect(averageAssignHours(rows).hours).toBeGreaterThan(0);
    expect(averageAssignHours(rows).hours).toBeLessThan(14 * 24);
    expect(cancelStats(rows).withdrawn.reasons.length).toBeGreaterThan(1);
    expect(cancelStats(rows).noShow.reasons.length).toBeGreaterThan(1);
    const zero = zeroApplicantRate(rows);
    expect(zero.total).toBeGreaterThan(50);
    expect(zero.zero).toBeGreaterThan(0);
    const comp = compensationStats(rows);
    expect(comp.hospitalCancel).toBeGreaterThan(0);
    expect(comp.patientNoShow).toBeGreaterThan(0);
    expect(comp.full + comp.half + comp.none).toBe(comp.total);
    const missed = missedAttempts(rows, start);
    expect(missed.items.length).toBe(u.missed);
    expect(missed.none).toBeGreaterThan(0);
    expect(missed.many).toBeGreaterThan(0);
    expect(HOUR).toBe(3_600_000);
  });
});

import { describe, expect, it } from "vitest";
import { MANUAL_SECTIONS, TICKET_TYPE_LABELS, PLAYBOOKS, manualSectionFor } from "./playbook";
import { filterTickets, improvementStats, signalSummary, sortTickets, type SignalTicket, type TicketFilterRow } from "./logic";

function t(id: string, over: Partial<TicketFilterRow> = {}): TicketFilterRow {
  return {
    id,
    source: "interpreter",
    type: "late",
    urgency: "normal",
    status: "open",
    handling: null,
    resolutionNote: null,
    reportedAt: 100,
    resolvedAt: null,
    ...over,
  };
}

describe("문의·이슈함 필터", () => {
  const rows = [
    t("open-h", { source: "hospital" }),
    t("doing-i", { status: "in_progress" }),
    t("done-i", { status: "resolved", handling: "as_rule" }),
    t("sys", { source: "system" }),
  ];
  const ids = (r: TicketFilterRow[]) => r.map((x) => x.id);

  it("처리 필요(기본)는 완료를 뺌", () => {
    expect(ids(filterTickets(rows, "active", "all"))).toEqual(["open-h", "doing-i", "sys"]);
  });
  it("상태별", () => {
    expect(ids(filterTickets(rows, "resolved", "all"))).toEqual(["done-i"]);
    expect(ids(filterTickets(rows, "in_progress", "all"))).toEqual(["doing-i"]);
    expect(filterTickets(rows, "all", "all")).toHaveLength(4);
  });
  it("출처별: 시스템 자동 이슈는 통역사 쪽", () => {
    expect(ids(filterTickets(rows, "all", "hospital"))).toEqual(["open-h"]);
    expect(ids(filterTickets(rows, "all", "interpreter"))).toEqual(["doing-i", "done-i", "sys"]);
  });
});

describe("문의·이슈함 정렬", () => {
  it("처리 안 된 것 → 긴급 → 최신, 완료는 맨 뒤 최근 처리순", () => {
    const sorted = sortTickets([
      t("old", { reportedAt: 1 }),
      t("done-old", { status: "resolved", handling: "as_rule", resolvedAt: 5 }),
      t("urgent", { urgency: "urgent", reportedAt: 0 }),
      t("new", { reportedAt: 9 }),
      t("done-new", { status: "resolved", handling: "as_rule", resolvedAt: 50 }),
    ]);
    expect(sorted.map((x) => x.id)).toEqual(["urgent", "new", "old", "done-new", "done-old"]);
  });
});

describe("개선 후보", () => {
  const row = (id: string, over: Partial<SignalTicket> = {}): SignalTicket => ({
    id,
    type: "hospital_delay",
    memo: `문의 ${id}`,
    handling: null,
    resolutionNote: null,
    reportedAt: 1,
    resolvedAt: null,
    exceptionCleared: false,
    reply: null,
    ...over,
  });
  const reply = (method: "as_is" | "edited" | "direct" | "no_draft", at: number, signalCleared = false) => ({
    draftId: null,
    method,
    text: "답변",
    at,
    signalCleared,
  });
  const ex = (id: string, at: number, note = "사유") => row(id, { handling: "exception", resolutionNote: note, resolvedAt: at });

  it("합쳐서 2회는 아직 아니고, 3회부터 후보", () => {
    const two = improvementStats([ex("a", 1), row("b", { reply: reply("edited", 2) })]);
    expect(two[0]).toMatchObject({ total: 2, isCandidate: false });
    const three = improvementStats([ex("a", 1), row("b", { reply: reply("edited", 2) }), row("c", { reply: reply("no_draft", 3) })]);
    expect(three[0]).toMatchObject({ exceptions: 1, edited: 1, noDraft: 1, total: 3, isCandidate: true });
  });

  it("그대로 보내기와 직접 답변은 신호가 아님", () => {
    expect(improvementStats([row("a", { reply: reply("as_is", 1) }), row("b", { reply: reply("direct", 2) })])).toEqual([]);
  });

  it("유형이 다르면 따로 세요", () => {
    const res = improvementStats([ex("a", 1), ex("b", 2), row("c", { type: "late", handling: "exception", resolvedAt: 3 })]);
    expect(res.every((s) => !s.isCandidate)).toBe(true);
  });

  it("한 문의에서 예외와 초안 수정이 함께 나면 둘 다 세요", () => {
    const res = improvementStats([row("a", { handling: "exception", resolutionNote: "사유", resolvedAt: 5, reply: reply("edited", 3) })]);
    expect(res[0].signals.map((s) => s.kind)).toEqual(["edited", "exception"]);
  });

  it("신호는 시간순이고, 내용을 함께 모아요", () => {
    const res = improvementStats([ex("b", 9, "둘째"), row("a", { reply: reply("edited", 2) }), ex("c", 5, "첫째")]);
    expect(res[0].signals.map((s) => s.ticketId)).toEqual(["a", "c", "b"]);
    expect(res[0].signals[1]).toMatchObject({ note: "첫째", memo: "문의 c" });
    expect(res[0].signals[0]).toMatchObject({ sentText: "답변" });
  });

  it("개선을 반영하면 0으로 돌아가고, 그 뒤 신호만 다시 세요", () => {
    const cleared = [
      row("a", { handling: "exception", resolvedAt: 1, exceptionCleared: true }),
      row("b", { reply: reply("edited", 2, true) }),
    ];
    expect(improvementStats(cleared)).toEqual([]);
    expect(improvementStats([...cleared, row("c", { reply: reply("no_draft", 3) })])[0]).toMatchObject({ total: 1, isCandidate: false });
  });

  it("배너 문구", () => {
    expect(signalSummary({ exceptions: 2, edited: 1, noDraft: 0 })).toBe("예외 2 · 초안 수정 1");
    expect(signalSummary({ exceptions: 0, edited: 0, noDraft: 3 })).toBe("초안 없음 3");
  });
});

describe("플레이북", () => {
  it("모든 유형에 플레이북과 이름이 있음", () => {
    for (const type of Object.keys(TICKET_TYPE_LABELS) as (keyof typeof TICKET_TYPE_LABELS)[]) {
      expect(PLAYBOOKS[type].checklist.length).toBeGreaterThan(0);
      expect(PLAYBOOKS[type].rule).toBeTruthy();
    }
  });
  it("모든 유형이 매뉴얼 구역 하나로 연결됨, 병원 문의 두 유형은 같은 구역", () => {
    const covered = MANUAL_SECTIONS.flatMap((s) => [...s.types]);
    expect([...covered].sort()).toEqual(Object.keys(TICKET_TYPE_LABELS).sort());
    expect(manualSectionFor("late")).toBe("late");
    expect(manualSectionFor("schedule_change")).toBe("hospital");
    expect(manualSectionFor("interpreter_request")).toBe("hospital");
  });
  it("의료 용어 규정은 예외 없음", () => {
    expect(PLAYBOOKS.terminology.exceptionExamples).toBeNull();
  });
});

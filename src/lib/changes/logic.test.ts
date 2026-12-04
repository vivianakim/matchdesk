import { describe, expect, it } from "vitest";
import { currentDocText } from "@/lib/docs/current";
import { PLAYBOOKS } from "@/lib/tickets/playbook";
import { DAY } from "@/lib/time";
import { ackStats, changeSummary, isScheduled, wordDiff, type PolicyChange } from "./logic";

const change = (over: Partial<PolicyChange> = {}): PolicyChange => ({
  id: "c",
  source: "policy",
  ticketType: null,
  reason: "이유",
  summary: "요약",
  effectiveAt: 0,
  notify: true,
  audienceKind: "all",
  audienceValue: null,
  items: [],
  registeredAt: 10 * DAY,
  renotifiedAt: null,
  acks: [],
  ...over,
});
const ack = (id: string, ackedAt: number | null) => ({ interpreterId: id, name: id, ackedAt });

describe("변경 공지 확인 현황", () => {
  it("확인률과 미확인자", () => {
    const s = ackStats(change({ acks: [ack("a", 1), ack("b", null), ack("c", 2), ack("d", 3), ack("e", 4)] }));
    expect(s).toMatchObject({ total: 5, acked: 4, rate: 80 });
    expect(s!.pending.map((p) => p.interpreterId)).toEqual(["b"]);
  });

  it("알림을 보내지 않았으면 확인 현황이 없어요", () => {
    expect(ackStats(change({ notify: false }))).toBeNull();
  });

  it("시행 시각이 지금보다 뒤면 시행 예정", () => {
    expect(isScheduled(change({ effectiveAt: 100 }), 50)).toBe(true);
    expect(isScheduled(change({ effectiveAt: 100 }), 100)).toBe(false);
  });
});

describe("대시보드 변화 반영", () => {
  const now = 40 * DAY;
  it("최근 30일 건수를 출처별로, 확인률은 알림 보낸 변경만 평균", () => {
    const res = changeSummary(
      [
        change({ registeredAt: now - DAY, acks: [ack("a", 1), ack("b", null)] }),
        change({ registeredAt: now - 2 * DAY, source: "field", acks: [ack("a", 1)] }),
        change({ registeredAt: now - 3 * DAY, notify: false }),
        change({ registeredAt: now - 31 * DAY }),
      ],
      now
    );
    expect(res).toEqual({ policy: 2, field: 1, notified: 2, averageRate: 75 });
  });

  it("알림 보낸 변경이 없으면 평균 확인률 없음", () => {
    expect(changeSummary([], now).averageRate).toBeNull();
  });
});

describe("바뀐 문장만 강조", () => {
  it("추가된 단어만 add, 지운 단어만 del", () => {
    const d = wordDiff("시작 24시간 전까지 접수한다.", "시작 12시간 전까지 접수한다.");
    expect(d.before.filter((p) => p.type === "del").map((p) => p.text)).toEqual(["24시간"]);
    expect(d.after.filter((p) => p.type === "add").map((p) => p.text)).toEqual(["12시간"]);
    expect(d.after.map((p) => p.text).join("")).toBe("시작 12시간 전까지 접수한다.");
    expect(d.before.map((p) => p.text).join("")).toBe("시작 24시간 전까지 접수한다.");
  });

  it("문장을 덧붙이면 뒷부분만 add", () => {
    const d = wordDiff("원칙이다.", "원칙이다.\n30분을 넘기면 알린다.");
    expect(d.before.every((p) => p.type === "same")).toBe(true);
    expect(d.after.at(-1)).toMatchObject({ type: "add" });
  });
});

describe("변경 전 내용", () => {
  it("규정, 템플릿, 가이드북 항목의 지금 내용을 돌려줘요", () => {
    expect(currentDocText("manual", "late", [])).toEqual({ title: PLAYBOOKS.late.title, body: PLAYBOOKS.late.rule });
    expect(currentDocText("manual", "late", [{ doc: "manual", key: "late", title: null, body: "새 규정", issueTypes: [] }])?.body).toBe("새 규정");
    expect(currentDocText("template", "late-noted", [])?.title).toBe("지각 접수 (30분 미만)");
    expect(currentDocText("guide", "faq-checkin", [])?.body).toContain("1시간");
    expect(currentDocText("guide", "nope", [])).toBeNull();
  });
});

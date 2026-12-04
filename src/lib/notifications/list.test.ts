import { describe, expect, it } from "vitest";
import { applyNotificationUpdate, readIds } from "./list";
import type { NotificationRow } from "./messages";

const row = (id: string, created: string, extra: Partial<NotificationRow> = {}): NotificationRow => ({
  id,
  kind: "new_request",
  severity: "info",
  audience: "operator",
  request_id: null,
  assignment_id: null,
  interpreter_id: null,
  params: {},
  demo_at: created,
  read_at: null,
  dismissed_at: null,
  created_at: created,
  ...extra,
});

const list = [row("c", "2026-11-05T03:00:00Z"), row("b", "2026-11-05T02:00:00Z", { read_at: "x" }), row("a", "2026-11-05T01:00:00Z")];

describe("알림 지우기·되돌리기", () => {
  it("지운 알림은 목록에서 빠짐", () => {
    expect(applyNotificationUpdate(list, { ...list[1], dismissed_at: "2026-11-05T04:00:00Z" }).map((n) => n.id)).toEqual(["c", "a"]);
  });
  it("되돌린 알림은 최신순 제자리로", () => {
    const after = applyNotificationUpdate([list[0], list[2]], list[1]);
    expect(after.map((n) => n.id)).toEqual(["c", "b", "a"]);
  });
  it("그냥 바뀐 알림(읽음 등)은 그 자리에서 갱신", () => {
    const after = applyNotificationUpdate(list, { ...list[0], read_at: "y" });
    expect(after[0].read_at).toBe("y");
    expect(after).toHaveLength(3);
  });
  it("읽은 알림 지우기 대상은 읽은 것만", () => {
    expect(readIds(list)).toEqual(["b"]);
  });
});

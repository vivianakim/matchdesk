import { describe, expect, it } from "vitest";
import { HOUR } from "@/lib/time";
import { reconfirmState, reconfirmTimes } from "./reconfirm";

// 11/6(금) 10:00 KST 시작 → 확인 요청 11/5 18:00, 운영자 알림 11/5 21:00
const start = Date.parse("2026-11-06T01:00:00Z");
const ask = Date.parse("2026-11-05T09:00:00Z");

describe("전날 일정 확인", () => {
  it("전날 18시·21시 기준", () => {
    expect(reconfirmTimes(start)).toEqual({ askAt: ask, missingAt: ask + 3 * HOUR });
  });
  it("요청 전 / 요청 중 / 기한 넘김 / 확인함", () => {
    const a = { startsAt: start, confirmedAt: ask - 24 * HOUR, reconfirmedAt: null };
    expect(reconfirmState(a, ask - HOUR)).toBe("upcoming");
    expect(reconfirmState(a, ask + HOUR)).toBe("asked");
    expect(reconfirmState(a, ask + 4 * HOUR)).toBe("missing");
    expect(reconfirmState({ ...a, reconfirmedAt: ask + HOUR }, ask + 4 * HOUR)).toBe("done");
  });
  it("전날 18시 이후 확정이면 확인이 필요 없어요", () => {
    expect(reconfirmState({ startsAt: start, confirmedAt: ask + HOUR, reconfirmedAt: null }, ask + 2 * HOUR)).toBe("not_needed");
  });
});

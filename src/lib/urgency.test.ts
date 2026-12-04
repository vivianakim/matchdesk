import { describe, expect, it } from "vitest";
import { formatTimeLeft, urgencyOf } from "./urgency";
import { kst } from "./time";

const now = kst(2026, 11, 5, 9, 0);
const at = (hoursLater: number) => now + hoursLater * 3_600_000;

describe("긴급도 (데모 시계 기준)", () => {
  it("24시간 이내 빨강, 72시간 이내 주황, 그 이후 여유", () => {
    expect(urgencyOf(at(1), now)).toBe("urgent");
    expect(urgencyOf(at(24), now)).toBe("urgent");
    expect(urgencyOf(at(24.1), now)).toBe("caution");
    expect(urgencyOf(at(72), now)).toBe("caution");
    expect(urgencyOf(at(72.1), now)).toBe("idle");
  });

  it("시작 시각이 지나면 overdue", () => {
    expect(urgencyOf(at(0), now)).toBe("overdue");
    expect(urgencyOf(at(-2), now)).toBe("overdue");
  });

  it("빨리감기로 데모 시각이 바뀌면 긴급도도 바뀜", () => {
    const start = at(50);
    expect(urgencyOf(start, now)).toBe("caution");
    expect(urgencyOf(start, now + 30 * 3_600_000)).toBe("urgent");
  });

  it("남은 시간 문구", () => {
    expect(formatTimeLeft(at(0.5), now)).toBe("30분 남음");
    expect(formatTimeLeft(at(18), now)).toBe("18시간 남음");
    expect(formatTimeLeft(at(80), now)).toBe("3일 남음");
    expect(formatTimeLeft(at(-2), now)).toBe("2시간 지남");
  });
});

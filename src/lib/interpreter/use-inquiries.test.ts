import { describe, expect, it } from "vitest";
import { inquiryStatus } from "./use-inquiries";

describe("문의 내역 상태", () => {
  it("답변이 있으면 처리 단계와 상관없이 답변 완료", () => {
    expect(inquiryStatus("in_progress", true)).toBe("answered");
    expect(inquiryStatus("resolved", true)).toBe("answered");
  });

  it("답변 없이 끝났으면 처리 완료, 나머지는 확인 중", () => {
    expect(inquiryStatus("resolved", false)).toBe("resolved");
    expect(inquiryStatus("open", false)).toBe("waiting");
    expect(inquiryStatus("in_progress", false)).toBe("waiting");
  });
});

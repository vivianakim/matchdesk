import { describe, expect, it } from "vitest";
import { changedLines, splitSentences } from "./logic";

describe("바뀐 문장만 뽑기", () => {
  it("문장 나누기", () => {
    expect(splitSentences("첫 문장이에요. 둘째예요?\n셋째 줄")).toEqual(["첫 문장이에요.", "둘째예요?", "셋째 줄"]);
  });
  it("새 문장이 들어오면 추가로, 나머지는 바뀌지 않은 문장 수로", () => {
    const r = changedLines("의료진에게 연결해 주세요. 중립을 지켜 주세요.", "의료진에게 연결해 주세요. 후기에 직접 답하지 마세요. 중립을 지켜 주세요.");
    expect(r.unchanged).toBe(2);
    expect(r.lines).toEqual([{ kind: "added", text: "후기에 직접 답하지 마세요." }]);
  });
  it("같은 자리의 문장이 바뀌면 짝지어 단어 단위로 비교", () => {
    const r = changedLines("15분 이상 지각하면 경고해요. 끝.", "10분 이상 지각하면 경고해요. 끝.");
    expect(r.unchanged).toBe(1);
    expect(r.lines).toHaveLength(1);
    const line = r.lines[0];
    expect(line.kind).toBe("changed");
    if (line.kind === "changed") {
      expect(line.before.filter((p) => p.type === "del").map((p) => p.text)).toEqual(["15분"]);
      expect(line.after.filter((p) => p.type === "add").map((p) => p.text)).toEqual(["10분"]);
    }
  });
  it("빠진 문장", () => {
    const r = changedLines("가. 나. 다.", "가. 다.");
    expect(r.lines).toEqual([{ kind: "removed", text: "나." }]);
    expect(r.unchanged).toBe(2);
  });
  it("완전히 새 항목", () => {
    const r = changedLines("", "새 항목이에요.");
    expect(r.lines).toEqual([{ kind: "added", text: "새 항목이에요." }]);
  });
});

import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, validateAlerts, validateGradeRatios, validateWeights, weightSum } from "./settings";

describe("가중치 검사", () => {
  const w = DEFAULT_SETTINGS.weights;
  it("기본값은 합계 100", () => {
    expect(weightSum(w)).toBe(100);
    expect(validateWeights(w)).toBeNull();
  });
  it("합계가 100이 아니면 현재 합계를 알려줌", () => {
    expect(validateWeights({ ...w, rating: 20 })).toBe("가중치 합계가 100이어야 해요 (지금 115)");
  });
  it("음수·소수는 안 됨, 0은 됨", () => {
    expect(validateWeights({ ...w, rating: -10, workload: 40 })).toMatch("0 이상의 정수");
    expect(validateWeights({ ...w, rating: 10.5, workload: 19.5 })).toMatch("0 이상의 정수");
    expect(validateWeights({ ...w, rating: 0, workload: 25 })).toBeNull();
  });
});

describe("등급 비율 검사", () => {
  it("기본값은 통과, 순서가 뒤집히거나 범위를 넘으면 안 됨", () => {
    expect(validateGradeRatios({ S: 100, A: 75, B: 50, C: 25 })).toBeNull();
    expect(validateGradeRatios({ S: 100, A: 40, B: 50, C: 25 })).toMatch("S ≥ A ≥ B ≥ C");
    expect(validateGradeRatios({ S: 120, A: 75, B: 50, C: 25 })).toMatch("0~100");
  });
});

describe("알림 기준 검사", () => {
  it("정상", () => {
    expect(validateAlerts([72, 24, 6], 30)).toBeNull();
    expect(validateAlerts([48, 12, 3], 60)).toBeNull();
  });
  it("단계 순서", () => {
    expect(validateAlerts([24, 72, 6], 30)).toMatch("순서");
    expect(validateAlerts([24, 24, 6], 30)).toMatch("순서");
  });
  it("범위", () => {
    expect(validateAlerts([72, 24, 0], 30)).toMatch("1~336");
    expect(validateAlerts([400, 24, 6], 30)).toMatch("1~336");
    expect(validateAlerts([72, 24, 6], 2)).toMatch("5~180");
    expect(validateAlerts([72, 24, 6], 200)).toMatch("5~180");
  });
});

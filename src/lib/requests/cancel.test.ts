import { describe, expect, it } from "vitest";
import { kst } from "@/lib/time";
import { canMarkPatientNoShow, compensationPct, compensationRule, validateCompensationRatios } from "./cancel";

const start = kst(2026, 11, 9, 14, 0);

describe("병원 취소·환자 노쇼 보전", () => {
  it("시작일 당일 취소는 100%", () => {
    expect(compensationPct("hospital_cancel", start, kst(2026, 11, 9, 0, 5), true)).toBe(100);
  });
  it("전날 취소는 50% (전날 밤 늦게라도)", () => {
    expect(compensationPct("hospital_cancel", start, kst(2026, 11, 8, 23, 50), true)).toBe(50);
    expect(compensationPct("hospital_cancel", start, kst(2026, 11, 8, 0, 0), true)).toBe(50);
  });
  it("이틀 전 이상은 0%", () => {
    expect(compensationPct("hospital_cancel", start, kst(2026, 11, 7, 23, 59), true)).toBe(0);
  });
  it("환자 노쇼는 100%", () => {
    expect(compensationPct("patient_no_show", start, kst(2026, 11, 9, 14, 20), true)).toBe(100);
  });
  it("확정된 통역사가 없으면 0%", () => {
    expect(compensationPct("hospital_cancel", start, kst(2026, 11, 9, 9), false)).toBe(0);
    expect(compensationRule("hospital_cancel", start, kst(2026, 11, 9, 9), false)).toContain("없어");
  });
  it("설정한 비율을 따라요", () => {
    const ratios = { noShow: 80, sameDay: 90, dayBefore: 30, earlier: 10 };
    expect(compensationPct("patient_no_show", start, kst(2026, 11, 9, 14, 20), true, ratios)).toBe(80);
    expect(compensationPct("hospital_cancel", start, kst(2026, 11, 9, 9), true, ratios)).toBe(90);
    expect(compensationPct("hospital_cancel", start, kst(2026, 11, 8, 9), true, ratios)).toBe(30);
    expect(compensationPct("hospital_cancel", start, kst(2026, 11, 5, 9), true, ratios)).toBe(10);
    expect(compensationRule("hospital_cancel", start, kst(2026, 11, 8, 9), true, ratios)).toContain("30%");
  });
  it("보전 비율은 0~100, 당일 ≥ 전날 ≥ 그보다 전", () => {
    expect(validateCompensationRatios({ noShow: 100, sameDay: 100, dayBefore: 50, earlier: 0 })).toBeNull();
    expect(validateCompensationRatios({ noShow: 120, sameDay: 100, dayBefore: 50, earlier: 0 })).not.toBeNull();
    expect(validateCompensationRatios({ noShow: 100, sameDay: 40, dayBefore: 50, earlier: 0 })).not.toBeNull();
  });
  it("환자 노쇼는 시작 1시간 전부터", () => {
    expect(canMarkPatientNoShow(start, kst(2026, 11, 9, 12, 59))).toBe(false);
    expect(canMarkPatientNoShow(start, kst(2026, 11, 9, 13, 0))).toBe(true);
  });
});

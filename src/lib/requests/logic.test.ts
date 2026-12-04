import { describe, expect, it } from "vitest";
import { generateSeedData } from "@/lib/seed/generate";
import { createRng } from "@/lib/seed/random";
import { kst, kstMinutes, kstWeekday, MINUTE } from "@/lib/time";
import { parseKstInput, pickVirtualRequest, toKstInput, validateDuration, validateNewRequest, type RequestCatalog } from "./logic";

const now = kst(2026, 11, 5, 9);
const seed = generateSeedData();
const catalog: RequestCatalog = {
  hospitals: seed.hospitals,
  offered: seed.hospital_subcategories,
  procedures: seed.procedure_types,
};

describe("앱 예약 가상 요청", () => {
  const picks = Array.from({ length: 300 }, (_, i) => pickVirtualRequest(createRng(i + 1), catalog, now));

  it("그 병원이 하는 시술만", () => {
    const offered = new Set(catalog.offered.map((o) => `${o.hospital_id}:${o.subcategory_id}`));
    for (const r of picks) {
      const p = catalog.procedures.find((x) => x.id === r.procedureTypeId)!;
      expect(offered.has(`${r.hospitalId}:${p.subcategory_id}`)).toBe(true);
    }
  });

  it("시작은 데모 시각 뒤, 진료 시간 안, 일요일 아님", () => {
    for (const r of picks) {
      expect(r.startsAt).toBeGreaterThan(now);
      expect(kstWeekday(r.startsAt)).not.toBe(0);
      const s = kstMinutes(r.startsAt);
      expect(s).toBeGreaterThanOrEqual(600);
      expect(s).toBeLessThanOrEqual(17 * 60 + 30);
      expect(kstMinutes(r.startsAt + r.durationMinutes * MINUTE)).toBeLessThanOrEqual(19 * 60 + 30);
    }
  });

  it("같은 시드면 같은 결과, 언어 4개가 모두 나옴", () => {
    expect(pickVirtualRequest(createRng(7), catalog, now)).toEqual(pickVirtualRequest(createRng(7), catalog, now));
    expect(new Set(picks.map((r) => r.language)).size).toBe(4);
  });
});

describe("입력값 검사", () => {
  const ok = { hospitalId: "h", procedureTypeId: "p", startsAt: kst(2026, 11, 6, 14), durationMinutes: 60, patientNationality: "JP" };
  it("정상", () => expect(validateNewRequest(ok, now)).toBeNull());
  it("필수 값", () => {
    expect(validateNewRequest({ ...ok, hospitalId: "" }, now)).toMatch("병원");
    expect(validateNewRequest({ ...ok, procedureTypeId: "" }, now)).toMatch("시술");
    expect(validateNewRequest({ ...ok, startsAt: null }, now)).toMatch("시작 일시");
  });
  it("과거 시작은 안 됨 (데모 시각 기준)", () => {
    expect(validateNewRequest({ ...ok, startsAt: kst(2026, 11, 5, 8) }, now)).toMatch("데모 시각보다 뒤");
    expect(validateNewRequest({ ...ok, startsAt: now }, now)).toMatch("데모 시각보다 뒤");
  });
  it("소요시간 범위와 국적 형식", () => {
    expect(validateDuration(10)).toBeNull();
    expect(validateDuration(720)).toBeNull();
    expect(validateDuration(9)).toMatch("10~720");
    expect(validateDuration(721)).toMatch("10~720");
    expect(validateDuration(30.5)).toMatch("10~720");
    expect(validateNewRequest({ ...ok, patientNationality: "japan" }, now)).toMatch("두 글자");
  });
});

describe("일시 입력 변환 (서울 시간)", () => {
  it("입력창 값 ↔ epoch", () => {
    expect(parseKstInput("2026-11-06T14:00")).toBe(kst(2026, 11, 6, 14));
    expect(toKstInput(kst(2026, 11, 6, 14))).toBe("2026-11-06T14:00");
    expect(parseKstInput("")).toBeNull();
    expect(parseKstInput("nonsense")).toBeNull();
  });
});

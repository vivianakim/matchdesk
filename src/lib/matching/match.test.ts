import { describe, expect, it } from "vitest";
import type { Hospital, InterpretationRequest, Interpreter, ProcedureType, ProcedureSubcategoryId } from "@/lib/db/types";
import { kst } from "@/lib/time";
import { describeRelaxed, recommend, SCORING } from "./match";
import { DEFAULT_WEIGHTS, type Booking, type MatchingInput } from "./types";

// ─────────────────────────────────────────────
// 작은 가상 세계: 병원 2곳(신사동, 명동), 목요일 14:00 보톡스 요청
// ─────────────────────────────────────────────
const SINSA: Hospital = {
  id: "h-sinsa", name: "A성형외과", district: "강남구", neighborhood: "신사동",
  lat: 37.5207, lng: 127.023, hospital_type: "plastic", guide_url: null, phone: null,
};
const MYEONGDONG: Hospital = {
  id: "h-myeong", name: "H피부과", district: "중구", neighborhood: "명동",
  lat: 37.5636, lng: 126.985, hospital_type: "dermatology", guide_url: null, phone: null,
};
const hospitalsById = new Map([SINSA, MYEONGDONG].map((h) => [h.id, h]));

const BOTOX: ProcedureType = { id: "p-botox", name: "보톡스", name_en: "Botox", subcategory_id: "petit", default_minutes: 30, is_surgery: false };
const NOSE: ProcedureType = { id: "p-nose", name: "코 성형", name_en: "Rhinoplasty", subcategory_id: "nose", default_minutes: 180, is_surgery: true };

const THU = kst(2026, 11, 5, 14, 0); // 2026-11-05 목 14:00

function interp(id: string, over: Partial<Interpreter> = {}): Interpreter {
  return {
    id,
    name: id,
    languages: [{ language: "ja", grade: "A" }],
    availability: [{ weekday: 4, start: "09:00", end: "19:00" }], // 목요일
    home_area: "강남구",
    home_lat: 37.5207,
    home_lng: 127.023, // 신사동과 같은 위치
    rating: 4.0,
    feedback_summary: null,
    phone: null,
    ...over,
  };
}

function req(over: Partial<InterpretationRequest> = {}): InterpretationRequest {
  return {
    id: "r-1",
    hospital_id: SINSA.id,
    procedure_type_id: BOTOX.id,
    starts_at: new Date(THU).toISOString(),
    duration_minutes: 30,
    language: "ja",
    patient_nationality: "JP",
    is_first_visit: false,
    special_tags: [],
    notes: null,
    source: "app",
    status: "unassigned",
    received_at: new Date(THU - 86_400_000).toISOString(),
    ...over,
  };
}

function input(over: Partial<MatchingInput> & { interpreters: Interpreter[] }): MatchingInput {
  return {
    request: req(),
    procedure: BOTOX,
    hospital: SINSA,
    hospitalsById,
    bookings: [],
    visitCounts: new Map(),
    experienceCounts: new Map(),
    specialties: new Map(),
    ...over,
  };
}

const booking = (interpreterId: string, hospitalId: string, startH: number, startM: number, minutes: number, requestId = `b-${interpreterId}-${startH}${startM}`): Booking => ({
  requestId,
  interpreterId,
  hospitalId,
  start: kst(2026, 11, 5, startH, startM),
  end: kst(2026, 11, 5, startH, startM) + minutes * 60_000,
});

const ids = (r: ReturnType<typeof recommend>) => r.candidates.map((c) => c.interpreter.id);

// ─────────────────────────────────────────────
describe("1. 하드 필터", () => {
  it("언어가 다르면 제외", () => {
    const r = recommend(input({ interpreters: [interp("ja"), interp("en", { languages: [{ language: "en", grade: "S" }] })] }));
    expect(ids(r)).toEqual(["ja"]);
    expect(r.excludedCounts.language).toBe(1);
  });

  it("그 요일·시간에 근무하지 않으면 제외 (통역이 근무 시간 안에 다 들어가야 함)", () => {
    const r = recommend(
      input({
        interpreters: [
          interp("ok"),
          interp("monday", { availability: [{ weekday: 1, start: "09:00", end: "19:00" }] }),
          interp("ends1410", { availability: [{ weekday: 4, start: "09:00", end: "14:10" }] }),
        ],
      })
    );
    expect(ids(r)).toEqual(["ok"]);
    expect(r.excludedCounts.availability).toBe(2);
  });

  it("기존 배정과 시간이 겹치면 제외", () => {
    const r = recommend(input({ interpreters: [interp("busy"), interp("free")], bookings: [booking("busy", SINSA.id, 13, 30, 60)] }));
    expect(ids(r)).toEqual(["free"]);
    expect(r.excludedCounts.overlap).toBe(1);
  });

  it("직전 배정 병원에서 이동 시간이 부족하면 제외, 같은 병원이면 15분이면 충분", () => {
    // 명동 → 신사동 약 5.8km: 필요 20 + 23 = 43분
    const r = recommend(
      input({
        interpreters: [interp("far"), interp("same"), interp("enough")],
        bookings: [
          booking("far", MYEONGDONG.id, 13, 0, 40), // 13:40 종료, 여유 20분 < 43분
          booking("same", SINSA.id, 13, 0, 45), // 13:45 종료, 같은 병원 여유 15분
          booking("enough", MYEONGDONG.id, 12, 0, 60), // 13:00 종료, 여유 60분
        ],
      })
    );
    expect(ids(r).sort()).toEqual(["enough", "same"]);
    expect(r.excludedCounts.travel).toBe(1);
  });

  it("다음 배정까지 이동 시간도 확인", () => {
    const r = recommend(input({ interpreters: [interp("next")], bookings: [booking("next", MYEONGDONG.id, 14, 50, 30)] }));
    // 14:30 종료 → 14:50 명동 시작: 여유 20분 < 필요 43분
    expect(r.excludedCounts.travel).toBe(1);
  });

  it("이 요청 자신의 배정은 일정 겹침으로 보지 않음 (재배정 시)", () => {
    const r = recommend(input({ interpreters: [interp("me")], bookings: [booking("me", SINSA.id, 14, 0, 30, "r-1")] }));
    expect(ids(r)).toEqual(["me"]);
  });

  it("거절·펑크한 통역사는 다시 추천하지 않음", () => {
    const r = recommend(input({ interpreters: [interp("declined"), interp("other")], excludeInterpreterIds: new Set(["declined"]) }));
    expect(ids(r)).toEqual(["other"]);
    expect(r.excludedCounts.excluded).toBe(1);
  });
});

describe("2. 특별 규칙", () => {
  it("수술 시술은 S·A 등급만 후보", () => {
    const people = [
      interp("S", { languages: [{ language: "ja", grade: "S" }] }),
      interp("A", { languages: [{ language: "ja", grade: "A" }] }),
      interp("B", { languages: [{ language: "ja", grade: "B" }] }),
    ];
    const r = recommend(input({ interpreters: people, procedure: NOSE, request: req({ procedure_type_id: NOSE.id, duration_minutes: 180 }) }));
    expect(ids(r)).toEqual(["S", "A"]);
    expect(r.excludedCounts.grade).toBe(1);
  });

  it("비수술(보톡스)은 등급 제한 없음", () => {
    const r = recommend(input({ interpreters: [interp("C", { languages: [{ language: "ja", grade: "C" }] })] }));
    expect(ids(r)).toEqual(["C"]);
  });

  it("환자가 이 병원 첫 방문이면 이 병원 방문 경험자에게 가점", () => {
    const visits = new Map([["veteran:h-sinsa", 2]]);
    const people = [interp("veteran"), interp("newbie")];
    const first = recommend(input({ interpreters: people, visitCounts: visits, request: req({ is_first_visit: true }) }));
    const repeat = recommend(input({ interpreters: people, visitCounts: visits, request: req({ is_first_visit: false }) }));
    const vFirst = first.candidates.find((c) => c.interpreter.id === "veteran")!;
    const vRepeat = repeat.candidates.find((c) => c.interpreter.id === "veteran")!;
    expect(vFirst.breakdown.firstVisitBonus).toBe(SCORING.firstVisitBonus);
    expect(vRepeat.breakdown.firstVisitBonus).toBe(0);
    expect(first.candidates.find((c) => c.interpreter.id === "newbie")!.breakdown.firstVisitBonus).toBe(0);
    expect(vFirst.reasons).toContain("첫 방문 환자 · 이 병원 2회 방문");
  });
});

describe("3. 가중치 점수", () => {
  it("전문 분야: 세부 분야 일치 15점 / 대분류만 일치 8점 / 둘 다 아님 0점 (병원 종류는 안 봄)", () => {
    const specialties = new Map<string, Set<ProcedureSubcategoryId>>([
      ["sub", new Set(["petit"])], // 쁘띠 = 요청 세부 분야
      ["cat", new Set(["skin_booster"])], // 같은 피부·미용 시술 대분류
      ["none", new Set(["nose"])], // 성형 수술 대분류 (A성형외과 병원 종류와 같아도 상관없음)
    ]);
    const r = recommend(input({ interpreters: [interp("sub"), interp("cat"), interp("none")], specialties }));
    const pts = Object.fromEntries(r.candidates.map((c) => [c.interpreter.id, c.breakdown.specialty]));
    expect(pts).toEqual({ sub: 15, cat: 8, none: 0 });
  });

  it("전문 분야 목록에 없어도 그 세부 분야 경험이 있으면 일치로 봄", () => {
    const r = recommend(input({ interpreters: [interp("exp")], experienceCounts: new Map([["exp:petit", 5]]) }));
    expect(r.candidates[0].breakdown.specialty).toBe(15);
    expect(r.candidates[0].reasons).toContain("쁘띠 통역 5회 경험");
  });

  it("병원 경험: 방문 5회 이상 만점(20), 비례", () => {
    const visits = new Map([["v5:h-sinsa", 7], ["v2:h-sinsa", 2]]);
    const r = recommend(input({ interpreters: [interp("v5"), interp("v2"), interp("v0")], visitCounts: visits }));
    const pts = Object.fromEntries(r.candidates.map((c) => [c.interpreter.id, c.breakdown.hospitalExperience]));
    expect(pts).toEqual({ v5: 20, v2: 8, v0: 0 });
  });

  it("업무량 균형: 같은 주(월~일) 배정이 적을수록 높음, 5건 이상 0점", () => {
    const weekBookings = (id: string, n: number) =>
      Array.from({ length: n }, (_, i): Booking => ({
        requestId: `${id}-${i}`,
        interpreterId: id,
        hospitalId: SINSA.id,
        start: kst(2026, 11, 2 + i, 10, 0), // 11/2(월)부터 하루씩, 목요일 14시와 안 겹침
        end: kst(2026, 11, 2 + i, 11, 0),
      }));
    const r = recommend(
      input({
        interpreters: [interp("zero"), interp("two"), interp("six")],
        bookings: [
          ...weekBookings("two", 2),
          ...weekBookings("six", 6),
          // 다음 주 배정은 세지 않음
          { requestId: "next-week", interpreterId: "zero", hospitalId: SINSA.id, start: kst(2026, 11, 9, 10), end: kst(2026, 11, 9, 11) },
        ],
      })
    );
    const pts = Object.fromEntries(r.candidates.map((c) => [c.interpreter.id, [c.facts.weekAssignments, c.breakdown.workload]]));
    expect(pts).toEqual({ zero: [0, 20], two: [2, 12], six: [6, 0] });
  });

  it("숙련도: S 15 / A 11.3 / B 7.5 / C 3.8 (가중치 15)", () => {
    const people = (["S", "A", "B", "C"] as const).map((g) => interp(g, { languages: [{ language: "ja", grade: g }] }));
    const r = recommend(input({ interpreters: people }));
    const pts = Object.fromEntries(r.candidates.map((c) => [c.interpreter.id, c.breakdown.proficiency]));
    expect(pts).toEqual({ S: 15, A: 11.3, B: 7.5, C: 3.8 });
  });

  it("설정의 등급 비율을 쓰면 그 비율로", () => {
    const people = (["S", "A", "B", "C"] as const).map((g) => interp(g, { languages: [{ language: "ja", grade: g }] }));
    const r = recommend(input({ interpreters: people, gradeRatios: { S: 100, A: 80, B: 40, C: 0 } }));
    const pts = Object.fromEntries(r.candidates.map((c) => [c.interpreter.id, c.breakdown.proficiency]));
    expect(pts).toEqual({ S: 15, A: 12, B: 6, C: 0 });
  });

  it("신뢰도: 50점 이하 0 ~ 100점 만점(15), 기록이 없으면 100점", () => {
    const r = recommend(
      input({
        interpreters: [interp("good"), interp("mid"), interp("bad"), interp("none")],
        reliability: new Map([["good", 100], ["mid", 75], ["bad", 40]]),
      })
    );
    const by = Object.fromEntries(r.candidates.map((c) => [c.interpreter.id, c]));
    expect(by.good.breakdown.reliability).toBe(15);
    expect(by.mid.breakdown.reliability).toBe(7.5);
    expect(by.bad.breakdown.reliability).toBe(0);
    expect(by.none.facts.reliability).toBe(100);
  });

  it("거리: 같은 날 직전 배정 병원 기준, 없으면 활동 지역 기준", () => {
    const r = recommend(
      input({
        interpreters: [
          interp("home-near"), // 집 = 신사동
          interp("after-myeongdong"), // 집은 신사동이지만 직전 일정이 명동
          interp("home-far", { home_lat: 37.6542, home_lng: 127.0568 }), // 노원구, 약 15km
        ],
        bookings: [booking("after-myeongdong", MYEONGDONG.id, 11, 0, 60)],
      })
    );
    const by = Object.fromEntries(r.candidates.map((c) => [c.interpreter.id, c]));
    expect(by["home-near"].breakdown.distance).toBe(10);
    expect(by["after-myeongdong"].facts.distanceFrom).toBe("previous");
    expect(by["after-myeongdong"].breakdown.distance).toBeLessThan(10);
    expect(by["home-far"].breakdown.distance).toBe(0);
  });

  it("평점: 3.0 이하 0점 ~ 5.0 만점, 평점 없으면 절반", () => {
    const r = recommend(
      input({
        interpreters: [interp("r5", { rating: 5 }), interp("r4", { rating: 4 }), interp("r3", { rating: 2.9 }), interp("rn", { rating: null })],
      })
    );
    const pts = Object.fromEntries(r.candidates.map((c) => [c.interpreter.id, c.breakdown.rating]));
    expect(pts).toEqual({ r5: 5, r4: 2.5, r3: 0, rn: 2.5 });
  });

  it("총점은 항목 합이고 100점을 넘지 않음", () => {
    const perfect = interp("perfect", { languages: [{ language: "ja", grade: "S" }], rating: 5 });
    const r = recommend(
      input({
        interpreters: [perfect],
        visitCounts: new Map([["perfect:h-sinsa", 9]]),
        experienceCounts: new Map([["perfect:petit", 30]]),
        request: req({ is_first_visit: true }),
      })
    );
    expect(r.candidates[0].score).toBe(100);
  });

  it("운영자가 바꾼 가중치를 반영", () => {
    const weights = { ...DEFAULT_WEIGHTS, rating: 40, workload: 0, hospitalExperience: 15, proficiency: 15, specialty: 15, distance: 15 };
    const r = recommend(input({ interpreters: [interp("r5", { rating: 5 })], weights }));
    expect(r.candidates[0].breakdown.rating).toBe(40);
    expect(r.candidates[0].breakdown.workload).toBe(0);
  });
});

describe("4. 결과 표시", () => {
  it("점수순 TOP 5, 동점이면 이름순으로 항상 같은 순서", () => {
    const people = Array.from({ length: 8 }, (_, i) => interp(`p${i}`, { rating: 3 + i * 0.25 }));
    const r = recommend(input({ interpreters: people }));
    expect(r.candidates).toHaveLength(5);
    expect(ids(r)).toEqual(["p7", "p6", "p5", "p4", "p3"]);
    expect(r.eligibleCount).toBe(8);

    const tie = recommend(input({ interpreters: [interp("나"), interp("가"), interp("다")] }));
    expect(ids(tie)).toEqual(["가", "나", "다"]);
  });

  it("추천 이유는 점수에 많이 기여한 순서로 최대 3개", () => {
    const r = recommend(
      input({
        interpreters: [interp("kim", { languages: [{ language: "ja", grade: "S" }], rating: 4.8 })],
        visitCounts: new Map([["kim:h-sinsa", 3]]),
        experienceCounts: new Map([["kim:petit", 5]]),
        bookings: [booking("kim", SINSA.id, 10, 0, 30)],
      })
    );
    const reasons = r.candidates[0].reasons;
    expect(reasons.length).toBeLessThanOrEqual(3);
    expect(reasons).toEqual(["이번 주 배정 1건", "쁘띠 통역 5회 경험", "일본어 S등급"]);
  });
});

describe("5. 후보가 없을 때: 조건 완화", () => {
  it("정상 후보가 있으면 완화하지 않음", () => {
    const r = recommend(input({ interpreters: [interp("ok")] }));
    expect(r.relaxed).toBe(false);
    expect(r.candidates[0].relaxed).toEqual([]);
  });

  it("이동 시간이 빠듯한 사람을 완화 후보로 (겹치는 사람은 여전히 제외)", () => {
    const r = recommend(
      input({
        interpreters: [interp("tight"), interp("overlap")],
        bookings: [booking("tight", MYEONGDONG.id, 13, 0, 40), booking("overlap", SINSA.id, 14, 0, 30, "other")],
      })
    );
    expect(r.relaxed).toBe(true);
    expect(r.eligibleCount).toBe(0);
    expect(ids(r)).toEqual(["tight"]);
    const item = r.candidates[0].relaxed[0];
    expect(item.kind).toBe("travel");
    expect(describeRelaxed(item)).toMatch(/^이동 시간 빠듯함 \(필요 \d+분, 여유 20분\)$/);
  });

  it("수술인데 S·A가 없으면 B등급(한 단계 아래)까지, C는 제외", () => {
    const r = recommend(
      input({
        interpreters: [interp("B", { languages: [{ language: "ja", grade: "B" }] }), interp("C", { languages: [{ language: "ja", grade: "C" }] })],
        procedure: NOSE,
        request: req({ procedure_type_id: NOSE.id, duration_minutes: 180 }),
      })
    );
    expect(r.relaxed).toBe(true);
    expect(ids(r)).toEqual(["B"]);
    expect(describeRelaxed(r.candidates[0].relaxed[0])).toBe("숙련도 한 단계 아래 (B등급, 수술)");
  });

  it("1차 완화로도 없으면 근무 시간 밖 사람을 '통역사 확인 필요'로 (가장 뒤)", () => {
    const r = recommend(
      input({
        interpreters: [
          interp("dayoff", { availability: [{ weekday: 1, start: "09:00", end: "19:00" }] }), // 월요일만
          interp("hours", { availability: [{ weekday: 4, start: "09:00", end: "12:00" }] }), // 목요일 오전만
        ],
      })
    );
    expect(r.relaxed).toBe(true);
    const by = Object.fromEntries(r.candidates.map((c) => [c.interpreter.id, describeRelaxed(c.relaxed[0])]));
    expect(by).toEqual({ dayoff: "근무일 아님 (통역사 확인 필요)", hours: "근무 시간 밖 (통역사 확인 필요)" });
  });

  it("1차 완화 후보가 있으면 근무 시간까지 완화하지 않음", () => {
    const r = recommend(
      input({
        interpreters: [interp("tight"), interp("dayoff", { availability: [{ weekday: 1, start: "09:00", end: "19:00" }] })],
        bookings: [booking("tight", MYEONGDONG.id, 13, 0, 40)],
      })
    );
    expect(ids(r)).toEqual(["tight"]);
  });

  it("언어와 일정 겹침은 끝까지 완화하지 않음", () => {
    const r = recommend(
      input({
        interpreters: [interp("en", { languages: [{ language: "en", grade: "S" }] }), interp("busy")],
        bookings: [booking("busy", SINSA.id, 14, 0, 30, "other")],
      })
    );
    expect(r.relaxed).toBe(true);
    expect(r.candidates).toEqual([]);
  });
});

/**
 * 실제 데모 데이터(시드)로 매칭을 돌려 보는 통합 테스트.
 * 모든 미배정 요청에 대해 추천 결과가 규칙을 지키는지 확인해요.
 */
import { describe, expect, it } from "vitest";
import { generateSeedData } from "@/lib/seed/generate";
import { SUBCATEGORIES } from "@/lib/db/taxonomy";
import { MINUTE, hhmmToMinutes, kstMinutes, kstWeekday } from "@/lib/time";
import { createMatchingContext, type MatchingSnapshot } from "./context";
import { recommend } from "./match";

const seed = generateSeedData();

// DB 뷰(visit_stats, experience_stats)와 같은 계산: 시드 + 완료된 체크인
function toSnapshot(): MatchingSnapshot {
  const req = new Map(seed.requests.map((r) => [r.id, r]));
  const proc = new Map(seed.procedure_types.map((p) => [p.id, p]));
  const visits = new Map(seed.visits.map((v) => [`${v.interpreter_id}:${v.hospital_id}`, v.visit_count]));
  const exp = new Map(seed.interpreter_experience_seed.map((e) => [`${e.interpreter_id}:${e.subcategory_id}`, e.session_count]));
  for (const c of seed.checkins.filter((c) => c.checked_out_at)) {
    const a = seed.assignments.find((a) => a.id === c.assignment_id)!;
    if (a.status !== "accepted") continue;
    const r = req.get(a.request_id)!;
    const vk = `${a.interpreter_id}:${r.hospital_id}`;
    visits.set(vk, (visits.get(vk) ?? 0) + 1);
    const ek = `${a.interpreter_id}:${proc.get(r.procedure_type_id)!.subcategory_id}`;
    exp.set(ek, (exp.get(ek) ?? 0) + 1);
  }
  return {
    procedure_types: seed.procedure_types,
    hospitals: seed.hospitals,
    interpreters: seed.interpreters,
    interpreter_specialties: seed.interpreter_specialties,
    requests: seed.requests,
    assignments: seed.assignments,
    visit_stats: [...visits].map(([k, n]) => {
      const [interpreter_id, hospital_id] = k.split(":");
      return { interpreter_id, hospital_id, visit_count: n, last_visited_at: null };
    }),
    experience_stats: [...exp].map(([k, n]) => {
      const [interpreter_id, subcategory_id] = k.split(":");
      return { interpreter_id, subcategory_id: subcategory_id as keyof typeof SUBCATEGORIES, session_count: n };
    }),
  };
}

const ctx = createMatchingContext(toSnapshot());
const unassigned = seed.requests.filter((r) => r.status === "unassigned");
const results = unassigned.map((r) => ({ r, result: recommend(ctx.inputFor(r.id)) }));

describe("시드 데이터로 매칭", () => {
  it("미배정 요청 모두 계산됨", () => {
    expect(results).toHaveLength(unassigned.length);
  });

  it("추천된 통역사는 언어·근무 시간·수술 등급 규칙을 지킴 (완화 후보 제외)", () => {
    for (const { r, result } of results) {
      if (result.relaxed) continue;
      const proc = ctx.procedureById.get(r.procedure_type_id)!;
      const start = Date.parse(r.starts_at);
      for (const c of result.candidates) {
        const skill = c.interpreter.languages.find((l) => l.language === r.language);
        expect(skill).toBeDefined();
        if (proc.is_surgery) expect(["S", "A"]).toContain(skill!.grade);
        const s = kstMinutes(start);
        const e = s + r.duration_minutes;
        expect(
          c.interpreter.availability.some(
            (slot) => slot.weekday === kstWeekday(start) && hhmmToMinutes(slot.start) <= s && e <= hhmmToMinutes(slot.end)
          )
        ).toBe(true);
      }
    }
  });

  it("추천된 통역사의 기존 배정과 겹치지 않음", () => {
    for (const { r, result } of results) {
      const start = Date.parse(r.starts_at);
      const end = start + r.duration_minutes * MINUTE;
      for (const c of result.candidates) {
        const theirs = ctx.inputFor(r.id).bookings.filter((b) => b.interpreterId === c.interpreter.id);
        for (const b of theirs) expect(end <= b.start || b.end <= start).toBe(true);
      }
    }
  });

  it("이 요청을 거절한 통역사는 다시 추천하지 않음", () => {
    const declinedPairs = seed.assignments.filter((a) => a.status === "declined" || a.status === "no_show");
    let checked = 0;
    for (const { r, result } of results) {
      const declined = declinedPairs.filter((a) => a.request_id === r.id).map((a) => a.interpreter_id);
      if (!declined.length) continue;
      checked++;
      for (const c of result.candidates) expect(declined).not.toContain(c.interpreter.id);
    }
    expect(checked).toBeGreaterThan(0); // 시드에 재배정 상황이 실제로 있음
  });

  it("점수는 0~100, 후보는 최대 5명, 점수순 정렬", () => {
    for (const { result } of results) {
      expect(result.candidates.length).toBeLessThanOrEqual(5);
      const scores = result.candidates.filter((c) => c.relaxed.length === 0).map((c) => c.score);
      expect([...scores].sort((a, b) => b - a)).toEqual(scores);
      for (const c of result.candidates) {
        expect(c.score).toBeGreaterThanOrEqual(0);
        expect(c.score).toBeLessThanOrEqual(100);
        expect(c.reasons.length).toBeGreaterThan(0);
      }
    }
  });

  it("데모 1~2단계: 24시간 이내(빨강) 미배정은 모두 정상 후보가 있음", () => {
    const now = Date.parse("2026-11-05T09:00:00+09:00");
    const red = results.filter(({ r }) => Date.parse(r.starts_at) - now <= 24 * 60 * MINUTE);
    expect(red.length).toBeGreaterThanOrEqual(3);
    for (const { result } of red) {
      expect(result.relaxed).toBe(false);
      expect(result.candidates.length).toBeGreaterThan(0);
    }
  });

  it("후보가 0명인 경우는 그 언어 통역사가 모두 일정이 겹칠 때뿐", () => {
    for (const { r, result } of results) {
      if (result.candidates.length > 0) continue;
      const speakers = seed.interpreters.filter((i) => i.languages.some((l) => l.language === r.language));
      const input = ctx.inputFor(r.id);
      const start = Date.parse(r.starts_at);
      const end = start + r.duration_minutes * MINUTE;
      for (const s of speakers) {
        const blocked =
          input.excludeInterpreterIds?.has(s.id) ||
          input.bookings.some((b) => b.interpreterId === s.id && b.requestId !== r.id && !(end <= b.start || b.end <= start)) ||
          (input.procedure.is_surgery && s.languages.find((l) => l.language === r.language)!.grade === "C");
        expect(blocked).toBe(true);
      }
    }
  });
});

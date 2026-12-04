import { describe, expect, it } from "vitest";
import { DEMO_START_ISO } from "@/lib/demo-clock-constants";
import { generateSeedData, kstMinutes, kstWeekday } from "./generate";
import { GUIDE_SECTION_IDS } from "@/lib/guidebook/content";
import { draftsForTicket } from "@/lib/tickets/drafts";
import { improvementStats } from "@/lib/tickets/logic";
import { REPLY_TEMPLATES } from "@/lib/tickets/templates";

const data = generateSeedData();
const now = Date.parse(DEMO_START_ISO);
const HOUR = 3_600_000;

const procById = new Map(data.procedure_types.map((p) => [p.id, p]));
const interpById = new Map(data.interpreters.map((i) => [i.id, i]));
const requestById = new Map(data.requests.map((r) => [r.id, r]));
const active = data.assignments.filter((a) => a.status === "accepted" || a.status === "proposed");
const activeByRequest = new Map(active.map((a) => [a.request_id, a]));
const checkinByAssignment = new Map(data.checkins.map((c) => [c.assignment_id, c]));
const toMin = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));

describe("가상 데이터 규모", () => {
  it("통역사 30명, 병원 15곳, 요청 150건", () => {
    expect(data.interpreters).toHaveLength(30);
    expect(data.hospitals).toHaveLength(15);
    expect(data.requests).toHaveLength(150);
  });

  it("요청은 11/2(월)~11/15(일) 2주 안에 있음", () => {
    for (const r of data.requests) {
      expect(r.starts_at >= "2026-11-01T15:00:00.000Z").toBe(true); // 11/2 00:00 KST
      expect(r.starts_at < "2026-11-15T15:00:00.000Z").toBe(true); // 11/16 00:00 KST
    }
  });

  it("같은 시드면 항상 같은 데이터 (데모 초기화)", () => {
    expect(generateSeedData()).toEqual(data);
  });
});

describe("시술 분류 규칙 (PRD 4-2, 4-4)", () => {
  it("병원 종류: 성형외과 6, 피부과 4, 복합 2, 치과·안과·모발 각 1", () => {
    const count = (t: string) => data.hospitals.filter((h) => h.hospital_type === t).length;
    expect([count("plastic"), count("dermatology"), count("plastic_dermatology")]).toEqual([6, 4, 2]);
    expect([count("dental"), count("ophthalmology"), count("hair")]).toEqual([1, 1, 1]);
  });

  it("통역사 전문 분야는 1인당 2~4개", () => {
    for (const it of data.interpreters) {
      const n = data.interpreter_specialties.filter((s) => s.interpreter_id === it.id).length;
      expect(n).toBeGreaterThanOrEqual(2);
      expect(n).toBeLessThanOrEqual(4);
    }
  });

  it("전문가형 통역사가 있음 (한 분야 경험 20회 이상)", () => {
    expect(data.interpreter_experience_seed.filter((e) => e.session_count >= 20).length).toBeGreaterThanOrEqual(5);
  });

  it("요청 시술은 그 병원이 하는 세부 분야", () => {
    const offered = new Set(data.hospital_subcategories.map((h) => `${h.hospital_id}:${h.subcategory_id}`));
    for (const r of data.requests) {
      expect(offered.has(`${r.hospital_id}:${procById.get(r.procedure_type_id)!.subcategory_id}`)).toBe(true);
    }
  });
});

describe("배정 규칙", () => {
  it("요청 하나에 살아 있는 배정은 최대 1개", () => {
    const ids = active.map((a) => a.request_id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("배정된 통역사는 요청 언어를 하고, 수술이면 S/A 등급", () => {
    for (const a of active) {
      const r = requestById.get(a.request_id)!;
      const skill = interpById.get(a.interpreter_id)!.languages.find((l) => l.language === r.language);
      expect(skill).toBeDefined();
      if (procById.get(r.procedure_type_id)!.is_surgery) expect(["S", "A"]).toContain(skill!.grade);
    }
  });

  it("배정된 시간에 통역사가 근무 가능 (진행 중 2건 제외)", () => {
    for (const a of active) {
      const r = requestById.get(a.request_id)!;
      if (r.status === "in_progress") continue;
      const start = Date.parse(r.starts_at);
      const s = kstMinutes(start);
      const e = s + r.duration_minutes;
      const ok = interpById
        .get(a.interpreter_id)!
        .availability.some((slot) => slot.weekday === kstWeekday(start) && toMin(slot.start) <= s && e <= toMin(slot.end));
      expect(ok).toBe(true);
    }
  });

  it("한 통역사의 일정이 겹치지 않음", () => {
    const byInterp = new Map<string, [number, number][]>();
    for (const a of active) {
      const r = requestById.get(a.request_id)!;
      const start = Date.parse(r.starts_at);
      const list = byInterp.get(a.interpreter_id) ?? [];
      list.push([start, start + r.duration_minutes * 60_000]);
      byInterp.set(a.interpreter_id, list);
    }
    for (const list of byInterp.values()) {
      list.sort((x, y) => x[0] - y[0]);
      for (let i = 1; i < list.length; i++) expect(list[i][0]).toBeGreaterThanOrEqual(list[i - 1][1]);
    }
  });

  it("모든 시각이 데모 시작 시각보다 앞 (접수·확정·응답)", () => {
    for (const r of data.requests) {
      expect(Date.parse(r.received_at)).toBeLessThan(now);
      expect(Date.parse(r.received_at)).toBeLessThan(Date.parse(r.starts_at));
    }
    for (const a of data.assignments) {
      expect(Date.parse(a.confirmed_at)).toBeLessThan(now);
      expect(Date.parse(a.confirmed_at)).toBeGreaterThanOrEqual(Date.parse(requestById.get(a.request_id)!.received_at));
      if (a.responded_at) expect(Date.parse(a.responded_at)).toBeLessThan(now);
    }
  });
});

describe("요청 상태와 기록이 맞음 (데모 시작 11/5 09:00 기준)", () => {
  it("완료: 끝난 요청. 배정이 있으면 체크아웃까지 기록", () => {
    for (const r of data.requests.filter((r) => r.status === "completed")) {
      expect(Date.parse(r.starts_at) + r.duration_minutes * 60_000).toBeLessThanOrEqual(now);
      const a = activeByRequest.get(r.id);
      if (a) {
        expect(a.status).toBe("accepted");
        expect(checkinByAssignment.get(a.id)?.checked_out_at).toBeTruthy();
      }
    }
  });

  it("진행중: 시작했고 체크인만 있음", () => {
    const inProgress = data.requests.filter((r) => r.status === "in_progress");
    expect(inProgress.length).toBeGreaterThanOrEqual(1);
    for (const r of inProgress) {
      expect(Date.parse(r.starts_at)).toBeLessThanOrEqual(now);
      const c = checkinByAssignment.get(activeByRequest.get(r.id)!.id)!;
      expect(c.checked_in_at).toBeTruthy();
      expect(c.checked_out_at).toBeNull();
    }
  });

  it("배정완료·미배정: 아직 시작 전", () => {
    for (const r of data.requests.filter((r) => r.status === "assigned" || r.status === "unassigned")) {
      expect(Date.parse(r.starts_at)).toBeGreaterThan(now);
      expect(activeByRequest.has(r.id)).toBe(r.status === "assigned");
    }
  });

  it("칸반 긴급도 데모용: 24시간 이내 미배정 3건+, 72시간 이내 5건+", () => {
    const hoursLeft = data.requests
      .filter((r) => r.status === "unassigned")
      .map((r) => (Date.parse(r.starts_at) - now) / HOUR);
    expect(hoursLeft.filter((h) => h <= 24).length).toBeGreaterThanOrEqual(3);
    expect(hoursLeft.filter((h) => h > 24 && h <= 72).length).toBeGreaterThanOrEqual(5);
  });

  it("미배정으로 시작된 요청에 시도 없음, 1회, 2회 이상이 모두 있음", () => {
    const missed = data.requests.filter(
      (r) => Date.parse(r.starts_at) <= now && r.status === "completed" && !data.assignments.some((a) => a.request_id === r.id && (a.status === "accepted" || a.status === "proposed"))
    );
    const attempts = missed.map((r) => {
      const failed = data.assignments.filter((a) => a.request_id === r.id);
      for (const a of failed) expect(Date.parse(a.confirmed_at)).toBeLessThanOrEqual(Date.parse(r.starts_at));
      expect(new Set(failed.map((a) => a.interpreter_id)).size).toBe(failed.length);
      return failed.length;
    });
    expect(attempts).toContain(0);
    expect(attempts).toContain(1);
    expect(Math.max(...attempts)).toBeGreaterThanOrEqual(2);
  });

  it("거절·펑크 이력이 있음 (대시보드 사유 통계용)", () => {
    expect(data.assignments.some((a) => a.status === "declined")).toBe(true);
    expect(data.assignments.some((a) => a.status === "no_show")).toBe(true);
  });
});

describe("문의·이슈 목업", () => {
  it("병원 문의와 통역사 이슈가 함께 있고, 처리 전·중 이슈가 있음", () => {
    expect(data.tickets.some((t) => t.source === "hospital")).toBe(true);
    expect(data.tickets.some((t) => t.source === "interpreter")).toBe(true);
    expect(data.tickets.filter((t) => t.status !== "resolved").length).toBeGreaterThanOrEqual(5);
  });

  it("DB 규칙을 지킴: 완료면 처리 방식, 예외면 사유 메모", () => {
    for (const t of data.tickets) {
      if (t.status === "resolved") expect(t.handling).not.toBeNull();
      if (t.handling === "exception") expect(t.resolution_note?.trim()).toBeTruthy();
    }
  });

  it("모든 접수·처리 시각이 데모 시작 전, 처리는 접수 후", () => {
    for (const t of data.tickets) {
      expect(Date.parse(t.reported_at)).toBeLessThan(now);
      if (t.resolved_at) {
        expect(Date.parse(t.resolved_at)).toBeLessThan(now);
        expect(Date.parse(t.resolved_at)).toBeGreaterThan(Date.parse(t.reported_at));
      }
    }
  });

  it("답변 기록 20~30건: 그대로 60%, 수정 25%, 초안 없음 15% 정도", () => {
    const replies = data.ticket_replies;
    expect(replies.length).toBeGreaterThanOrEqual(20);
    expect(replies.length).toBeLessThanOrEqual(30);
    const share = (m: string) => replies.filter((r) => r.method === m).length / replies.length;
    expect(share("as_is")).toBeGreaterThan(0.5);
    expect(share("as_is")).toBeLessThan(0.7);
    expect(share("edited")).toBeGreaterThan(0.18);
    expect(share("edited")).toBeLessThan(0.32);
    expect(share("no_draft")).toBeGreaterThan(0.1);
    expect(share("no_draft")).toBeLessThan(0.2);
    for (const r of replies) {
      expect(r.sent_text.trim()).toBeTruthy();
      expect(Date.parse(r.demo_at)).toBeLessThan(now);
      if (r.method === "as_is" || r.method === "edited") expect(r.draft_id).toBeTruthy();
      if (r.method === "no_draft") expect(r.draft_id).toBeNull();
      if (r.draft_id) expect(REPLY_TEMPLATES.some((t) => t.id === r.draft_id)).toBe(true);
    }
  });

  it("병원 대기 지연만 개선 후보(예외 2 + 초안 수정 1), 기타는 신호 2회", () => {
    const stats = improvementStats(
      data.tickets.map((t) => {
        const r = data.ticket_replies.find((x) => x.ticket_id === t.id);
        return {
          id: t.id,
          type: t.type,
          memo: t.memo,
          handling: t.handling,
          resolutionNote: t.resolution_note,
          reportedAt: Date.parse(t.reported_at),
          resolvedAt: t.resolved_at ? Date.parse(t.resolved_at) : null,
          exceptionCleared: false,
          reply: r ? { draftId: r.draft_id, method: r.method, text: r.sent_text, at: Date.parse(r.demo_at), signalCleared: false } : null,
        };
      })
    );
    expect(stats.filter((s) => s.isCandidate).map((s) => s.type)).toEqual(["hospital_delay"]);
    expect(stats.find((s) => s.type === "hospital_delay")).toMatchObject({ exceptions: 2, edited: 1, noDraft: 0 });
    expect(stats.find((s) => s.type === "other")).toMatchObject({ noDraft: 2, total: 2 });
  });

  it("처리 전 문의: 초안이 맞는 문의와 초안이 없는 문의가 있음", () => {
    const open = data.tickets.filter((t) => t.status !== "resolved");
    const input = (t: (typeof open)[number]) => ({
      source: t.source,
      type: t.type,
      memo: t.memo,
      hospitalName: "병원",
      reportedAt: Date.parse(t.reported_at),
      request: { startsAt: Date.parse(data.requests.find((r) => r.id === t.request_id)!.starts_at) },
    });
    expect(open.some((t) => draftsForTicket(input(t), []).length === 0)).toBe(true);
    expect(open.some((t) => t.type === "schedule_change" && draftsForTicket(input(t), [])[0]?.id === "schedule-late")).toBe(true);
    expect(open.some((t) => t.type === "interpreter_request" && draftsForTicket(input(t), [])[0]?.id === "request-accepted")).toBe(true);
    expect(open.some((t) => t.type === "hospital_delay" && draftsForTicket(input(t), [])[0]?.id === "delay-conflict")).toBe(true);
  });

  it("병원과 통역사 전화번호는 겹치지 않는 가상 번호", () => {
    for (const { phone } of data.hospitals) expect(phone).toMatch(/^02-0000-\d{4}$/);
    for (const { phone } of data.interpreters) expect(phone).toMatch(/^010-0000-\d{4}$/);
    expect(new Set(data.hospitals.map((h) => h.phone)).size).toBe(data.hospitals.length);
    expect(new Set(data.interpreters.map((i) => i.phone)).size).toBe(data.interpreters.length);
  });

  it("변경 기록 3건: 정책 2, 현장 데이터 1, 확인률 80%인 공지와 시행 예정 공지", () => {
    const changes = data.policy_changes as { id: string; source: string; effective_at: string; items: { before: string; after: string }[] }[];
    expect(changes.filter((c) => c.source === "policy")).toHaveLength(2);
    expect(changes.filter((c) => c.source === "field")).toHaveLength(1);
    const rate = (id: string) => {
      const list = data.policy_acks.filter((a) => a.change_id === id);
      return list.filter((a) => a.acked_at).length / list.length;
    };
    expect(changes.some((c) => rate(c.id) === 0.8)).toBe(true);
    expect(changes.some((c) => Date.parse(c.effective_at) > now)).toBe(true);
    for (const c of changes) for (const item of c.items) expect(item.after.length).toBeGreaterThan(item.before.length);
    for (const a of data.policy_acks) if (a.acked_at) expect(Date.parse(a.acked_at)).toBeLessThan(now);
    expect(data.doc_edits).toHaveLength(3);
  });

  it("이걸로 해결됐어요 기록 8~10건", () => {
    expect(data.guide_deflections.length).toBeGreaterThanOrEqual(8);
    expect(data.guide_deflections.length).toBeLessThanOrEqual(10);
    for (const d of data.guide_deflections) {
      expect(Date.parse(d.demo_at)).toBeLessThan(now);
      expect(GUIDE_SECTION_IDS).toContain(d.guide_section);
    }
  });

  it("앞 데이터는 그대로: 미배정 34건", () => {
    expect(data.requests.filter((r) => r.status === "unassigned")).toHaveLength(34);
  });
});

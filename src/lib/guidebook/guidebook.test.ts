import { existsSync } from "node:fs";
import { RELIABILITY } from "@/lib/interpreters/reliability";
import { describe, expect, it } from "vitest";
import { CHECKIN_OPENS_BEFORE_MIN, ISSUE_TYPES } from "@/lib/interpreter/constants";
import { TICKET_TYPE_LABELS } from "@/lib/tickets/playbook";
import type { TicketType } from "@/lib/db/types";
import { GUIDEBOOKS, GUIDE_SECTION_IDS, guideSection } from "./content";
import { guideContentHash } from "./hash";
import { guidePdfUrl, guideSectionForTicket, guideSectionsForType } from "./links";
import { GUIDE_CONTENT_HASH, GUIDE_PAGES } from "./pages";

const shape = (locale: "ko" | "en") =>
  GUIDEBOOKS[locale].parts.map((p) =>
    p.sections.map((s) => ({
      id: s.id,
      issueTypes: s.issueTypes,
      blocks: s.blocks.map((b) => ({
        kind: b.kind,
        size: b.kind === "steps" || b.kind === "list" ? b.items.length : b.kind === "table" ? b.rows.length : 0,
      })),
    }))
  );

describe("통역사 가이드북", () => {
  it("한국어와 영어의 구역·내용 구성이 같음", () => {
    expect(shape("en")).toEqual(shape("ko"));
  });

  it("구역 id가 겹치지 않음", () => {
    expect(new Set(GUIDE_SECTION_IDS).size).toBe(GUIDE_SECTION_IDS.length);
  });

  it("규정 숫자가 기본 규정과 같음", () => {
    const text = JSON.stringify(guideSection("ko", "late"));
    expect(text).toContain(`${RELIABILITY.lateCheckin}점`);
    expect(text).toContain("70점");
    expect(text).toContain("30분");
    expect(JSON.stringify(guideSection("ko", "workflow"))).toContain("1시간");
    expect(JSON.stringify(guideSection("ko", "faq-late"))).toContain(`${RELIABILITY.lateCheckin}점`);
    expect(JSON.stringify(guideSection("ko", "faq-late"))).toContain("30분");
    const cancel = JSON.stringify(guideSection("ko", "faq-decline"));
    for (const n of [RELIABILITY.lateCancel, RELIABILITY.earlyCancel, RELIABILITY.noShow]) expect(cancel).toContain(`−${n}점`);
    expect(cancel).toContain(`${RELIABILITY.lateCancelHours}시간`);
    expect(CHECKIN_OPENS_BEFORE_MIN).toBe(60);
    expect(JSON.stringify(guideSection("ko", "faq-checkin"))).toContain("1시간");
  });

  it("옮겨 온 자주 묻는 상황 7개가 한 장에 모여 있음", () => {
    const part = GUIDEBOOKS.ko.parts.find((p) => p.title === "자주 묻는 상황");
    expect(part?.sections).toHaveLength(7);
    for (const s of part!.sections) expect(s.blocks.some((b) => b.kind === "note")).toBe(true);
  });

  it("PDF를 원본에 맞게 다시 만들었음 (아니면 npm run guidebook)", () => {
    expect(GUIDE_CONTENT_HASH).toBe(guideContentHash());
    expect(existsSync("public/guidebook/guidebook-ko.pdf")).toBe(true);
    expect(existsSync("public/guidebook/guidebook-en.pdf")).toBe(true);
  });

  it("모든 구역에 쪽 번호가 있고 순서대로임", () => {
    for (const locale of ["ko", "en"] as const) {
      const pages = GUIDE_SECTION_IDS.map((id) => GUIDE_PAGES[locale][id]);
      expect(pages.every((p) => p >= 3)).toBe(true);
      expect([...pages].sort((a, b) => a - b)).toEqual(pages);
    }
  });

  it("이슈 유형 연결: 기타와 병원 문의를 뺀 유형은 항목이 1~2개 있음", () => {
    for (const type of Object.keys(TICKET_TYPE_LABELS) as TicketType[]) {
      const ids = guideSectionsForType(type);
      if (type === "other" || type === "schedule_change" || type === "interpreter_request") {
        expect(ids).toEqual([]);
        expect(guideSectionForTicket(type)).toBeNull();
      } else {
        expect(ids.length).toBeGreaterThanOrEqual(1);
        expect(ids.length).toBeLessThanOrEqual(2);
        expect(guideSectionForTicket(type)).toBe(ids[0]);
      }
    }
  });

  it("통역사가 보고할 수 있는 유형이 모두 연결 대상에 있음", () => {
    for (const type of ISSUE_TYPES) expect(Object.keys(TICKET_TYPE_LABELS)).toContain(type);
  });

  it("PDF 주소에 해당 쪽이 붙음", () => {
    expect(guidePdfUrl("ko")).toBe("/guidebook/guidebook-ko.pdf");
    expect(guidePdfUrl("en", "late")).toBe(`/guidebook/guidebook-en.pdf#page=${GUIDE_PAGES.en.late}`);
  });
});

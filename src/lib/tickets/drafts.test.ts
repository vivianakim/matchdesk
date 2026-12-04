import { describe, expect, it } from "vitest";
import { GUIDEBOOKS } from "@/lib/guidebook/content";
import { effectiveParts, effectiveRule, effectiveSection, effectiveSectionsForType, sectionBodyText, textToBlocks, type DocEdit } from "@/lib/docs/edits";
import { draftTitle, draftsForTicket, type DraftInput } from "./drafts";
import { REPLY_TEMPLATES, effectiveTemplates, fillTemplate } from "./templates";

const hospital = (type: DraftInput["type"], memo: string): DraftInput => ({
  source: "hospital",
  type,
  memo,
  hospitalName: "맑은의원",
  interpreterOnRequest: "서민지",
  request: { startsAt: Date.parse("2026-11-06T10:00:00+09:00") },
});
const interpreter = (type: DraftInput["type"], memo: string): DraftInput => ({
  source: "interpreter",
  type,
  memo,
  hospitalName: "맑은의원",
  request: null,
});

describe("답변 초안", () => {
  it("병원 문의와 통역사 문의 모두 유형에 맞는 템플릿이 떠요", () => {
    const ids = (input: DraftInput) => draftsForTicket(input, []).map((d) => d.id);
    expect(ids(hospital("schedule_change", "옮겨 주세요")).sort()).toEqual(["schedule-accepted", "schedule-late"]);
    expect(ids(interpreter("late", "늦어요")).sort()).toEqual(["late-noted", "late-replace"]);
  });

  it("기타를 뺀 통역사 유형은 모두 템플릿이 있어요", () => {
    for (const type of ["late", "hospital_delay", "patient_complaint", "procedure_change", "terminology"] as const) {
      expect(draftsForTicket(interpreter(type, ""), []).length).toBeGreaterThan(0);
    }
  });

  it("통역사 이름을 채우고, 본문에 맞는 템플릿을 먼저 보여줘요", () => {
    const [d] = draftsForTicket({ ...interpreter("hospital_delay", "대기가 길어요. 다음 일정이 걱정돼요."), interpreterName: "서민지" }, []);
    expect(d.id).toBe("delay-conflict");
    expect(d.text).toContain("서민지 통역사님");
    expect(draftsForTicket(interpreter("late", "40분 늦을 것 같아요"), [])[0].id).toBe("late-replace");
  });

  it("병원 이름, 요청 일시, 통역사 이름을 자동으로 채워요", () => {
    const [d] = draftsForTicket(hospital("interpreter_request", "지난번 통역사님으로 지정 부탁드려요"), []);
    expect(d.id).toBe("request-accepted");
    expect(d.text).toContain("맑은의원");
    expect(d.text).toContain("서민지");
    expect(d.text).not.toMatch(/\{.+\}/);
  });

  it("여러 개면 본문과 키워드가 많이 겹치는 것을 먼저", () => {
    expect(draftsForTicket(hospital("interpreter_request", "이 통역사님은 교체 부탁드려요"), [])[0].id).toBe("replace-accepted");
    expect(draftsForTicket(hospital("schedule_change", "오늘 오후로 급하게 바꿀 수 있을까요?"), [])[0].id).toBe("schedule-late");
  });

  it("일정 변경은 접수 기한(시작 24시간 전)으로 먼저 골라요", () => {
    const startsAt = Date.parse("2026-11-06T10:00:00+09:00");
    const memo = "시술을 오후로 옮겨 주세요";
    const base = hospital("schedule_change", memo);
    expect(draftsForTicket({ ...base, reportedAt: startsAt - 2 * 3_600_000 }, [])[0].id).toBe("schedule-late");
    expect(draftsForTicket({ ...base, reportedAt: startsAt - 48 * 3_600_000 }, [])[0].id).toBe("schedule-accepted");
  });

  it("연결된 게 없으면 초안이 없어요", () => {
    expect(draftsForTicket(interpreter("other", "주차비는요?"), [])).toEqual([]);
  });

  it("같은 입력이면 항상 같은 순서", () => {
    const input = interpreter("hospital_delay", "");
    expect(draftsForTicket(input, []).map((d) => d.id)).toEqual(draftsForTicket(input, []).map((d) => d.id));
  });

  it("정산 템플릿은 두지 않아요", () => {
    expect(REPLY_TEMPLATES.some((t) => t.title.includes("정산"))).toBe(false);
  });
});

describe("문서 수정 반영", () => {
  it("편집 글을 다시 그리면 강조 칸과 목록 모양이 돌아와요", () => {
    for (const id of ["faq-complaint", "faq-decline", "late", "terminology", "role"]) {
      const s = GUIDEBOOKS.ko.parts.flatMap((p) => p.sections).find((x) => x.id === id)!;
      expect(textToBlocks(sectionBodyText({ ...s, summary: undefined }))).toEqual(s.blocks);
    }
  });

  const created: DocEdit = { doc: "guide", key: "custom-1", title: "주차비 처리", body: "영수증을 받아 두세요.\n사진을 보내 주세요.", issueTypes: ["other"] };
  const changed: DocEdit = { doc: "guide", key: "faq-waiting", title: "대기가 길어지면", body: "상담 직전이면 끝까지 통역해요.", issueTypes: ["hospital_delay"] };

  it("새 템플릿이 다음 문의부터 초안으로 떠요", () => {
    const edit: DocEdit = { doc: "template", key: "custom-t", title: "주차비 안내", body: "{interpreter} 통역사님, 영수증을 받아 두세요.", issueTypes: ["other"] };
    const [d] = draftsForTicket({ ...interpreter("other", "주차비는 어떻게 해요?"), interpreterName: "서민지" }, [edit]);
    expect(d).toMatchObject({ id: "custom-t", title: "주차비 안내" });
    expect(d.text).toContain("서민지 통역사님");
    expect(draftTitle("custom-t", [edit])).toBe("주차비 안내");
  });

  it("새 가이드북 항목은 답변 초안이 아니라 보고 창에 떠요", () => {
    expect(draftsForTicket(interpreter("other", "주차비"), [created])).toEqual([]);
    expect(effectiveSectionsForType("other", "ko", [created]).map((s) => s.id)).toEqual(["custom-1"]);
  });

  it("새 항목은 자주 묻는 상황 장에 들어가요", () => {
    const part = effectiveParts("ko", [created]).find((p) => p.title === "자주 묻는 상황")!;
    expect(part.sections.at(-1)).toMatchObject({ id: "custom-1", edited: true });
    expect(part.sections.at(-1)!.blocks).toHaveLength(2);
  });

  it("고친 항목을 먼저 보여주고, 원본 객체는 그대로", () => {
    const before = JSON.stringify(GUIDEBOOKS);
    const list = effectiveSectionsForType("hospital_delay", "ko", [{ ...changed, key: "waiting" }]);
    expect(list[0]).toMatchObject({ id: "waiting", edited: true });
    expect(JSON.stringify(GUIDEBOOKS)).toBe(before);
  });

  it("영어 화면에서는 고친 항목만 한국어로 보이고 번역 준비 중 표시", () => {
    expect(effectiveSection("en", "faq-waiting", [changed])).toMatchObject({ title: "대기가 길어지면", translationPending: true });
    expect(effectiveSection("en", "faq-late", [changed])?.title).toBe("How late counts as late?");
    expect(effectiveSection("ko", "faq-waiting", [changed])?.translationPending).toBe(false);
  });

  it("규정과 템플릿 수정", () => {
    const edits: DocEdit[] = [
      { doc: "manual", key: "hospital_delay", title: null, body: "새 규정", issueTypes: [] },
      { doc: "template", key: "schedule-late", title: null, body: "새 문구 {hospital}", issueTypes: [] },
    ];
    expect(effectiveRule("hospital_delay", "옛 규정", edits)).toEqual({ text: "새 규정", edited: true });
    expect(effectiveRule("late", "옛 규정", edits)).toEqual({ text: "옛 규정", edited: false });
    expect(effectiveTemplates(edits).find((t) => t.id === "schedule-late")).toMatchObject({ body: "새 문구 {hospital}", edited: true });
    expect(draftTitle("schedule-late", edits)).toBe("변경 안내 (기한 지남)");
  });

  it("비어 있는 값은 안전한 말로 채워요", () => {
    expect(fillTemplate("{hospital} {interpreter} 통역사님", { hospital: null, when: null, interpreter: null })).toBe("병원 담당 통역사님");
  });
});

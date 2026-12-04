/** 가이드북 연결: 이슈 유형 → 항목, PDF 주소 */
import type { TicketType } from "@/lib/db/types";
import { GUIDEBOOKS } from "./content";
import { GUIDE_PAGES } from "./pages";

/** 이슈 유형에 연결된 가이드북 항목 id (가이드북 순서). 없으면 빈 목록 */
export function guideSectionsForType(type: TicketType): string[] {
  return GUIDEBOOKS.ko.parts.flatMap((p) => p.sections).filter((s) => s.issueTypes?.includes(type)).map((s) => s.id);
}

/** 이슈 유형에 맞는 첫 항목. 연결된 항목이 없으면 null */
export function guideSectionForTicket(type: TicketType) {
  return guideSectionsForType(type)[0] ?? null;
}

/** PDF 주소. 구역을 주면 그 쪽으로 열어요 (쪽 이동은 PDF 뷰어가 지원할 때만 돼요) */
export function guidePdfUrl(locale: "ko" | "en", sectionId?: string) {
  const page = sectionId ? GUIDE_PAGES[locale][sectionId] : undefined;
  return `/guidebook/guidebook-${locale}.pdf${page ? `#page=${page}` : ""}`;
}

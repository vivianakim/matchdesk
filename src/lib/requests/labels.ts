/**
 * 요청 유입 경로 이름. 통역 요청은 병원이 보내요 (환자 직접 요청은 책임이 약해 받지 않음).
 * DB 값은 그대로: app = 병원이 온라인(파트너 채널)으로 보낸 요청, manual = 운영자가 전화 등으로 받아 입력한 요청
 */
import type { RequestSource } from "@/lib/db/types";

export const SOURCE_LABELS: Record<RequestSource, string> = {
  app: "병원 온라인 요청",
  manual: "운영자 입력 (전화 등)",
};

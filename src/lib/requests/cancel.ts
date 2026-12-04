/**
 * 병원 취소·환자 노쇼와 통역비 보전 (DB의 compensation_pct 와 같은 규칙, 날짜는 서울 기준)
 * 원칙: 요청한 병원이 책임지고, 시작이 가까울수록 많이 보전해요.
 * 비율은 설정 화면에서 바꾸는 값이고, 기본값은 가정이에요.
 * - 환자 노쇼: 기본 100%
 * - 병원 취소: 시작일 당일 기본 100%, 전날 50%, 그보다 전 0%
 * - 확정된 통역사가 없으면 보전할 사람이 없어 0%
 */
import { DAY, kstStartOfDay } from "@/lib/time";

export type CancelKind = "hospital_cancel" | "patient_no_show";

export const CANCEL_LABELS: Record<CancelKind, string> = {
  hospital_cancel: "병원 취소",
  patient_no_show: "환자 노쇼",
};

/** 보전 비율 (%) */
export type CompensationRatios = {
  noShow: number;
  sameDay: number;
  dayBefore: number;
  earlier: number;
};

export const DEFAULT_COMPENSATION_RATIOS: CompensationRatios = { noShow: 100, sameDay: 100, dayBefore: 50, earlier: 0 };

export const COMPENSATION_ITEMS: { key: keyof CompensationRatios; label: string; hint: string }[] = [
  { key: "noShow", label: "환자 노쇼", hint: "시작 1시간 전부터 처리" },
  { key: "sameDay", label: "병원 취소 · 당일", hint: "시작일 당일에 취소" },
  { key: "dayBefore", label: "병원 취소 · 전날", hint: "시작 전날에 취소" },
  { key: "earlier", label: "병원 취소 · 그보다 전", hint: "이틀 전 이상 취소" },
];

export function validateCompensationRatios(c: CompensationRatios): string | null {
  const v = [c.noShow, c.sameDay, c.dayBefore, c.earlier];
  if (v.some((n) => !Number.isInteger(n) || n < 0 || n > 100)) return "보전 비율은 0~100 정수로 적어 주세요";
  if (!(c.sameDay >= c.dayBefore && c.dayBefore >= c.earlier)) return "보전 비율은 당일 ≥ 전날 ≥ 그보다 전 순서여야 해요";
  return null;
}

type Window = "noShow" | "sameDay" | "dayBefore" | "earlier";

function windowOf(kind: CancelKind, startsAt: number, now: number): Window {
  if (kind === "patient_no_show") return "noShow";
  const days = Math.round((kstStartOfDay(startsAt) - kstStartOfDay(now)) / DAY);
  if (days <= 0) return "sameDay";
  if (days === 1) return "dayBefore";
  return "earlier";
}

export function compensationPct(
  kind: CancelKind,
  startsAt: number,
  now: number,
  hasInterpreter: boolean,
  ratios: CompensationRatios = DEFAULT_COMPENSATION_RATIOS
): number {
  if (!hasInterpreter) return 0;
  return ratios[windowOf(kind, startsAt, now)];
}

const WINDOW_TEXT: Record<Window, string> = {
  noShow: "환자 노쇼",
  sameDay: "시작일 당일 취소",
  dayBefore: "전날 취소",
  earlier: "이틀 전 이상 취소",
};

/** 지금 처리하면 어떤 규칙이 적용되는지 한 줄 설명 */
export function compensationRule(
  kind: CancelKind,
  startsAt: number,
  now: number,
  hasInterpreter: boolean,
  ratios: CompensationRatios = DEFAULT_COMPENSATION_RATIOS
) {
  if (!hasInterpreter) return "확정된 통역사가 없어 보전할 비용이 없어요";
  const w = windowOf(kind, startsAt, now);
  const pct = ratios[w];
  if (pct === 0) return `${WINDOW_TEXT[w]}라 보전 없이 취소돼요`;
  return `${WINDOW_TEXT[w]}라 통역비 ${pct}%를 병원이 보전해요`;
}

/** 환자 노쇼는 시작 1시간 전부터 */
export const canMarkPatientNoShow = (startsAt: number, now: number) => now >= startsAt - 60 * 60_000;

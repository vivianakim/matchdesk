/**
 * 요청 생성 규칙 (순수 함수): 병원 온라인 요청(가상) 고르기, 입력값 검사
 */
import type { Language, ProcedureSubcategoryId } from "@/lib/db/types";
import { HOSPITALS, LANGUAGE_DEMAND, NATIONALITIES, SUBCATEGORY_DEMAND } from "@/lib/seed/catalog";
import type { Rng } from "@/lib/seed/random";
import { DAY, MINUTE, kstStartOfDay, kstWeekday } from "@/lib/time";

export const MIN_DURATION = 10;
export const MAX_DURATION = 720;

export type RequestCatalog = {
  hospitals: { id: string; name: string }[];
  offered: { hospital_id: string; subcategory_id: ProcedureSubcategoryId }[];
  procedures: { id: string; name: string; subcategory_id: ProcedureSubcategoryId; default_minutes: number }[];
};

export type NewRequest = {
  hospitalId: string;
  procedureTypeId: string;
  startsAt: number;
  durationMinutes: number;
  language: Language;
  patientNationality: string;
  isFirstVisit: boolean;
};

/**
 * 병원이 온라인으로 통역을 요청한 것처럼 요청 하나를 골라요.
 * 시드와 같은 수요 분포를 쓰고, 시작은 데모 시각 1~6일 뒤 진료 시간 안 (일요일은 월요일로).
 */
export function pickVirtualRequest(rng: Rng, catalog: RequestCatalog, now: number): NewRequest {
  const demandOf = (name: string) => HOSPITALS.find((h) => h.name === name)?.demand ?? 1;
  const hospital = rng.weighted(catalog.hospitals.map((h) => [h, demandOf(h.name)] as const));

  const subs = catalog.offered.filter((o) => o.hospital_id === hospital.id).map((o) => o.subcategory_id);
  const sub = rng.weighted(subs.map((s) => [s, SUBCATEGORY_DEMAND[s] ?? 1] as const));
  const procedure = rng.pick(catalog.procedures.filter((p) => p.subcategory_id === sub));

  let day = kstStartOfDay(now) + rng.int(1, 6) * DAY;
  if (kstWeekday(day) === 0) day += DAY;

  const duration = procedure.default_minutes;
  const latestStart = Math.min(17 * 60 + 30, 19 * 60 + 30 - duration);
  const slots = Math.max(0, Math.floor((latestStart - 10 * 60) / 30));
  const startMinutes = 10 * 60 + rng.int(0, slots) * 30;

  const language = rng.weighted(LANGUAGE_DEMAND) as Language;
  return {
    hospitalId: hospital.id,
    procedureTypeId: procedure.id,
    startsAt: day + startMinutes * MINUTE,
    durationMinutes: duration,
    language,
    patientNationality: rng.weighted(NATIONALITIES[language] as readonly (readonly [string, number])[]),
    isFirstVisit: rng.chance(0.6),
  };
}

export function validateDuration(minutes: number): string | null {
  if (!Number.isInteger(minutes) || minutes < MIN_DURATION || minutes > MAX_DURATION) {
    return `소요시간은 ${MIN_DURATION}~${MAX_DURATION}분으로 적어 주세요`;
  }
  return null;
}

/** 운영자 입력 검사. 문제가 있으면 안내 문구 */
export function validateNewRequest(
  r: { hospitalId: string; procedureTypeId: string; startsAt: number | null; durationMinutes: number; patientNationality: string },
  now: number
): string | null {
  if (!r.hospitalId) return "병원을 골라 주세요";
  if (!r.procedureTypeId) return "시술을 골라 주세요";
  if (r.startsAt === null || Number.isNaN(r.startsAt)) return "시작 일시를 골라 주세요";
  if (r.startsAt <= now) return "시작 일시는 데모 시각보다 뒤여야 해요";
  const duration = validateDuration(r.durationMinutes);
  if (duration) return duration;
  if (!/^[A-Z]{2}$/.test(r.patientNationality)) return "환자 국적은 영문 두 글자로 적어 주세요 (예: JP)";
  return null;
}

/** 입력창 "2026-11-06T14:00" → 서울 시간 기준 epoch ms */
export function parseKstInput(value: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)) return null;
  const ms = Date.parse(`${value.slice(0, 16)}:00+09:00`);
  return Number.isNaN(ms) ? null : ms;
}

/** epoch ms → 입력창 값 (서울 시간) */
export function toKstInput(ms: number): string {
  return new Date(ms + 9 * 3_600_000).toISOString().slice(0, 16);
}

/** 언어별 기본 환자 국적 */
export const DEFAULT_NATIONALITY: Record<Language, string> = { en: "US", ja: "JP", zh: "CN", th: "TH" };

/** 펑크 사유 (mark_no_show DB 함수와 같은 목록) */
export const NO_SHOW_REASONS = [
  { code: "emergency", label: "당일 긴급 상황" },
  { code: "illness", label: "건강 문제" },
  { code: "no_contact", label: "연락 두절" },
  { code: "other", label: "기타" },
] as const;
export type NoShowReasonCode = (typeof NO_SHOW_REASONS)[number]["code"];

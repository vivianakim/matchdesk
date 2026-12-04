/**
 * 설정 값 검사 (화면·서버 공용 순수 함수). DB 함수 save_settings 와 같은 규칙이에요.
 */
import { DEFAULT_WEIGHTS, type MatchingWeights } from "@/lib/matching/types";
import { DEFAULT_GRADE_RATIOS } from "@/lib/interpreters/grades";
import type { Grade } from "@/lib/db/types";
import { DEFAULT_COMPENSATION_RATIOS, type CompensationRatios } from "@/lib/requests/cancel";

export type AppSettings = {
  weights: MatchingWeights;
  /** 미배정 알림 3단계 (시간, 큰 값부터) */
  unassignedHours: [number, number, number];
  /** 시작 몇 분 전까지 체크인이 없으면 체크인 누락 */
  checkinMinutes: number;
  /** 등급별 숙련도 비율 (%) */
  gradeRatios: Record<Grade, number>;
  /** 병원 취소·환자 노쇼 통역비 보전 비율 (%, 기본값은 가정) */
  compensationRatios: CompensationRatios;
};

export const DEFAULT_SETTINGS: AppSettings = {
  weights: DEFAULT_WEIGHTS,
  unassignedHours: [72, 24, 6],
  checkinMinutes: 30,
  gradeRatios: DEFAULT_GRADE_RATIOS,
  compensationRatios: DEFAULT_COMPENSATION_RATIOS,
};

export const WEIGHT_ITEMS: { key: keyof MatchingWeights; label: string; hint: string }[] = [
  { key: "hospitalExperience", label: "병원 경험", hint: "이 병원 방문 횟수 (5회 이상이면 만점)" },
  { key: "workload", label: "업무량 균형", hint: "이번 주 배정이 적을수록 높음 (5건 이상이면 0점)" },
  { key: "proficiency", label: "숙련도", hint: "언어 등급별 비율 (아래 등급 비율에서 조절)" },
  { key: "specialty", label: "전문 분야", hint: "세부 분야 일치 100%, 대분류만 일치 약 53%" },
  { key: "reliability", label: "신뢰도", hint: "최근 90일 펑크·확정 후 취소·늦은 체크인 (50점 이하 0점 ~ 100점 만점)" },
  { key: "distance", label: "거리", hint: "직전 일정 병원 또는 활동 지역에서 가까울수록 (15km 이상이면 0점)" },
  { key: "rating", label: "평점", hint: "3.0 이하 0점 ~ 5.0 만점" },
];

export const weightSum = (w: MatchingWeights) => Object.values(w).reduce((s, n) => s + n, 0);

export function validateWeights(w: MatchingWeights): string | null {
  if (Object.values(w).some((n) => !Number.isInteger(n) || n < 0)) return "가중치는 0 이상의 정수로 적어 주세요";
  const sum = weightSum(w);
  if (sum !== 100) return `가중치 합계가 100이어야 해요 (지금 ${sum})`;
  return null;
}

export function validateGradeRatios(g: Record<Grade, number>): string | null {
  const v = [g.S, g.A, g.B, g.C];
  if (v.some((n) => !Number.isInteger(n) || n < 0 || n > 100)) return "등급 비율은 0~100 정수로 적어 주세요";
  if (!(g.S >= g.A && g.A >= g.B && g.B >= g.C)) return "등급 비율은 S ≥ A ≥ B ≥ C 순서여야 해요";
  return null;
}

export function validateAlerts(hours: number[], minutes: number): string | null {
  if (hours.length !== 3 || hours.some((h) => !Number.isInteger(h))) return "미배정 알림 시간은 정수로 적어 주세요";
  if (!(hours[0] > hours[1] && hours[1] > hours[2])) return "미배정 알림 시간은 1단계 > 2단계 > 3단계 순서여야 해요";
  if (hours[2] < 1 || hours[0] > 336) return "미배정 알림 시간은 1~336시간으로 적어 주세요";
  if (!Number.isInteger(minutes) || minutes < 5 || minutes > 180) return "체크인 누락 기준은 5~180분으로 적어 주세요";
  return null;
}

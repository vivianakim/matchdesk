/**
 * 통역사 등급과 숙련도 기준 (가정). 실제 기준을 모르니 예시로 세우고 화면에도 (가정)이라고 표시해요.
 * 통역은 외국어와 한국어를 모두 해야 해서 두 언어 실력 + 의료통역 교육 + 현장 경험을 함께 봐요.
 * 등급은 언어마다 따로 매겨요 (예: 영어 S · 일본어 B).
 */
import type { Grade } from "@/lib/db/types";

export type GradeCriteria = {
  grade: Grade;
  language: { ko: string; en: string };
  training: { ko: string; en: string };
  experience: { ko: string; en: string };
  scope: { ko: string; en: string };
};

export const GRADE_CRITERIA: GradeCriteria[] = [
  {
    grade: "S",
    language: {
      ko: "원어민 수준 + 상대 언어 최상위 (예: OPIc AL, JLPT N1, HSK 6급, TOPIK 6급)",
      en: "Native level + top level in the other language (e.g. OPIc AL, JLPT N1, HSK 6, TOPIK 6)",
    },
    training: { ko: "의료통역능력검정 또는 국제의료관광코디네이터 자격", en: "Medical interpreter or international healthcare coordinator certificate" },
    experience: { ko: "의료통역 2년 이상 또는 누적 300건 이상", en: "2+ years or 300+ sessions" },
    scope: { ko: "모든 진료, 수술, 동의서 설명", en: "All visits, surgery, consent explanations" },
  },
  {
    grade: "A",
    language: { ko: "상위 (OPIc IH, JLPT N1, HSK 5~6급, TOPIK 5급 이상)", en: "Advanced (OPIc IH, JLPT N1, HSK 5–6, TOPIK 5+)" },
    training: { ko: "의료통역 교육 이수", en: "Medical interpreting course completed" },
    experience: { ko: "1년 이상 또는 100건 이상", en: "1+ year or 100+ sessions" },
    scope: { ko: "모든 진료, 수술", en: "All visits, surgery" },
  },
  {
    grade: "B",
    language: { ko: "중상 (OPIc IM, JLPT N2, HSK 5급, TOPIK 4급 이상)", en: "Upper-intermediate (OPIc IM, JLPT N2, HSK 5, TOPIK 4+)" },
    training: { ko: "의료통역 교육 이수", en: "Medical interpreting course completed" },
    experience: { ko: "1년 미만", en: "Under 1 year" },
    scope: { ko: "일반 진료·시술 상담 (수술 제외)", en: "General visits and procedure consults (no surgery)" },
  },
  {
    grade: "C",
    language: { ko: "중급", en: "Intermediate" },
    training: { ko: "입문 교육 중", en: "In the introductory course" },
    experience: { ko: "신규", en: "New" },
    scope: { ko: "접수·안내·간단한 상담, 처음 몇 건은 멘토와 함께", en: "Reception, guidance, simple consults; first few with a mentor" },
  },
];

export const GRADE_CRITERIA_BY_GRADE = Object.fromEntries(GRADE_CRITERIA.map((g) => [g.grade, g])) as Record<Grade, GradeCriteria>;

/** 숙련도 점수 기본 비율 (%). 설정에서 바꿀 수 있어요 */
export const DEFAULT_GRADE_RATIOS: Record<Grade, number> = { S: 100, A: 75, B: 50, C: 25 };

/** 한 단계 올라가는 조건 (가정). 자격·교육은 데이터가 없어 "확인 필요"로만 보여 줘요 */
export type PromotionRule = {
  from: Grade;
  to: Grade;
  sessions: number;
  reliability: number;
  rating: number | null;
  other: { ko: string; en: string };
};

export const PROMOTION_RULES: PromotionRule[] = [
  { from: "C", to: "B", sessions: 5, reliability: 80, rating: null, other: { ko: "교육 수료 + 멘토 동행 5건", en: "Course completed + 5 sessions with a mentor" } },
  { from: "B", to: "A", sessions: 100, reliability: 80, rating: 4.5, other: { ko: "의료통역 교육 이수", en: "Medical interpreting course" } },
  { from: "A", to: "S", sessions: 300, reliability: 90, rating: 4.7, other: { ko: "의료통역능력검정 등 자격", en: "Medical interpreter certificate" } },
];

export const DEMOTION_NOTE = {
  ko: "신뢰도가 크게 떨어지거나(60점 미만) 의료 용어 관련 이슈가 반복되면 한 단계 내려갈 수 있어요.",
  en: "A grade can drop one level if reliability falls below 60 or terminology issues repeat.",
};

export type PromotionProgress = {
  rule: PromotionRule;
  checks: { key: "sessions" | "reliability" | "rating"; ok: boolean; have: number | null; need: number }[];
  ready: boolean;
};

/** 다음 등급까지: S면 null */
export function nextGradeProgress(grade: Grade, sessions: number, reliability: number, rating: number | null): PromotionProgress | null {
  const rule = PROMOTION_RULES.find((p) => p.from === grade);
  if (!rule) return null;
  const checks: PromotionProgress["checks"] = [
    { key: "sessions", ok: sessions >= rule.sessions, have: sessions, need: rule.sessions },
    { key: "reliability", ok: reliability >= rule.reliability, have: reliability, need: rule.reliability },
  ];
  if (rule.rating !== null) checks.push({ key: "rating", ok: rating !== null && rating >= rule.rating, have: rating, need: rule.rating });
  return { rule, checks, ready: checks.every((c) => c.ok) };
}

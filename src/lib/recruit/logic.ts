/**
 * 모집 후 점수 확정 (화면·DB와 분리한 순수 함수)
 *
 * 현장은 급한 요청이 많아 해당 언어 통역사 모두에게 보내고 선착순으로 배정해요.
 * 그러면 빨리 누르는 소수에게 일이 몰려요. MatchDesk는 모두에게 보내되 짧은 시간 동안 지원을 받고,
 * 마감되면 점수(업무량 균형 포함)가 가장 높은 지원자를 확정해요. 2·3위는 예비 순서로 남겨요.
 */
import { HOUR, MINUTE } from "@/lib/time";
import { createRng } from "@/lib/seed/random";

/** 모집 시간 (가정): 시작까지 남은 시간이 짧을수록 짧게, 1시간 미만이면 첫 지원자 바로 확정 */
export const RECRUIT_WINDOWS: { minHoursLeft: number; minutes: number; label: string }[] = [
  { minHoursLeft: 24, minutes: 10, label: "24시간 이상" },
  { minHoursLeft: 3, minutes: 5, label: "3~24시간" },
  { minHoursLeft: 1, minutes: 2, label: "1~3시간" },
  { minHoursLeft: -Infinity, minutes: 0, label: "1시간 미만 (첫 지원자 바로 확정)" },
];

export function recruitWindowMinutes(startsAt: number, now: number) {
  const hoursLeft = (startsAt - now) / HOUR;
  return RECRUIT_WINDOWS.find((w) => hoursLeft >= w.minHoursLeft)!.minutes;
}

/** 예비 순서는 2명까지 */
export const STANDBY_COUNT = 2;

export type Applicant = { interpreterId: string; appliedAt: number; score: number };

/**
 * 확정자와 예비 순서: 점수가 높은 순, 같으면 먼저 지원한 순.
 * 바로 확정(모집 시간 0)이면 점수와 상관없이 먼저 지원한 사람.
 */
export function rankApplicants(applicants: Applicant[], instant = false) {
  const sorted = [...applicants].sort((a, b) =>
    instant ? a.appliedAt - b.appliedAt || b.score - a.score : b.score - a.score || a.appliedAt - b.appliedAt
  );
  return { winner: sorted[0] ?? null, standby: sorted.slice(1, 1 + STANDBY_COUNT), order: sorted };
}

/**
 * 데모용 가상 지원자: 조건 맞는 통역사 중 일부가 모집 시간 안에 지원해요.
 * 같은 요청은 늘 같은 결과 (요청 id로 난수 시작값). 절반 남짓은 바로, 나머지는 마감 전까지 흩어져서.
 */
export function simulateApplicants(eligibleIds: string[], requestId: string, now: number, windowMinutes: number) {
  if (eligibleIds.length === 0) return [];
  const rng = createRng(hash(requestId));
  const want = Math.max(1, Math.min(eligibleIds.length, Math.round(eligibleIds.length * (0.3 + rng.next() * 0.3))));
  const shuffled = rng.shuffle(eligibleIds).slice(0, want);
  return shuffled.map((interpreterId, i) => {
    const immediate = windowMinutes === 0 || i < Math.ceil(want / 2);
    const offset = immediate ? 0 : Math.round(rng.next() * Math.max(1, windowMinutes - 1)) * MINUTE + MINUTE;
    return { interpreterId, appliedAt: now + offset };
  });
}

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  return h;
}

/** 모집 상태 (화면 표시용) */
export type RecruitState = "idle" | "open" | "closed";
export function recruitState(r: { recruitClosesAt: number | null; recruitClosedAt: number | null }): RecruitState {
  if (r.recruitClosesAt === null) return "idle";
  return r.recruitClosedAt === null ? "open" : "closed";
}

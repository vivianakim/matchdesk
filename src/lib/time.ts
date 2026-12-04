/** 서울 시간 기준 날짜 계산 (서버·브라우저 시간대와 무관하게 같은 결과) */

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
const KST_OFFSET = 9 * HOUR;

/** 서울 시간 y-m-d h:mm → epoch ms */
export function kst(y: number, m: number, d: number, h = 0, min = 0) {
  return Date.UTC(y, m - 1, d, h, min) - KST_OFFSET;
}

/** 0=일 ~ 6=토 */
export const kstWeekday = (ms: number) => new Date(ms + KST_OFFSET).getUTCDay();

/** 자정부터 지난 분 */
export const kstMinutes = (ms: number) => {
  const d = new Date(ms + KST_OFFSET);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
};

/** 그 날 서울 시간 00:00 */
export const kstStartOfDay = (ms: number) => ms - (((ms + KST_OFFSET) % DAY) + DAY) % DAY;

/** 그 주 월요일 서울 시간 00:00 */
export const kstStartOfWeek = (ms: number) => kstStartOfDay(ms) - ((kstWeekday(ms) + 6) % 7) * DAY;

/** "HH:MM" → 분 */
export const hhmmToMinutes = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));

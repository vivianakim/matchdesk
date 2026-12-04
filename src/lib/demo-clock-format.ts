/** 데모 시각 표시 형식 (서버·브라우저 공용, 서울 시간 기준) */

const WEEKDAYS_KO = ["일", "월", "화", "수", "목", "금", "토"];
const WEEKDAYS_EN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** 서울 시간 기준으로 날짜 조각을 꺼냄 (서버·브라우저 시간대와 무관하게 같은 결과) */
function seoulParts(ms: number) {
  const d = new Date(ms + 9 * 60 * 60_000);
  return {
    month: d.getUTCMonth(),
    day: d.getUTCDate(),
    weekday: d.getUTCDay(),
    hh: String(d.getUTCHours()).padStart(2, "0"),
    mm: String(d.getUTCMinutes()).padStart(2, "0"),
  };
}

/** 예: "11월 5일 (목) 09:00" / "Thu, Nov 5 09:00" */
export function formatDemoTime(ms: number, locale: "ko" | "en" = "ko") {
  const p = seoulParts(ms);
  if (locale === "en") return `${WEEKDAYS_EN[p.weekday]}, ${MONTHS_EN[p.month]} ${p.day} ${p.hh}:${p.mm}`;
  return `${p.month + 1}월 ${p.day}일 (${WEEKDAYS_KO[p.weekday]}) ${p.hh}:${p.mm}`;
}

/** 카드용 짧은 형식. 예: "11/5 (목) 13:30" / "11/5 (Thu) 13:30" */
export function formatShortTime(ms: number, locale: "ko" | "en" = "ko") {
  const p = seoulParts(ms);
  const wd = locale === "en" ? WEEKDAYS_EN[p.weekday] : WEEKDAYS_KO[p.weekday];
  return `${p.month + 1}/${p.day} (${wd}) ${p.hh}:${p.mm}`;
}

/** 시각만. 예: "13:30" */
export function formatClock(ms: number) {
  const p = seoulParts(ms);
  return `${p.hh}:${p.mm}`;
}

/** 예: 30 → "30분", 180 → "3시간", 1440 → "1일" */
export function formatDuration(minutes: number) {
  if (minutes % 1440 === 0) return `${minutes / 1440}일`;
  if (minutes % 60 === 0) return `${minutes / 60}시간`;
  return `${minutes}분`;
}

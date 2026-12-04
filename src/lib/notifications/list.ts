/**
 * 알림 목록 갱신 (화면과 분리한 순수 함수)
 */
import type { NotificationRow } from "./messages";

const LIMIT = 50;
const newestFirst = (a: NotificationRow, b: NotificationRow) => Date.parse(b.created_at) - Date.parse(a.created_at);

/** 실시간 UPDATE 반영: 지운 알림은 빼고, 되돌린 알림은 제자리(최신순)에 다시 넣음 */
export function applyNotificationUpdate(list: NotificationRow[], n: NotificationRow): NotificationRow[] {
  if (n.dismissed_at) return list.filter((x) => x.id !== n.id);
  if (list.some((x) => x.id === n.id)) return list.map((x) => (x.id === n.id ? n : x));
  return [...list, n].sort(newestFirst).slice(0, LIMIT);
}

/** "읽은 알림 지우기" 대상 */
export const readIds = (list: NotificationRow[]) => list.filter((n) => n.read_at && !n.dismissed_at).map((n) => n.id);

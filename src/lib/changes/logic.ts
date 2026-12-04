/**
 * 정책·현장 변화 기록 (화면과 분리한 순수 함수)
 */
import type { TicketType } from "@/lib/db/types";
import type { DocKind } from "@/lib/docs/current";
import { DAY } from "@/lib/time";

export type ChangeSource = "policy" | "field";
export type AudienceKind = "all" | "language" | "hospital";

export type ChangeItem = { doc: DocKind; key: string; title: string; before_title: string | null; before: string; after: string };

export type PolicyChange = {
  id: string;
  source: ChangeSource;
  ticketType: TicketType | null;
  reason: string;
  summary: string;
  effectiveAt: number;
  notify: boolean;
  audienceKind: AudienceKind | null;
  audienceValue: string | null;
  items: ChangeItem[];
  registeredAt: number;
  renotifiedAt: number | null;
  acks: { interpreterId: string; name: string; ackedAt: number | null }[];
};

export const SOURCE_LABELS: Record<ChangeSource, string> = { policy: "정책 변경", field: "현장 데이터" };

/** 확인 현황. 알림을 보내지 않았으면 null */
export function ackStats(c: Pick<PolicyChange, "notify" | "acks">) {
  if (!c.notify) return null;
  const acked = c.acks.filter((a) => a.ackedAt !== null).length;
  const total = c.acks.length;
  return {
    total,
    acked,
    rate: total === 0 ? 0 : Math.round((acked / total) * 1000) / 10,
    pending: c.acks.filter((a) => a.ackedAt === null),
  };
}

export const isScheduled = (c: Pick<PolicyChange, "effectiveAt">, now: number) => c.effectiveAt > now;

/** 대시보드 "변화 반영": 최근 30일 등록 건수(출처별)와 알림 보낸 변경의 평균 확인률 */
export function changeSummary(changes: PolicyChange[], now: number) {
  const recent = changes.filter((c) => c.registeredAt > now - 30 * DAY && c.registeredAt <= now);
  const rates = recent.map(ackStats).filter((s): s is NonNullable<ReturnType<typeof ackStats>> => s !== null && s.total > 0);
  return {
    policy: recent.filter((c) => c.source === "policy").length,
    field: recent.filter((c) => c.source === "field").length,
    notified: rates.length,
    averageRate: rates.length === 0 ? null : Math.round((rates.reduce((s, r) => s + r.rate, 0) / rates.length) * 10) / 10,
  };
}

export type DiffPart = { text: string; type: "same" | "add" | "del" };

/** 단어 단위 비교: 변경 전·후에서 바뀐 부분만 표시하려고 써요 */
export function wordDiff(before: string, after: string): { before: DiffPart[]; after: DiffPart[] } {
  const a = before.split(/(\s+)/).filter(Boolean);
  const b = after.split(/(\s+)/).filter(Boolean);
  const dp = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  }
  const left: DiffPart[] = [];
  const right: DiffPart[] = [];
  const push = (list: DiffPart[], text: string, type: DiffPart["type"]) => {
    const last = list[list.length - 1];
    if (last && last.type === type) last.text += text;
    else list.push({ text, type });
  };
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      push(left, a[i], "same");
      push(right, b[j], "same");
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      push(left, a[i++], "del");
    } else {
      push(right, b[j++], "add");
    }
  }
  while (i < a.length) push(left, a[i++], "del");
  while (j < b.length) push(right, b[j++], "add");
  return { before: left, after: right };
}

/** 문장 단위로 나눔 (줄바꿈과 . ? ! 뒤 공백 기준) */
export function splitSentences(text: string): string[] {
  return text
    .split(/\n+/)
    .flatMap((line) => line.split(/(?<=[.?!])\s+/))
    .map((s) => s.trim())
    .filter(Boolean);
}

export type ChangedLine =
  /** 문장 안 일부가 바뀜: 전·후 단어 비교 */
  | { kind: "changed"; before: DiffPart[]; after: DiffPart[] }
  | { kind: "added"; text: string }
  | { kind: "removed"; text: string };

/**
 * 바뀐 문장만 뽑기 (변경 이력에서 "바뀐 부분"으로 먼저 보여 줌).
 * 같은 문장은 빼고, 같은 자리에서 빠지고 들어온 문장은 짝지어 단어 단위로 비교해요.
 */
export function changedLines(before: string, after: string): { lines: ChangedLine[]; unchanged: number } {
  const a = splitSentences(before);
  const b = splitSentences(after);
  const dp = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  }
  const lines: ChangedLine[] = [];
  let unchanged = 0;
  let removed: string[] = [];
  let added: string[] = [];
  const flush = () => {
    const n = Math.min(removed.length, added.length);
    for (let k = 0; k < n; k++) {
      const d = wordDiff(removed[k], added[k]);
      lines.push({ kind: "changed", before: d.before, after: d.after });
    }
    for (const t of removed.slice(n)) lines.push({ kind: "removed", text: t });
    for (const t of added.slice(n)) lines.push({ kind: "added", text: t });
    removed = [];
    added = [];
  };
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      flush();
      unchanged++;
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) removed.push(a[i++]);
    else added.push(b[j++]);
  }
  removed.push(...a.slice(i));
  added.push(...b.slice(j));
  flush();
  return { lines, unchanged };
}

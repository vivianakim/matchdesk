/**
 * 문의·이슈함 계산 (화면과 분리한 순수 함수)
 */
import type { ReplyMethod, TicketType } from "@/lib/db/types";

export const IMPROVEMENT_THRESHOLD = 3; // 같은 유형에서 신호가 합쳐서 이만큼 쌓이면 개선 후보

export type TicketFilterRow = {
  id: string;
  source: "hospital" | "interpreter" | "system";
  type: TicketType;
  urgency: "normal" | "urgent";
  status: "open" | "in_progress" | "resolved";
  handling: "as_rule" | "exception" | null;
  resolutionNote: string | null;
  reportedAt: number;
  resolvedAt: number | null;
};

export type StatusFilter = "active" | "open" | "in_progress" | "resolved" | "all";
export type SourceFilter = "all" | "hospital" | "interpreter";

/** 출처 필터: 시스템 자동 이슈(체크인 누락)는 통역사 쪽으로 봐요 */
export function filterTickets<T extends TicketFilterRow>(rows: T[], status: StatusFilter, source: SourceFilter) {
  return rows.filter((t) => {
    if (status === "active" && t.status === "resolved") return false;
    if (status !== "active" && status !== "all" && t.status !== status) return false;
    if (source === "hospital" && t.source !== "hospital") return false;
    if (source === "interpreter" && t.source === "hospital") return false;
    return true;
  });
}

/** 정렬: 처리 안 된 것 먼저, 그 안에서 긴급 먼저, 최신 먼저. 완료는 최근 처리한 것 먼저 */
export function sortTickets<T extends TicketFilterRow>(rows: T[]) {
  return [...rows].sort((a, b) => {
    const doneA = a.status === "resolved" ? 1 : 0;
    const doneB = b.status === "resolved" ? 1 : 0;
    if (doneA !== doneB) return doneA - doneB;
    if (doneA === 1) return (b.resolvedAt ?? 0) - (a.resolvedAt ?? 0);
    if (a.urgency !== b.urgency) return a.urgency === "urgent" ? -1 : 1;
    return b.reportedAt - a.reportedAt;
  });
}

/** 신호를 세는 데 필요한 문의 정보 */
export type SignalTicket = {
  id: string;
  type: TicketType;
  memo: string | null;
  handling: "as_rule" | "exception" | null;
  resolutionNote: string | null;
  reportedAt: number;
  resolvedAt: number | null;
  exceptionCleared: boolean;
  reply: {
    draftId: string | null;
    method: ReplyMethod;
    text: string;
    at: number;
    signalCleared: boolean;
  } | null;
};

export type SignalKind = "exception" | "edited" | "no_draft";

export type Signal = {
  kind: SignalKind;
  ticketId: string;
  at: number;
  memo: string | null;
  /** 예외 사유 */
  note: string | null;
  sentText: string | null;
  draftId: string | null;
};

export type ImprovementStat = {
  type: TicketType;
  exceptions: number;
  edited: number;
  noDraft: number;
  total: number;
  isCandidate: boolean;
  /** 시간순 */
  signals: Signal[];
};

/**
 * 개선 신호: 같은 이슈 유형에서 예외 적용, 초안 수정, 초안 없음을 합쳐서 세요.
 * 합쳐서 3회 이상이면 개선 후보. 개선을 반영하면(cleared) 카운트에서 빠져요.
 */
export function improvementStats(rows: SignalTicket[]): ImprovementStat[] {
  const byType = new Map<TicketType, Signal[]>();
  const add = (type: TicketType, s: Signal) => {
    if (!byType.has(type)) byType.set(type, []);
    byType.get(type)!.push(s);
  };

  for (const t of rows) {
    const base = {
      ticketId: t.id,
      memo: t.memo,
      note: null,
      sentText: t.reply?.text ?? null,
      draftId: t.reply?.draftId ?? null,
    };
    if (t.handling === "exception" && !t.exceptionCleared) {
      add(t.type, { ...base, kind: "exception", at: t.resolvedAt ?? t.reportedAt, note: t.resolutionNote });
    }
    if (t.reply && !t.reply.signalCleared && (t.reply.method === "edited" || t.reply.method === "no_draft")) {
      add(t.type, { ...base, kind: t.reply.method, at: t.reply.at });
    }
  }

  return [...byType]
    .map(([type, signals]) => {
      const count = (k: SignalKind) => signals.filter((s) => s.kind === k).length;
      return {
        type,
        exceptions: count("exception"),
        edited: count("edited"),
        noDraft: count("no_draft"),
        total: signals.length,
        isCandidate: signals.length >= IMPROVEMENT_THRESHOLD,
        signals: [...signals].sort((a, b) => a.at - b.at),
      };
    })
    .sort((a, b) => b.total - a.total);
}

/** "예외 2 · 초안 수정 1" */
export function signalSummary(s: Pick<ImprovementStat, "exceptions" | "edited" | "noDraft">) {
  return [
    s.exceptions > 0 && `예외 ${s.exceptions}`,
    s.edited > 0 && `초안 수정 ${s.edited}`,
    s.noDraft > 0 && `초안 없음 ${s.noDraft}`,
  ]
    .filter(Boolean)
    .join(" · ");
}

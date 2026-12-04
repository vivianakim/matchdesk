"use client";

import { CANCEL_LABELS } from "@/lib/requests/cancel";
import { cn } from "@/lib/utils";
import type { BoardRequest } from "@/lib/board/use-board";
import type { ColumnKey } from "@/lib/board/columns";
import { formatClock, formatShortTime } from "@/lib/demo-clock";
import { LANGUAGE_NAMES } from "@/lib/db/taxonomy";
import { formatTimeLeft, urgencyOf, URGENCY_STYLES } from "@/lib/urgency";

const BAR: Record<Exclude<ColumnKey, "unassigned">, string> = {
  assigned: "bg-assigned",
  in_progress: "bg-in-progress",
  completed: "bg-done",
};

export function RequestCard({
  r,
  column,
  now,
  selected,
  onSelect,
}: {
  r: BoardRequest;
  column: ColumnKey;
  now: number;
  selected: boolean;
  onSelect: () => void;
}) {
  const urgency = column === "unassigned" ? URGENCY_STYLES[urgencyOf(r.startsAt, now)] : null;
  const done = column === "completed";

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={cn(
        "relative w-full overflow-hidden rounded-xl border bg-background p-3 pl-4 text-left transition-colors hover:bg-surface",
        selected && "border-primary ring-1 ring-primary"
      )}
    >
      <span className={cn("absolute inset-y-0 left-0 w-1", urgency ? urgency.bar : BAR[column as keyof typeof BAR])} />

      <div className="flex items-start justify-between gap-2">
        <p className={cn("truncate font-semibold", done && "text-muted-foreground")}>
          {r.hospital.name} · {LANGUAGE_NAMES[r.language].ko}
        </p>
        {urgency && (
          <span className={cn("shrink-0 text-xs font-semibold", urgency.text)}>{formatTimeLeft(r.startsAt, now)}</span>
        )}
      </div>

      <p className="mt-0.5 truncate text-[13px] text-muted-foreground">
        {formatShortTime(r.startsAt)} · {r.procedure.name}
      </p>

      <CardFooter r={r} column={column} now={now} />
    </button>
  );
}

function CardFooter({ r, column, now }: { r: BoardRequest; column: ColumnKey; now: number }) {
  if (column === "unassigned") {
    const rc = r.recruit;
    const tags = [
      rc && rc.closedAt === null && {
        label: `모집 중 · 지원 ${rc.appliedAt.filter((t) => t <= now).length}`,
        className: "bg-primary-soft text-primary-hover font-semibold",
      },
      rc && rc.closedAt !== null && { label: "지원자 없이 마감", className: "bg-caution-soft text-caution" },
      !rc && r.declinedCount > 0 && { label: "재배정 필요", className: "bg-caution-soft text-caution" },
      r.procedure.isSurgery && { label: "수술", className: "bg-muted text-foreground" },
      r.isFirstVisit && { label: "첫 방문", className: "bg-muted text-foreground" },
    ].filter(Boolean) as { label: string; className: string }[];
    if (!tags.length) return null;
    return (
      <div className="mt-2 flex flex-wrap gap-1">
        {tags.map((t) => (
          <span key={t.label} className={cn("rounded-md px-1.5 py-0.5 text-[11px]", t.className)}>
            {t.label}
          </span>
        ))}
      </div>
    );
  }

  if (column === "assigned") {
    const waiting = r.active?.status === "proposed";
    return (
      <div className="mt-2 flex items-center justify-between text-xs">
        <span className="font-semibold">{r.active?.interpreterName}</span>
        <span className={cn("rounded-md px-1.5 py-0.5", waiting ? "bg-caution-soft text-caution" : "bg-primary-soft text-primary-hover")}>
          {waiting ? "수락 대기" : "확정"}
        </span>
      </div>
    );
  }

  if (column === "in_progress") {
    return (
      <div className="mt-2 flex items-center justify-between text-xs">
        <span className="flex items-center gap-1.5 font-semibold">
          <span className="size-1.5 rounded-full bg-in-progress" />
          {r.active?.interpreterName}
        </span>
        {r.checkin?.checkedInAt && <span className="text-muted-foreground">체크인 {formatClock(r.checkin.checkedInAt)}</span>}
      </div>
    );
  }

  // 병원 취소·환자 노쇼
  if (r.cancel) {
    return (
      <p className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        <span className="rounded-md bg-muted px-1.5 py-0.5 font-semibold text-foreground">{CANCEL_LABELS[r.cancel.kind]}</span>
        {r.cancel.pct > 0 ? <span className="font-semibold text-primary-hover">보전 {r.cancel.pct}%</span> : <span>보전 없음</span>}
        {r.cancel.interpreterName && <span>· {r.cancel.interpreterName}</span>}
      </p>
    );
  }

  // 완료
  return (
    <p className="mt-2 text-xs text-done-text">
      {r.active ? (
        <>
          {r.active.interpreterName}
          {r.checkin?.checkedOutAt && ` · 체크아웃 ${formatClock(r.checkin.checkedOutAt)}`}
        </>
      ) : (
        "통역 없이 진행"
      )}
    </p>
  );
}

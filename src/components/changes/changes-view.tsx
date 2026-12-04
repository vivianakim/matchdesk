"use client";

import * as React from "react";
import { toast } from "sonner";
import {
  BarChart3Icon,
  BellRingIcon,
  ChevronDownIcon,
  Columns2Icon,
  FileTextIcon,
  Loader2Icon,
  MessageCircleQuestionIcon,
  PencilLineIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { formatClock, formatShortTime, useDemoClock } from "@/lib/demo-clock";
import { LANGUAGE_NAMES } from "@/lib/db/taxonomy";
import type { Language } from "@/lib/db/types";
import { getBrowserSupabase } from "@/lib/supabase/browser";
import { DOC_LABELS } from "@/lib/docs/current";
import { kstStartOfDay } from "@/lib/time";
import { formatDayLabel } from "@/lib/board/calendar";
import {
  ackStats,
  changedLines,
  changeSummary,
  isScheduled,
  SOURCE_LABELS,
  wordDiff,
  type ChangeItem,
  type ChangeSource,
  type DiffPart,
  type PolicyChange,
} from "@/lib/changes/logic";
import { usePolicyChanges } from "@/lib/changes/use-changes";
import { TICKET_TYPE_LABELS } from "@/lib/tickets/playbook";
import { renotifyPolicyChange } from "@/app/actions/changes";

type Filter = "all" | ChangeSource | "unacked";
const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "전체" },
  { key: "policy", label: "정책 변경" },
  { key: "field", label: "현장 데이터" },
  { key: "unacked", label: "미확인 있음" },
];

const hasPending = (c: PolicyChange) => (ackStats(c)?.pending.length ?? 0) > 0;

/** 변경 이력: 바뀐 부분을 먼저, 그다음 이유·시행·확인 현황 */
export function ChangesView() {
  const changes = usePolicyChanges();
  const { now } = useDemoClock();
  const [filter, setFilter] = React.useState<Filter>("all");
  const hospitalNames = useHospitalNames();
  const rows = changes?.filter((c) => (filter === "all" ? true : filter === "unacked" ? hasPending(c) : c.source === filter)) ?? null;

  // 날짜별로 묶기 (등록 시각 기준, 최신 날짜가 위)
  const groups = React.useMemo(() => {
    if (!rows) return null;
    const map = new Map<number, PolicyChange[]>();
    for (const c of [...rows].sort((x, y) => y.registeredAt - x.registeredAt)) {
      const d = kstStartOfDay(c.registeredAt);
      map.set(d, [...(map.get(d) ?? []), c]);
    }
    return [...map.entries()];
  }, [rows]);

  // 저장하고 넘어오면 주소의 변경으로 스크롤해 강조해요
  const [focused] = React.useState<string | null>(() =>
    typeof window === "undefined" ? null : window.location.hash.replace("#change-", "") || null
  );
  const ready = changes !== null;
  React.useEffect(() => {
    if (ready && focused) document.getElementById(`change-${focused}`)?.scrollIntoView({ block: "start" });
  }, [ready, focused]);

  return (
    <div className="max-w-4xl space-y-5 pb-6">
      <div>
        <h1 className="text-xl font-semibold">변경 이력</h1>
        <p className="mt-1 text-[13px] text-muted-foreground">
          매뉴얼과 가이드북이 무엇이, 왜 바뀌었는지와 통역사 확인 현황을 봐요. 정책 변경은 운영자가 직접 고친 것, 현장 데이터는 개선 후보에서 반영한 것이에요.
        </p>
      </div>

      <Summary changes={changes} now={now} />

      <div role="tablist" aria-label="보기" className="flex w-fit max-w-full overflow-x-auto rounded-lg border bg-surface p-0.5">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            role="tab"
            aria-selected={filter === f.key}
            onClick={() => setFilter(f.key)}
            className={cn(
              "whitespace-nowrap rounded-md px-2.5 py-1 text-xs transition-colors",
              filter === f.key ? "bg-background font-semibold text-foreground shadow-xs ring-1 ring-border" : "text-muted-foreground hover:text-foreground"
            )}
          >
            {f.label}
            {f.key === "unacked" && changes && <span className="ml-1 tabular-nums">{changes.filter(hasPending).length}</span>}
          </button>
        ))}
      </div>

      {!groups ? (
        <Skeleton className="h-64 rounded-xl" />
      ) : groups.length === 0 ? (
        <p className="rounded-xl border border-dashed bg-surface px-6 py-14 text-center text-muted-foreground">
          {filter === "unacked" ? "모든 통역사가 확인했어요" : "아직 등록된 변경이 없어요"}
        </p>
      ) : (
        <ol className="relative space-y-6 border-l pl-5 sm:pl-6">
          {groups.map(([day, list]) => (
            <li key={day} className="space-y-3">
              <p className="relative flex items-center gap-2 text-[13px] font-semibold">
                <span className="absolute -left-[27px] size-2.5 rounded-full border-2 border-background bg-primary ring-1 ring-primary sm:-left-[31px]" />
                {formatDayLabel(day)}
                <span className="text-xs font-normal text-muted-foreground">{list.length}건</span>
              </p>
              <ul className="space-y-3">
                {list.map((c) => (
                  <ChangeCard key={c.id} c={c} now={now} hospitalNames={hospitalNames} focused={focused === c.id} />
                ))}
              </ul>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/** 맨 위 숫자 3개 */
function Summary({ changes, now }: { changes: PolicyChange[] | null; now: number }) {
  if (!changes) {
    return (
      <div className="grid gap-3 sm:grid-cols-3">
        {Array.from({ length: 3 }, (_, i) => (
          <Skeleton key={i} className="h-24 rounded-xl" />
        ))}
      </div>
    );
  }
  const s = changeSummary(changes, now);
  const pendingPeople = new Set(changes.flatMap((c) => ackStats(c)?.pending.map((p) => p.interpreterId) ?? []));
  const pendingChanges = changes.filter(hasPending).length;
  const items = [
    { label: "최근 30일 변경", value: `${s.policy + s.field}건`, hint: `정책 변경 ${s.policy} · 현장 데이터 ${s.field}` },
    { label: "평균 확인률", value: s.averageRate === null ? "-" : `${s.averageRate}%`, hint: s.notified === 0 ? "통역사에게 알린 변경이 없어요" : `알린 변경 ${s.notified}건 기준` },
    { label: "아직 확인 안 한 사람", value: `${pendingPeople.size}명`, hint: pendingChanges === 0 ? "모두 확인했어요" : `변경 ${pendingChanges}건에 걸쳐` },
  ];
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      {items.map((it, i) => (
        <div key={it.label} className={cn("rounded-xl border p-4", i === 2 && pendingPeople.size > 0 && "border-caution/40 bg-caution-soft/40")}>
          <p className="text-[13px] text-muted-foreground">{it.label}</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{it.value}</p>
          <p className="mt-1 text-xs text-muted-foreground">{it.hint}</p>
        </div>
      ))}
    </div>
  );
}

function audienceText(c: PolicyChange, hospitalNames: Map<string, string>) {
  if (c.audienceKind === "language") return `${LANGUAGE_NAMES[c.audienceValue as Language]?.ko ?? c.audienceValue} 통역사`;
  if (c.audienceKind === "hospital") return `${hospitalNames.get(c.audienceValue ?? "") ?? "해당 병원"} 배정 이력 통역사`;
  return "전체 통역사";
}

function ChangeCard({ c, now, hospitalNames, focused }: { c: PolicyChange; now: number; hospitalNames: Map<string, string>; focused: boolean }) {
  const scheduled = isScheduled(c, now);
  const SourceIcon = c.source === "policy" ? PencilLineIcon : BarChart3Icon;

  return (
    <li id={`change-${c.id}`} className={cn("scroll-mt-24 space-y-4 rounded-xl border bg-background p-4 sm:p-5", focused && "border-primary ring-1 ring-primary")}>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className={cn("inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-semibold", c.source === "policy" ? "bg-muted text-foreground" : "bg-primary-soft text-primary-hover")}>
          <SourceIcon className="size-3.5" />
          {SOURCE_LABELS[c.source]}
          {c.ticketType && ` · ${TICKET_TYPE_LABELS[c.ticketType]}`}
        </span>
        <span className={cn("rounded-md px-1.5 py-0.5", scheduled ? "bg-caution-soft font-semibold text-caution" : "bg-muted text-muted-foreground")}>
          {scheduled ? "시행 예정" : "시행 중"} · {formatShortTime(c.effectiveAt)}
        </span>
        <span className="ml-auto text-muted-foreground tabular-nums">등록 {formatClock(c.registeredAt)}</span>
      </div>

      <div>
        <h2 className="text-base font-semibold leading-snug">{c.summary}</h2>
        <p className="mt-1.5 flex gap-1.5 text-[13px] text-muted-foreground">
          <MessageCircleQuestionIcon className="mt-0.5 size-3.5 shrink-0" />
          <span>
            <span className="font-semibold text-foreground">왜 바꿨나요 </span>
            {c.reason}
          </span>
        </p>
      </div>

      <div className="space-y-3">
        {c.items.map((item) => (
          <ChangedItem key={`${item.doc}-${item.key}`} item={item} />
        ))}
      </div>

      <AckPanel c={c} hospitalNames={hospitalNames} />
    </li>
  );
}

/** 한 문서 항목의 바뀐 부분: 바뀐 문장만 +/−, 필요하면 전체 비교 */
function ChangedItem({ item }: { item: ChangeItem }) {
  const isNew = item.before_title === null;
  const { lines, unchanged } = React.useMemo(() => changedLines(isNew ? "" : item.before, item.after), [item, isNew]);
  const [full, setFull] = React.useState(false);
  return (
    <div className="rounded-lg border">
      <p className="flex flex-wrap items-center gap-1.5 border-b bg-surface px-3 py-2 text-xs">
        <FileTextIcon className="size-3.5 text-muted-foreground" />
        <span className="text-muted-foreground">{DOC_LABELS[item.doc]}</span>
        <span className="font-semibold">{item.title}</span>
        {isNew && <span className="rounded-md bg-primary-soft px-1.5 py-0.5 font-semibold text-primary-hover">새 항목</span>}
        {!isNew && item.before_title !== item.title && <span className="text-muted-foreground">(제목 변경: {item.before_title})</span>}
      </p>
      <div className="space-y-1.5 p-3 text-[13px] leading-relaxed">
        {lines.length === 0 ? (
          <p className="text-muted-foreground">문장은 그대로예요.</p>
        ) : (
          lines.map((l, i) =>
            l.kind === "changed" ? (
              <div key={i} className="space-y-1">
                <Row sign="−" parts={l.before} />
                <Row sign="+" parts={l.after} />
              </div>
            ) : (
              <Row key={i} sign={l.kind === "added" ? "+" : "−"} parts={[{ text: l.text, type: l.kind === "added" ? "add" : "del" }]} />
            )
          )
        )}
      </div>
      {!isNew && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t px-3 py-1.5">
          <span className="text-xs text-muted-foreground">바뀌지 않은 문장 {unchanged}개</span>
          <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" aria-expanded={full} onClick={() => setFull((v) => !v)}>
            <Columns2Icon />
            전체 비교 {full ? "접기" : "보기"}
            <ChevronDownIcon className={cn("transition-transform", full && "rotate-180")} />
          </Button>
        </div>
      )}
      {full && <FullCompare before={item.before} after={item.after} />}
    </div>
  );
}

/** + 들어온 문장 (주황, 새 단어 진하게) / − 빠진 문장 (회색, 지운 단어 취소선) */
function Row({ sign, parts }: { sign: "+" | "−"; parts: DiffPart[] }) {
  const add = sign === "+";
  return (
    <p className={cn("flex gap-2 rounded-md px-2 py-1.5", add ? "bg-primary-soft/60" : "bg-muted/60 text-muted-foreground")}>
      <span aria-label={add ? "추가" : "삭제"} className={cn("w-3 shrink-0 text-center font-semibold", add ? "text-primary-hover" : "")}>
        {sign}
      </span>
      <span className="min-w-0">
        {parts.map((p, i) => (
          <span
            key={i}
            className={cn(
              p.type === "add" && "rounded-sm bg-primary-soft font-semibold text-primary-hover",
              p.type === "del" && "line-through decoration-muted-foreground/70"
            )}
          >
            {p.text}
          </span>
        ))}
      </span>
    </p>
  );
}

/** 전·후 전체 문장 (PC는 좌우, 휴대폰은 위아래) */
function FullCompare({ before, after }: { before: string; after: string }) {
  const d = wordDiff(before, after);
  return (
    <div className="grid gap-2 border-t p-3 text-[13px] md:grid-cols-2">
      {[
        { label: "변경 전", parts: d.before },
        { label: "변경 후", parts: d.after },
      ].map((col) => (
        <div key={col.label} className="rounded-lg bg-surface px-3 py-2">
          <p className="text-xs font-semibold text-muted-foreground">{col.label}</p>
          <p className="mt-1 whitespace-pre-line leading-relaxed">
            {col.parts.map((p, i) => (
              <span
                key={i}
                className={cn(
                  p.type === "del" && "rounded-sm bg-urgent-soft text-urgent line-through",
                  p.type === "add" && "rounded-sm bg-primary-soft font-semibold text-primary-hover"
                )}
              >
                {p.text}
              </span>
            ))}
          </p>
        </div>
      ))}
    </div>
  );
}

/** 확인 현황: 진행 막대 + 미확인자 칩 (6명까지, 나머지는 펼쳐 보기) */
function AckPanel({ c, hospitalNames }: { c: PolicyChange; hospitalNames: Map<string, string> }) {
  const stats = ackStats(c);
  const [busy, setBusy] = React.useState(false);
  const [showAll, setShowAll] = React.useState(false);
  if (!stats) {
    return <p className="rounded-lg bg-surface px-3 py-2.5 text-[13px] text-muted-foreground">통역사에게 알리지 않은 변경이에요.</p>;
  }
  const shown = showAll ? stats.pending : stats.pending.slice(0, 6);
  return (
    <div className="space-y-2.5 rounded-lg bg-surface px-3 py-3 text-[13px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p>
          <span className="text-muted-foreground">{audienceText(c, hospitalNames)} · </span>
          확인 <span className="font-semibold tabular-nums">{stats.acked}</span> / {stats.total}명
          <span className="ml-1.5 font-semibold text-primary-hover tabular-nums">{stats.rate}%</span>
        </p>
        <Button
          variant="outline"
          size="sm"
          className="bg-background"
          disabled={busy || stats.pending.length === 0}
          onClick={async () => {
            setBusy(true);
            const res = await renotifyPolicyChange(c.id);
            setBusy(false);
            if (res.ok) toast.success(`미확인 ${res.data}명에게 다시 알렸어요`);
            else toast.error(res.error);
          }}
        >
          {busy ? <Loader2Icon className="animate-spin" /> : <BellRingIcon />}한 번 더 알림 보내기
        </Button>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={stats.rate} aria-label="확인률">
        <div className={cn("h-full rounded-full", stats.rate === 100 ? "bg-assigned" : "bg-primary")} style={{ width: `${stats.rate}%` }} />
      </div>
      {stats.pending.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-muted-foreground">미확인</span>
          {shown.map((p) => (
            <span key={p.interpreterId} className="rounded-md bg-background px-1.5 py-0.5 text-xs ring-1 ring-border">
              {p.name}
            </span>
          ))}
          {stats.pending.length > 6 && (
            <button type="button" className="text-xs font-semibold text-primary-hover" onClick={() => setShowAll((v) => !v)}>
              {showAll ? "접기" : `외 ${stats.pending.length - 6}명 더 보기`}
            </button>
          )}
        </div>
      ) : (
        <p className="text-xs font-semibold text-assigned">모두 확인했어요.</p>
      )}
      {c.renotifiedAt && <p className="text-xs text-muted-foreground">다시 알림 {formatShortTime(c.renotifiedAt)}</p>}
    </div>
  );
}

function useHospitalNames() {
  const [names, setNames] = React.useState(new Map<string, string>());
  React.useEffect(() => {
    let cancelled = false;
    getBrowserSupabase()
      .from("hospitals")
      .select("id, name")
      .then(({ data }) => {
        if (!cancelled && data) setNames(new Map(data.map((h) => [h.id, h.name])));
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return names;
}

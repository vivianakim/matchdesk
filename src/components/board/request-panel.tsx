"use client";

import { SOURCE_LABELS } from "@/lib/requests/labels";
import * as React from "react";
import { toast } from "sonner";
import { AlertTriangleIcon, Loader2Icon, MegaphoneIcon, PencilIcon, RefreshCwIcon, UserXIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cancelRequest, markNoShow, updateRequestDuration } from "@/app/actions/requests";
import { CANCEL_LABELS, canMarkPatientNoShow, compensationPct, compensationRule, type CancelKind } from "@/lib/requests/cancel";
import { useCompensationRatios } from "@/lib/requests/use-compensation-ratios";
import { MAX_DURATION, MIN_DURATION, NO_SHOW_REASONS, validateDuration, type NoShowReasonCode } from "@/lib/requests/logic";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import type { BoardRequest } from "@/lib/board/use-board";
import type { SpecialTag } from "@/lib/db/types";
import { CATEGORY_NAMES, LANGUAGE_NAMES, SUBCATEGORIES } from "@/lib/db/taxonomy";
import { formatClock, formatDemoTime, formatShortTime } from "@/lib/demo-clock";
import { formatTimeLeft, urgencyOf, URGENCY_STYLES } from "@/lib/urgency";
import type { HardFilterReason } from "@/lib/matching/types";
import { operatorComplete } from "@/app/actions/matching";
import { reconfirmState, reconfirmTimes } from "@/lib/interpreter/reconfirm";
import { closeRecruitment, getRecruitment, startRecruitment, type RecruitApplicant, type RecruitView } from "@/app/actions/recruit";
import { ContactLinks } from "@/components/contact-links";
import { CandidateCard, FILTER_LABELS } from "./candidate-card";

const TAG_LABELS: Record<SpecialTag, string> = {
  companion: "동행인",
  recovery_care: "회복 케어",
  wheelchair: "휠체어",
  minor: "미성년자",
};

const STATUS_LABELS = {
  unassigned: "미배정",
  assigned: "배정완료",
  in_progress: "진행중",
  completed: "완료",
  cancelled: "취소",
} as const;

export function RequestPanel({
  request,
  now,
  onClose,
  onAssigned,
}: {
  request: BoardRequest | null;
  now: number;
  onClose: () => void;
  onAssigned: (interpreter: { id: string; name: string; message?: string }) => void;
}) {
  return (
    <Sheet open={!!request} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="right" className="w-full gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-[520px]">
        {request && <PanelBody key={request.id} r={request} now={now} onAssigned={onAssigned} />}
      </SheetContent>
    </Sheet>
  );
}

function PanelBody({
  r,
  now,
  onAssigned,
}: {
  r: BoardRequest;
  now: number;
  onAssigned: (interpreter: { id: string; name: string; message?: string }) => void;
}) {
  const sub = SUBCATEGORIES[r.procedure.subcategoryId];
  const urgency = r.status === "unassigned" ? urgencyOf(r.startsAt, now) : null;

  return (
    <>
      <SheetHeader className="border-b px-6 py-5">
        <div className="flex items-center gap-2 text-xs">
          <span className="rounded-md bg-muted px-1.5 py-0.5">{STATUS_LABELS[r.status]}</span>
          {urgency && (
            <span className={cn("font-semibold", URGENCY_STYLES[urgency].text)}>{formatTimeLeft(r.startsAt, now)}</span>
          )}
        </div>
        <SheetTitle className="text-base">
          {r.hospital.name} · {r.procedure.name}
        </SheetTitle>
        <SheetDescription className="sr-only">요청 상세와 통역사 후보</SheetDescription>
      </SheetHeader>

      <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
        {/* 요청 상세 */}
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-[13px]">
          <Field label="시작">{formatDemoTime(r.startsAt)}</Field>
          <Field label="예상 소요">
            <DurationField r={r} />
          </Field>
          <Field label="언어 · 환자 국적">
            {LANGUAGE_NAMES[r.language].ko} · {r.patientNationality}
          </Field>
          <Field label="시술 분류">
            {CATEGORY_NAMES[sub.category].ko} › {sub.ko}
          </Field>
          <Field label="요청">{SOURCE_LABELS[r.source]}</Field>
          <Field label="접수">{formatShortTime(r.receivedAt)}</Field>
        </dl>
        <ContactLinks
          contacts={[
            { label: "병원", name: r.hospital.name, phone: r.hospital.phone },
            ...(r.active ? [{ label: "통역사", name: r.active.interpreterName, phone: r.active.interpreterPhone }] : []),
          ]}
        />
        <div className="flex flex-wrap gap-1.5">
          {r.procedure.isSurgery && <Chip>수술 · S·A 등급만</Chip>}
          {r.isFirstVisit && <Chip>첫 방문 환자</Chip>}
          {r.specialTags.map((t) => (
            <Chip key={t}>{TAG_LABELS[t]}</Chip>
          ))}
        </div>
        {r.notes && <p className="rounded-lg bg-surface px-3 py-2 text-[13px]">{r.notes}</p>}

        {r.status === "cancelled" ? (
          <CancelledInfo r={r} />
        ) : r.status === "unassigned" ? (
          <RecruitPanel r={r} now={now} onAssigned={onAssigned} />
        ) : (
          <AssignedInfo r={r} now={now} />
        )}
        <HospitalActions r={r} now={now} />
      </div>
    </>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5">{children}</dd>
    </div>
  );
}

function Chip({ children }: { children: React.ReactNode }) {
  return <span className="rounded-md bg-muted px-2 py-0.5 text-xs">{children}</span>;
}

// ─────────────────────────────────────────────
// 미배정: 모집 후 점수 확정
// 해당 언어 조건 맞는 통역사 모두에게 보내고, 정해진 시간 동안 지원을 받아 점수 1위를 확정해요.
// ─────────────────────────────────────────────

type Assigned = { id: string; name: string; message?: string };

function RecruitPanel({ r, now, onAssigned }: { r: BoardRequest; now: number; onAssigned: (i: Assigned) => void }) {
  const [data, setData] = React.useState<{ view?: RecruitView; error?: string } | null>(null);
  const [reloadKey, setReloadKey] = React.useState(0);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [pick, setPick] = React.useState<RecruitApplicant | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    getRecruitment(r.id).then((res) => {
      if (cancelled) return;
      setData(res.ok ? { view: res.data } : { error: res.error });
    });
    return () => {
      cancelled = true;
    };
  }, [r.id, r.durationMinutes, r.recruit?.closesAt, r.recruit?.closedAt, r.recruit?.appliedAt.length, now, reloadKey]);

  const reload = () => {
    setData(null);
    setReloadKey((k) => k + 1);
  };

  const start = async () => {
    setBusy("start");
    const res = await startRecruitment(r.id);
    setBusy(null);
    if (!res.ok) {
      toast.error(res.error);
      reload();
      return;
    }
    toast.success(
      res.data.windowMinutes
        ? `${res.data.notified}명에게 모집 알림을 보냈어요 · ${res.data.windowMinutes}분 뒤 마감`
        : `${res.data.notified}명에게 보냈어요 · 첫 지원자로 바로 확정해요`
    );
    reload();
  };

  const close = async (winnerId?: string) => {
    setPick(null);
    setBusy(winnerId ?? "close");
    const res = await closeRecruitment(r.id, winnerId);
    setBusy(null);
    if (!res.ok) {
      toast.error(res.error);
      reload();
      return;
    }
    if (!res.data.winnerId) {
      toast.message("지원자가 없어 확정하지 못했어요. 다시 모집할 수 있어요");
      reload();
      return;
    }
    toast.success(
      `${res.data.winnerName}님으로 확정했어요${res.data.standby.length ? ` · 예비 ${res.data.standby.join(", ")}` : ""}`
    );
    onAssigned({
      id: res.data.winnerId,
      name: res.data.winnerName ?? "",
      message: "통역사 화면에서 확정 알림과 일정을 볼 수 있어요.",
    });
  };

  if (data?.error) {
    return (
      <div className="rounded-xl border border-urgent/30 bg-urgent-soft p-4 text-[13px]">
        <p className="text-urgent">{data.error}</p>
        <Button variant="outline" size="sm" className="mt-2" onClick={reload}>
          다시 시도
        </Button>
      </div>
    );
  }

  const v = data?.view;
  if (!v) {
    return (
      <div className="space-y-2">
        <Skeleton className="h-24 rounded-xl" />
        <Skeleton className="h-40 rounded-xl" />
      </div>
    );
  }

  const excluded = Object.entries(v.excludedCounts).filter(([k]) => k !== "availability" && k !== "language") as [HardFilterReason, number][];
  const pool = (
    <p className="rounded-lg bg-surface px-3 py-2 text-[13px]">
      <span className="text-muted-foreground">모집 대상 </span>
      <span className="font-semibold">{v.eligibleCount}명</span>
      <span className="text-muted-foreground"> (언어·등급·일정 겹침·이동 시간)</span>
      {excluded.length > 0 && (
        <span className="text-muted-foreground"> · 제외: {excluded.map(([k, n]) => `${FILTER_LABELS[k]} ${n}`).join(", ")}</span>
      )}
    </p>
  );
  const excludedNote = v.excludedNames.length > 0 && (
    <p className="flex items-center gap-1.5 text-[13px] text-caution">
      <UserXIcon className="size-4 shrink-0" />
      {v.excludedNames.join(", ")}님은 이 요청을 거절했거나 펑크여서 빼고 보내요
    </p>
  );

  // 모집 전 (또는 지원자 없이 마감)
  if (v.state !== "open") {
    const empty = v.state === "closed";
    return (
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold">통역사 모집</h3>
          <Button variant="ghost" size="sm" onClick={reload}>
            <RefreshCwIcon />
            새로고침
          </Button>
        </div>
        {empty && (
          <div className="flex items-start gap-2 rounded-lg border border-caution/30 bg-caution-soft px-3 py-2 text-[13px]">
            <AlertTriangleIcon className="mt-0.5 size-4 shrink-0 text-caution" />
            <p>{v.closedAt ? `${formatClock(v.closedAt)}에 ` : ""}지원자 없이 마감됐어요. 다시 모집하거나 병원과 일정을 조율해 주세요.</p>
          </div>
        )}
        {pool}
        {excludedNote}
        <ol className="space-y-1.5 rounded-xl border p-4 text-[13px]">
          <Step n={1}>조건 맞는 통역사 {v.eligibleCount}명 모두에게 알림</Step>
          <Step n={2}>
            {v.windowMinutes ? `${v.windowMinutes}분 동안 지원 받기 (시작까지 남은 시간 기준)` : "1시간 안에 시작해서 모집 시간 없이 첫 지원자 바로 확정"}
          </Step>
          {v.windowMinutes > 0 && <Step n={3}>마감되면 점수 1위 확정, 2·3위는 예비 순서</Step>}
        </ol>
        <Button className="w-full" onClick={start} disabled={busy !== null || v.eligibleCount === 0}>
          {busy === "start" && <Loader2Icon className="animate-spin" />}
          <MegaphoneIcon />
          {empty ? "다시 모집" : v.windowMinutes ? `모집 시작 · ${v.windowMinutes}분` : "보내고 첫 지원자 바로 확정"}
        </Button>
        {v.eligibleCount === 0 && <p className="text-xs text-muted-foreground">조건에 맞는 통역사가 없어요. 언어·등급·일정을 확인해 주세요.</p>}
      </section>
    );
  }

  // 모집 중
  const left = Math.max(0, Math.ceil(((v.closesAt ?? now) - now) / 60_000));
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="flex items-center gap-2 font-semibold">
          <span className="relative flex size-2">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-primary opacity-60" />
            <span className="relative inline-flex size-2 rounded-full bg-primary" />
          </span>
          모집 중
        </h3>
        <Button variant="ghost" size="sm" onClick={reload}>
          <RefreshCwIcon />
          새로고침
        </Button>
      </div>
      <div className="grid grid-cols-2 gap-2 text-center">
        <div className="rounded-lg bg-surface px-3 py-2">
          <p className="text-xs text-muted-foreground">마감까지</p>
          <p className="text-lg font-semibold tabular-nums">{left}분</p>
          <p className="text-[11px] text-muted-foreground">{v.closesAt ? `${formatClock(v.closesAt)} 마감` : ""}</p>
        </div>
        <div className="rounded-lg bg-surface px-3 py-2">
          <p className="text-xs text-muted-foreground">지원</p>
          <p className="text-lg font-semibold tabular-nums">{v.applicants.length}명</p>
          <p className="text-[11px] text-muted-foreground">대상 {v.eligibleCount}명 중</p>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        마감되면 점수 1위가 자동으로 확정되고 2·3위는 예비 순서가 돼요. 점수에는 신뢰도(펑크·확정 후 취소·늦은 체크인)도 들어가요. 점수가 같으면 먼저 지원한 사람이 앞이에요.
      </p>
      <Button className="w-full" onClick={() => close()} disabled={busy !== null}>
        {busy === "close" && <Loader2Icon className="animate-spin" />}
        지금 마감하고 1위 확정
      </Button>

      {v.applicants.length === 0 ? (
        <p className="rounded-xl border border-dashed p-4 text-center text-[13px] text-muted-foreground">아직 지원자가 없어요</p>
      ) : (
        v.applicants.map((a, i) => (
          <CandidateCard
            key={a.candidate.interpreter.id}
            rank={i + 1}
            c={a.candidate}
            language={r.language}
            weights={v.weights}
            compact
            note={`${formatClock(a.appliedAt)} 지원`}
            history={a.history ?? undefined}
            actionLabel="이 사람으로 확정 (예외)"
            assigning={busy === a.candidate.interpreter.id}
            disabled={busy !== null}
            onAssign={() => setPick(a)}
          />
        ))
      )}

      {/* 점수 1위가 아닌 사람을 고르는 건 예외: 한 번 더 확인 */}
      <Dialog open={!!pick} onOpenChange={(open) => !open && setPick(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{pick?.candidate.interpreter.name}님으로 확정할까요?</DialogTitle>
            <DialogDescription>
              모집을 지금 마감하고 이 지원자를 확정해요. 나머지 지원자는 점수순으로 예비 2명까지 남겨요.
            </DialogDescription>
          </DialogHeader>
          {pick && v.applicants[0] && pick !== v.applicants[0] && (
            <p className="rounded-md bg-caution-soft px-2 py-1 text-[13px] text-caution">
              점수 1위는 {v.applicants[0].candidate.interpreter.name}님({v.applicants[0].candidate.score}점)이에요.
            </p>
          )}
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">취소</Button>
            </DialogClose>
            <Button onClick={() => pick && close(pick.candidate.interpreter.id)}>확정</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2">
      <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary-soft text-[11px] font-semibold text-primary-hover">{n}</span>
      <span>{children}</span>
    </li>
  );
}

// ─────────────────────────────────────────────
// 배정완료·진행중·완료: 배정 정보
// ─────────────────────────────────────────────

function AssignedInfo({ r, now }: { r: BoardRequest; now: number }) {
  if (!r.active) {
    return (
      <section className="rounded-xl border p-4 text-[13px]">
        <p className="font-semibold">통역 없이 진행</p>
        <p className="mt-1 text-muted-foreground">시술 시작 시각까지 배정되지 않았어요. 미배정률에 포함돼요.</p>
      </section>
    );
  }
  const waiting = r.active.status === "proposed";
  return (
    <section className="space-y-3 rounded-xl border p-4">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold">{r.active.interpreterName}</h3>
        <span
          className={cn(
            "rounded-md px-1.5 py-0.5 text-xs",
            waiting ? "bg-caution-soft text-caution" : "bg-primary-soft text-primary-hover"
          )}
        >
          {waiting ? "수락 대기" : "확정"}
        </span>
      </div>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-[13px]">
        <Field label="배정 확정">{formatShortTime(r.active.confirmedAt)}</Field>
        <Field label="체크인">{r.checkin?.checkedInAt ? formatClock(r.checkin.checkedInAt) : "–"}</Field>
        <Field label="체크아웃">{r.checkin?.checkedOutAt ? formatClock(r.checkin.checkedOutAt) : "–"}</Field>
        <Field label="거절·펑크·취소 이력">{r.declinedCount ? `${r.declinedCount}건` : "없음"}</Field>
        {r.status === "assigned" && r.active.status === "accepted" && (
          <Field label="전날 일정 확인">
            <ReconfirmField startsAt={r.startsAt} confirmedAt={r.active.confirmedAt} reconfirmedAt={r.active.reconfirmedAt} now={now} />
          </Field>
        )}
      </dl>
      {r.standby.length > 0 && (
        <div className="rounded-lg bg-surface px-3 py-2 text-[13px]">
          <p className="text-xs text-muted-foreground">예비 순서 · 확정자가 펑크 나면 1순위가 자동으로 이어받아요</p>
          <p className="mt-1">
            {[...r.standby]
              .sort((a, b) => a.rank - b.rank)
              .map((s) => `${s.rank}순위 ${s.name}`)
              .join(" · ")}
          </p>
        </div>
      )}
      <CompleteAction r={r} now={now} />
      <NoShowAction r={r} />
    </section>
  );
}

/** 요청별 예상 소요시간 수정. 바꾸면 후보를 다시 계산해요 */
/** 전날 18시 확인 요청 → 21시까지 없으면 알림 (가정) */
function ReconfirmField({ startsAt, confirmedAt, reconfirmedAt, now }: { startsAt: number; confirmedAt: number; reconfirmedAt: number | null; now: number }) {
  const state = reconfirmState({ startsAt, confirmedAt, reconfirmedAt }, now);
  if (state === "done") return <span className="text-primary-hover">확인 {formatClock(reconfirmedAt!)}</span>;
  if (state === "missing") return <span className="font-semibold text-urgent">확인 없음 · 예비에 연락</span>;
  if (state === "asked") return <span className="text-caution">요청함 · 21시까지 대기</span>;
  if (state === "upcoming") return <span className="text-muted-foreground">{formatShortTime(reconfirmTimes(startsAt).askAt)} 요청 예정</span>;
  return <span className="text-muted-foreground">필요 없음 (전날 18시 이후 확정)</span>;
}

function DurationField({ r }: { r: BoardRequest }) {
  const editable = r.status === "unassigned" || r.status === "assigned" || r.status === "in_progress";
  const [editing, setEditing] = React.useState(false);
  const [value, setValue] = React.useState(String(r.durationMinutes));
  const [busy, setBusy] = React.useState(false);

  if (!editing) {
    return (
      <span className="flex items-center gap-1.5">
        {r.durationMinutes}분
        {editable && (
          <button
            type="button"
            aria-label="예상 소요시간 수정"
            onClick={() => {
              setValue(String(r.durationMinutes));
              setEditing(true);
            }}
            className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <PencilIcon className="size-3.5" />
          </button>
        )}
      </span>
    );
  }

  const minutes = Math.round(Number(value));
  const problem = validateDuration(minutes);
  return (
    <span className="block space-y-1">
      <span className="flex items-center gap-1.5">
        <Input
          type="number"
          aria-label="예상 소요시간(분)"
          min={MIN_DURATION}
          max={MAX_DURATION}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="h-7 w-20 text-right tabular-nums"
        />
        <span>분</span>
        <Button
          size="xs"
          disabled={!!problem || busy}
          onClick={async () => {
            setBusy(true);
            const res = await updateRequestDuration(r.id, minutes);
            setBusy(false);
            if (res.ok) {
              setEditing(false);
              toast.success("소요시간을 바꿨어요");
            } else {
              toast.error(res.error);
            }
          }}
        >
          저장
        </Button>
        <Button size="xs" variant="ghost" disabled={busy} onClick={() => setEditing(false)}>
          취소
        </Button>
      </span>
      {problem && <span className="block text-xs text-urgent">{problem}</span>}
    </span>
  );
}

/** 펑크 처리: 수락했지만 체크인 전인 배정. 요청은 미배정으로 돌아가고 차순위 후보가 바로 보여요 */
/** 취소된 요청: 병원 취소·환자 노쇼와 통역비 보전 */
function CancelledInfo({ r }: { r: BoardRequest }) {
  if (!r.cancel) {
    return <p className="rounded-xl border p-4 text-[13px] text-muted-foreground">취소된 요청이에요.</p>;
  }
  const c = r.cancel;
  return (
    <section className="space-y-3 rounded-xl border p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold">{CANCEL_LABELS[c.kind]}</h3>
        <span className={cn("rounded-md px-1.5 py-0.5 text-xs font-semibold", c.pct > 0 ? "bg-primary-soft text-primary-hover" : "bg-muted text-muted-foreground")}>
          통역비 보전 {c.pct}%
        </span>
      </div>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-[13px]">
        <Field label="처리 시각">{formatShortTime(c.at)}</Field>
        <Field label="보전 받는 통역사">{c.interpreterName ?? "없음"}</Field>
      </dl>
      {c.note && <p className="rounded-lg bg-surface px-3 py-2 text-[13px]">{c.note}</p>}
      <p className="text-xs text-muted-foreground">통역비는 요청한 병원이 보전해요. 비율은 처리할 때의 설정값이에요 (기본값은 가정).</p>
    </section>
  );
}

/** 병원 쪽 사정: 병원 취소(시작 전), 환자 노쇼(시작 1시간 전부터). 보전 비율을 미리 보여 주고 처리 */
function HospitalActions({ r, now }: { r: BoardRequest; now: number }) {
  const [kind, setKind] = React.useState<CancelKind | null>(null);
  const [note, setNote] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const ratios = useCompensationRatios(kind);
  const hasInterpreter = r.active?.status === "accepted";
  const canCancel = r.status === "unassigned" || r.status === "assigned";
  const canNoShow = (r.status === "assigned" || r.status === "in_progress") && hasInterpreter && canMarkPatientNoShow(r.startsAt, now);
  if (!canCancel && !canNoShow) return null;
  const pct = kind ? compensationPct(kind, r.startsAt, now, hasInterpreter, ratios) : 0;

  return (
    <section className="space-y-2 rounded-xl border border-dashed p-4">
      <p className="text-[13px] font-semibold">병원 쪽 변경</p>
      <p className="text-xs text-muted-foreground">통역 요청은 병원이 보내고, 취소·노쇼 비용도 병원이 보전해요.</p>
      <div className="flex flex-wrap gap-2">
        {canCancel && (
          <Button variant="outline" size="sm" onClick={() => setKind("hospital_cancel")}>
            병원 취소
          </Button>
        )}
        {canNoShow && (
          <Button variant="outline" size="sm" onClick={() => setKind("patient_no_show")}>
            환자 노쇼
          </Button>
        )}
      </div>
      <Dialog open={kind !== null} onOpenChange={(o) => !busy && !o && setKind(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{kind ? CANCEL_LABELS[kind] : ""}로 처리할까요?</DialogTitle>
            <DialogDescription>
              요청이 취소되고 완료 칸으로 옮겨져요.{hasInterpreter ? ` ${r.active?.interpreterName}님에게 알림이 가요.` : ""}
            </DialogDescription>
          </DialogHeader>
          {kind && (
            <div className="rounded-lg bg-surface px-3 py-2.5 text-[13px]">
              <p className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">통역비 보전</span>
                <span className="text-lg font-semibold tabular-nums">{pct}%</span>
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">{compensationRule(kind, r.startsAt, now, hasInterpreter, ratios)}</p>
            </div>
          )}
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="메모 (선택)" aria-label="취소 메모" rows={2} maxLength={200} />
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline" disabled={busy}>
                닫기
              </Button>
            </DialogClose>
            <Button
              disabled={busy || !kind}
              onClick={async () => {
                if (!kind) return;
                setBusy(true);
                const res = await cancelRequest(r.id, kind, note);
                setBusy(false);
                if (res.ok) {
                  toast.success(`${CANCEL_LABELS[kind]}로 처리했어요 · 통역비 보전 ${res.data}%`);
                  setKind(null);
                  setNote("");
                } else {
                  toast.error(res.error);
                }
              }}
            >
              {busy && <Loader2Icon className="animate-spin" />}
              {kind ? CANCEL_LABELS[kind] : ""} 처리
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

function NoShowAction({ r }: { r: BoardRequest }) {
  const [open, setOpen] = React.useState(false);
  const [code, setCode] = React.useState<NoShowReasonCode | null>(null);
  const [note, setNote] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  const can = r.status === "assigned" && r.active?.status === "accepted" && !r.checkin?.checkedInAt;
  if (!can) return null;
  const noteMissing = code === "other" && note.trim().length === 0;
  const next = [...r.standby].sort((a, b) => a.rank - b.rank)[0] ?? null;

  return (
    <div className="space-y-2 border-t pt-3">
      <p className="text-xs text-muted-foreground">
        {next
          ? `통역사가 올 수 없게 됐다면 펑크로 처리해 주세요. 예비 1순위 ${next.name}님이 바로 이어받아요.`
          : "통역사가 올 수 없게 됐다면 펑크로 처리하고 다시 모집해 주세요."}
      </p>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        통역사 펑크 처리
      </Button>
      <Dialog open={open} onOpenChange={(o) => !busy && setOpen(o)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{r.active?.interpreterName}님을 펑크로 처리할까요?</DialogTitle>
            <DialogDescription>
              {next ? `예비 1순위 ${next.name}님으로 바로 확정돼요.` : "요청은 미배정으로 돌아가요."} 이 통역사는 이 요청 모집에서 빠져요.
            </DialogDescription>
          </DialogHeader>
          <div role="radiogroup" aria-label="펑크 사유" className="grid grid-cols-2 gap-2">
            {NO_SHOW_REASONS.map((reason) => (
              <button
                key={reason.code}
                type="button"
                role="radio"
                aria-checked={code === reason.code}
                onClick={() => setCode(reason.code)}
                className={cn(
                  "rounded-lg border px-3 py-2 text-left text-[13px] transition-colors",
                  code === reason.code ? "border-primary bg-primary-soft font-semibold text-primary-hover" : "hover:bg-surface"
                )}
              >
                {reason.label}
              </button>
            ))}
          </div>
          <Textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="메모 (기타는 필수)"
            aria-label="펑크 메모"
            rows={2}
            maxLength={200}
          />
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline" disabled={busy}>
                취소
              </Button>
            </DialogClose>
            <Button
              disabled={!code || noteMissing || busy}
              onClick={async () => {
                if (!code) return;
                setBusy(true);
                const res = await markNoShow(r.id, code, note);
                setBusy(false);
                if (res.ok) {
                  setOpen(false);
                  toast.success(next ? `펑크로 처리했어요. ${next.name}님이 이어받았어요` : "펑크로 처리했어요. 다시 모집해 주세요");
                } else {
                  toast.error(res.error);
                }
              }}
            >
              {busy && <Loader2Icon className="animate-spin" />}
              펑크 처리
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** 체크아웃을 놓친 통역을 운영자가 완료로 (PRD 4-3: 방문으로 셈) */
function CompleteAction({ r, now }: { r: BoardRequest; now: number }) {
  const [busy, setBusy] = React.useState(false);
  const can =
    (r.status === "assigned" || r.status === "in_progress") && r.active?.status === "accepted" && now >= r.startsAt;
  if (!can) return null;
  const missedCheckin = !r.checkin?.checkedInAt;
  return (
    <div className="space-y-2 border-t pt-3">
      <p className="text-xs text-muted-foreground">
        {missedCheckin
          ? "체크인 기록이 없어요. 통역이 진행된 게 확인되면 완료로 바꿔 주세요."
          : "통역사가 체크아웃을 놓쳤다면 완료로 바꿀 수 있어요. 방문 횟수에 반영돼요."}
      </p>
      <Button
        variant="outline"
        size="sm"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          const res = await operatorComplete(r.id);
          setBusy(false);
          if (res.ok) toast.success("완료로 바꿨어요");
          else toast.error(res.error);
        }}
      >
        {busy && <Loader2Icon className="animate-spin" />}
        완료 처리
      </Button>
    </div>
  );
}

"use client";

import { Loader2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Language } from "@/lib/db/types";
import { LANGUAGE_NAMES } from "@/lib/db/taxonomy";
import { describeRelaxed } from "@/lib/matching/match";
import type { Candidate, HardFilterReason, MatchingWeights } from "@/lib/matching/types";
import { GradeInfo } from "@/components/interpreters/grade-info";

export const FILTER_LABELS: Record<HardFilterReason, string> = {
  excluded: "거절·펑크",
  language: "언어 불일치",
  availability: "근무 시간 아님",
  grade: "수술 등급(S·A) 아님",
  overlap: "일정 겹침",
  travel: "이동 시간 부족",
};

const BREAKDOWN_ROWS = [
  { key: "hospitalExperience", label: "병원 경험" },
  { key: "workload", label: "업무량" },
  { key: "proficiency", label: "숙련도" },
  { key: "specialty", label: "전문 분야" },
  { key: "reliability", label: "신뢰도" },
  { key: "distance", label: "거리" },
  { key: "rating", label: "평점" },
] as const;

export function CandidateCard({
  rank,
  c,
  language,
  weights,
  onAssign,
  assigning = false,
  disabled = false,
  compact = false,
  actionLabel,
  note,
  history,
}: {
  rank: number;
  c: Candidate;
  language: Language;
  /** 항목별 만점 = 저장된 가중치 */
  weights: MatchingWeights;
  onAssign?: () => void;
  assigning?: boolean;
  disabled?: boolean;
  /** 옆 패널처럼 좁은 곳: 점수 막대를 3열로 */
  compact?: boolean;
  /** 버튼 글자 (기본: "○○님에게 배정") */
  actionLabel?: string;
  /** 이름 옆 작은 글 (예: 지원 시각) */
  note?: string;
  /** 최근 신뢰도 감점 기록 요약 (예: 최근 90일 펑크 1 · 확정 후 취소 1) */
  history?: string;
}) {
  return (
    <div className="rounded-xl border p-4">
      <div className="flex items-start gap-3">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-surface text-[13px] font-semibold">
          {rank}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-semibold">{c.interpreter.name}</p>
              <p className="text-xs text-muted-foreground">
                {LANGUAGE_NAMES[language].ko} {c.grade}등급
                <GradeInfo grade={c.grade} points={c.breakdown.proficiency} weight={weights.proficiency} /> · {c.interpreter.home_area} · 평점{" "}
                {c.interpreter.rating?.toFixed(1) ?? "–"} ·{" "}
                <span className={cn(c.facts.reliability < 80 && "font-semibold text-caution")}>신뢰도 {c.facts.reliability}</span>
                {note && <span> · {note}</span>}
              </p>
              {history && <p className="mt-0.5 text-[11px] text-caution">{history}</p>}
            </div>
            <div className="shrink-0 text-right">
              <p className="text-xl leading-6 font-semibold tabular-nums">{c.score}</p>
              <p className="text-[11px] text-muted-foreground">/ 100점</p>
            </div>
          </div>

          <div className="mt-2 flex flex-wrap gap-1.5">
            {c.reasons.map((reason) => (
              <span key={reason} className="rounded-md bg-primary-soft px-2 py-0.5 text-xs text-primary-hover">
                {reason}
              </span>
            ))}
            {c.relaxed.map((item, i) => (
              <span key={i} className="rounded-md bg-caution-soft px-2 py-0.5 text-xs text-caution">
                {describeRelaxed(item)}
              </span>
            ))}
          </div>

          <div className={cn("mt-3 grid gap-x-4 gap-y-1.5", compact ? "grid-cols-3" : "grid-cols-3 sm:grid-cols-7")}>
            {BREAKDOWN_ROWS.map((row) => (
              <div key={row.key}>
                <div className="flex justify-between text-[11px] text-muted-foreground">
                  <span>{row.label}</span>
                  <span className="tabular-nums">
                    {c.breakdown[row.key]}/{weights[row.key]}
                  </span>
                </div>
                <div className="mt-1 h-1 rounded-full bg-muted">
                  <div className="h-1 rounded-full bg-primary" style={{ width: `${weights[row.key] ? (c.breakdown[row.key] / weights[row.key]) * 100 : 0}%` }} />
                </div>
              </div>
            ))}
          </div>
          {c.breakdown.firstVisitBonus > 0 && (
            <p className="mt-1.5 text-[11px] text-muted-foreground">첫 방문 가점 +{c.breakdown.firstVisitBonus}</p>
          )}

          {onAssign && (
            <Button
              className="mt-3 w-full"
              variant={c.relaxed.length || actionLabel ? "outline" : "default"}
              onClick={onAssign}
              disabled={disabled || assigning}
            >
              {assigning && <Loader2Icon className="animate-spin" />}
              {assigning ? "처리 중" : actionLabel ?? (c.relaxed.length ? "확인 후 배정" : `${c.interpreter.name}님에게 배정`)}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

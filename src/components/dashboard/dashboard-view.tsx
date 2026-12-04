"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ClipboardListIcon, ScrollTextIcon, SparklesIcon, UsersIcon, type LucideIcon } from "lucide-react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, LabelList, ReferenceLine, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { formatShortTime, useDemoClock } from "@/lib/demo-clock";
import { selectRequest } from "@/lib/board/selection";
import { useDashboardData } from "@/lib/dashboard/use-dashboard";
import {
  averageAssignHours,
  bySource,
  cancelStats,
  compensationStats,
  improvementMetrics,
  improvementTable,
  missedAttempts,
  reliabilityDistribution,
  topShare,
  unassignedRate,
  unassignedTrend,
  workload,
  zeroApplicantRate,
  type WorkloadPeriod,
} from "@/lib/dashboard/metrics";
import { reliabilityMap } from "@/lib/interpreters/reliability";
import { useTickets } from "@/lib/tickets/use-tickets";
import { useImprovementRecords } from "@/lib/docs/use-doc-edits";
import { changeSummary } from "@/lib/changes/logic";
import { usePolicyChanges } from "@/lib/changes/use-changes";
import { TICKET_TYPE_LABELS } from "@/lib/tickets/playbook";
import { SOURCE_LABELS } from "@/lib/requests/labels";

const SERIES = "var(--chart-1)";
const singleSeries = (key: string, label: string): ChartConfig => ({ [key]: { label, color: SERIES } });
const AXIS_TICK = { fill: "var(--muted-foreground)", fontSize: 12 };
const dayLabel = (ms: number) => formatShortTime(ms).split(" ").slice(0, 2).join(" ");
/** 미배정률 목표 (실제 기준을 몰라 세운 가정) */
const GOAL_RATE = 5;
/** 막대 기본색은 회색, 눈여겨볼 곳만 색 */
const BAR_BASE = "var(--muted-foreground)";
const BAR_BASE_OPACITY = 0.28;
const BAR_LOW = "#14b8a6";

export function DashboardView() {
  const { now, ready } = useDemoClock();
  const { requests, interpreters, reliability, error } = useDashboardData();
  const { tickets } = useTickets();
  const [period, setPeriod] = React.useState<WorkloadPeriod>("week");

  const m = React.useMemo(() => {
    if (!requests || !interpreters) return null;
    const load = workload(requests, interpreters, now, period);
    const scores = reliability
      ? reliabilityMap(
          interpreters.map((i) => i.id),
          reliability.assignments,
          reliability.checkins,
          reliability.requests,
          now
        )
      : null;
    return {
      rate: unassignedRate(requests, now),
      trend: unassignedTrend(requests, now),
      assign: averageAssignHours(requests),
      zero: zeroApplicantRate(requests),
      load,
      share: topShare(load.list.map((x) => x.count)),
      cancel: cancelStats(requests),
      comp: compensationStats(requests),
      missed: missedAttempts(requests, now),
      source: bySource(requests, now),
      rel: scores ? reliabilityDistribution(interpreters.map((i) => ({ id: i.id, name: i.name, score: scores.get(i.id)?.score ?? 100 }))) : null,
    };
  }, [requests, interpreters, reliability, now, period]);

  if (error) return <p className="rounded-xl border border-urgent/30 bg-urgent-soft p-4 text-urgent">{error}</p>;

  return (
    <div className="space-y-8 pb-6">
      <div>
        <h1 className="text-xl font-semibold">대시보드</h1>
        <p className="mt-1 text-[13px] text-muted-foreground">데모 시각 기준으로 계산해요. 배정·체크인·빨리감기를 하면 바로 바뀌어요.</p>
      </div>

      {/* 핵심 숫자 (미배정률은 바로 아래 '배정' 묶음의 추이 그래프에서) */}
      <section aria-label="핵심 지표" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {!m || !ready ? (
          Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-24 rounded-xl" />)
        ) : (
          <>
            <Stat compact label="배정까지 걸린 시간" value={`${m.assign.hours}시간`} hint={`접수→확정 평균 · ${m.assign.count}건 기준`} />
            <Stat compact label="지원 0명 비율" value={`${m.zero.rate}%`} hint={`마감한 모집 ${m.zero.total}건 중 ${m.zero.zero}건`} />
            <Stat compact label="확정 후 취소율" value={`${m.cancel.withdrawn.rate}%`} hint={`확정된 배정 ${m.cancel.withdrawn.base}건 중 ${m.cancel.withdrawn.count}건`} />
            <Stat compact label="펑크율" value={`${m.cancel.noShow.rate}%`} hint={`확정된 배정 ${m.cancel.noShow.base}건 중 ${m.cancel.noShow.count}건`} />
          </>
        )}
      </section>

      <DashSection icon={ClipboardListIcon} title="배정" desc="미배정을 줄이고 빨리 확정하기">
        <Panel
          title="미배정률 추이"
          subtitle={`하루별, 시작된 요청 기준 · 점선은 목표 ${GOAL_RATE}% (가정)`}
          action={m ? <span className="shrink-0 text-right text-xs text-muted-foreground">전체 <span className="text-lg font-semibold text-foreground tabular-nums">{m.rate.rate}%</span><br />시작 {m.rate.total}건 중 {m.rate.missed}건</span> : null}
        >
          {m ? <TrendChart data={m.trend} /> : <Skeleton className="h-56" />}
        </Panel>
        <div className="space-y-4">
          <Panel title="요청 경로별 누락률" subtitle="병원이 보낸 요청 기준 · 누락률은 시작된 요청 기준">
            {m ? <SourceView source={m.source} /> : <Skeleton className="h-32" />}
          </Panel>
          <Panel title="병원 취소·환자 노쇼 보전" subtitle="통역사 통역비를 병원이 보전한 비율별 건수">
            {m ? <CompensationView comp={m.comp} /> : <Skeleton className="h-24" />}
          </Panel>
        </div>
        <div className="xl:col-span-2">
          <Panel title="미배정으로 시작된 건의 배정 시도" subtitle="미배정률에 잡힌 요청이 시작 전까지 몇 번 시도됐고 왜 실패했는지 봐요">
            {m ? <MissedAttempts data={m.missed} /> : <Skeleton className="h-40" />}
          </Panel>
        </div>
      </DashSection>

      <DashSection icon={UsersIcon} title="통역사" desc="업무가 고르고 취소·펑크가 적게">
        <Panel
          title="통역사별 업무량"
          subtitle="배정 건수 (수락 대기·완료 포함)"
          action={
            <div role="tablist" aria-label="기간" className="flex rounded-lg border bg-surface p-0.5">
              {(
                [
                  ["week", "이번 주"],
                  ["all", "전체"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  role="tab"
                  aria-selected={period === key}
                  onClick={() => setPeriod(key)}
                  className={cn(
                    "rounded-md px-2.5 py-1 text-xs transition-colors",
                    period === key ? "bg-background font-semibold text-foreground shadow-xs ring-1 ring-border" : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          }
        >
          {m ? (
            <>
              <p className="mb-3 rounded-lg bg-surface px-3 py-2 text-[13px]">
                <span className="text-muted-foreground">쏠림 · 상위 20% ({m.share.people}명)가 맡은 비율 </span>
                <span className={cn("text-base font-semibold tabular-nums", m.share.rate >= 40 && "text-primary-hover")}>{m.share.rate}%</span>
                <span className="block text-xs text-muted-foreground tabular-nums">
                  전체 {m.share.total}건 중 {m.share.taken}건 · 최다 {m.load.stats.max} · 최소 {m.load.stats.min} · 고르면 20% 근처예요
                </span>
              </p>
              <WorkloadChart data={m.load.list} />
            </>
          ) : (
            <Skeleton className="h-56" />
          )}
        </Panel>
        <div className="space-y-4">
          <Panel title="신뢰도 분포" subtitle="최근 90일 펑크·확정 후 취소·늦은 체크인 기록으로 계산 (가정)">
            {m?.rel ? <ReliabilityView rel={m.rel} /> : <Skeleton className="h-32" />}
          </Panel>
          <Panel title="확정 후 취소 사유" subtitle="통역사가 확정된 뒤 앱에서 취소한 이유">
            {!m ? (
              <Skeleton className="h-32" />
            ) : m.cancel.withdrawn.reasons.length === 0 ? (
              <Empty>확정 후 취소가 없어요</Empty>
            ) : (
              <ReasonChart data={m.cancel.withdrawn.reasons} />
            )}
          </Panel>
          <Panel title="펑크 사유" subtitle="확정된 뒤 당일 불참한 이유">
            {!m ? (
              <Skeleton className="h-32" />
            ) : m.cancel.noShow.reasons.length === 0 ? (
              <Empty>펑크가 없어요</Empty>
            ) : (
              <ReasonChart data={m.cancel.noShow.reasons} />
            )}
          </Panel>
        </div>
      </DashSection>

      <DashSection icon={SparklesIcon} title="품질·개선" desc="현장 신호로 문서를 고치기">
        <ImprovementPanel tickets={tickets} />
        <ChangePanel now={now} />
      </DashSection>
    </div>
  );
}

/** 주제 묶음: 아이콘 + 소제목 + 한 줄 설명, 안은 PC 2열 */
function DashSection({ icon: Icon, title, desc, children }: { icon: LucideIcon; title: string; desc: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="space-y-3">
      <div className="flex items-center gap-2.5 border-b pb-2">
        <span className="flex size-7 items-center justify-center rounded-lg bg-primary-soft text-primary-hover">
          <Icon className="size-4" />
        </span>
        <h2 className="text-base font-semibold">{title}</h2>
        <span className="text-[13px] text-muted-foreground">{desc}</span>
      </div>
      <div className="grid gap-4 xl:grid-cols-2 [&>*]:min-w-0">{children}</div>
    </section>
  );
}

/** 유입 경로: 휴대폰은 카드, PC는 표 */
function SourceView({ source }: { source: ReturnType<typeof bySource> }) {
  return (
    <>
      <div className="grid gap-2 md:hidden">
        {source.map((s) => (
          <div key={s.source} className="flex items-end justify-between gap-3 rounded-lg bg-surface px-3 py-2.5">
            <div>
              <p className="text-[13px] font-semibold">{SOURCE_LABELS[s.source]}</p>
              <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                요청 {s.requests} · 시작 {s.started} · 누락 {s.missed}
              </p>
            </div>
            <p className="text-right tabular-nums">
              <span className="block text-[11px] text-muted-foreground">누락률</span>
              <span className="text-lg font-semibold">{s.rate}%</span>
            </p>
          </div>
        ))}
      </div>
      <table className="hidden w-full text-[13px] md:table">
        <thead>
          <tr className="border-b text-left text-xs text-muted-foreground">
            <th className="py-2 font-normal">요청 경로</th>
            <th className="py-2 text-right font-normal">요청</th>
            <th className="py-2 text-right font-normal">시작됨</th>
            <th className="py-2 text-right font-normal">누락</th>
            <th className="py-2 text-right font-normal">누락률</th>
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {source.map((s) => (
            <tr key={s.source} className="border-b last:border-b-0">
              <td className="py-2.5">{SOURCE_LABELS[s.source]}</td>
              <td className="py-2.5 text-right">{s.requests}</td>
              <td className="py-2.5 text-right">{s.started}</td>
              <td className="py-2.5 text-right">{s.missed}</td>
              <td className="py-2.5 text-right font-semibold">{s.rate}%</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function MissedAttempts({ data }: { data: ReturnType<typeof missedAttempts> }) {
  const router = useRouter();
  if (data.items.length === 0) return <Empty>미배정으로 시작된 요청이 없어요</Empty>;
  const groups = [
    { label: "시도 없음", count: data.none, hint: "모집하지 않고 시작 시각을 넘겼어요" },
    { label: "1회 시도", count: data.once, hint: "한 번 실패한 뒤 다시 배정하지 못했어요" },
    { label: "2회 이상 시도", count: data.many, hint: "여러 번 시도해도 배정하지 못했어요" },
  ];
  return (
    <>
      <div className="grid gap-2 sm:grid-cols-3">
        {groups.map((g) => (
          <div key={g.label} className="rounded-lg bg-surface px-3 py-2">
            <p className="text-xs text-muted-foreground">{g.label}</p>
            <p className="mt-0.5 text-lg font-semibold tabular-nums">{g.count}건</p>
            <p className="text-xs text-muted-foreground">{g.hint}</p>
          </div>
        ))}
      </div>
      {/* 휴대폰: 건마다 카드 */}
      <div className="mt-3 space-y-2 md:hidden">
        {data.items.map((i) => (
          <div key={i.id} className="rounded-lg border px-3 py-2.5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[13px] font-semibold">{i.label}</p>
                <p className="text-xs text-muted-foreground tabular-nums">{formatShortTime(i.startsAt)} 시작</p>
              </div>
              <span className="shrink-0 rounded-md bg-muted px-2 py-0.5 text-xs font-semibold tabular-nums">{i.attempts}회 시도</span>
            </div>
            <div className="mt-2 flex items-end justify-between gap-2">
              <FailReasons i={i} />
              <Button
                variant="ghost"
                size="sm"
                className="-mr-2 shrink-0"
                onClick={() => {
                  selectRequest(i.id);
                  router.push("/");
                }}
              >
                요청 보기 ›
              </Button>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-3 hidden max-h-72 overflow-auto md:block">
        <table className="w-full text-[13px]">
          <thead className="sticky top-0 bg-background">
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th className="py-2 pr-3 font-normal whitespace-nowrap">시작</th>
              <th className="py-2 pr-3 font-normal">요청</th>
              <th className="py-2 pr-3 text-right font-normal whitespace-nowrap">시도</th>
              <th className="py-2 pr-3 font-normal">실패 사유</th>
              <th className="py-2 font-normal"></th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((i) => (
              <tr key={i.id} className="border-b align-top last:border-b-0">
                <td className="py-2 pr-3 whitespace-nowrap tabular-nums">{formatShortTime(i.startsAt)}</td>
                <td className="py-2 pr-3">{i.label}</td>
                <td className="py-2 pr-3 text-right font-semibold tabular-nums">{i.attempts}회</td>
                <td className="py-2 pr-3">
                  <FailReasons i={i} />
                </td>
                <td className="py-1 text-right">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      selectRequest(i.id);
                      router.push("/");
                    }}
                  >
                    요청 보기
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

/** 배정 시도가 실패한 사유 칩 (표와 휴대폰 카드가 함께 씀) */
function FailReasons({ i }: { i: ReturnType<typeof missedAttempts>["items"][number] }) {
  if (i.attempts === 0) return <span className="text-[13px] text-muted-foreground">시도 없음</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {i.zeroApplicants && <span className="rounded-md bg-caution-soft px-1.5 py-0.5 text-xs text-caution">지원 0명 마감</span>}
      {i.withdrawn.map((r, n) => (
        <span key={`w${n}`} className="rounded-md bg-muted px-1.5 py-0.5 text-xs">
          확정 후 취소 · {r}
        </span>
      ))}
      {i.declined.map((r, n) => (
        <span key={`d${n}`} className="rounded-md bg-muted px-1.5 py-0.5 text-xs">
          거절 · {r}
        </span>
      ))}
      {i.noShow.map((r, n) => (
        <span key={`n${n}`} className="rounded-md bg-urgent-soft px-1.5 py-0.5 text-xs text-urgent">
          펑크 · {r}
        </span>
      ))}
    </span>
  );
}

/** 병원 취소·환자 노쇼: 종류별 건수와 보전 비율별 건수 */
function CompensationView({ comp }: { comp: ReturnType<typeof compensationStats> }) {
  if (comp.total === 0) return <Empty>병원 취소·환자 노쇼가 없어요</Empty>;
  const cells = [
    { label: "전액 보전", count: comp.full, hint: "기본값: 환자 노쇼 · 당일 취소" },
    { label: "일부 보전", count: comp.half, hint: "기본값: 전날 취소" },
    { label: "보전 없음", count: comp.none, hint: "기본값: 이틀 전 이상 취소" },
  ];
  return (
    <>
      <p className="mb-2 text-[13px] tabular-nums">
        병원 취소 <span className="font-semibold">{comp.hospitalCancel}건</span> · 환자 노쇼 <span className="font-semibold">{comp.patientNoShow}건</span>
      </p>
      <div className="grid grid-cols-3 gap-2">
        {cells.map((c) => (
          <div key={c.label} className="rounded-lg bg-surface px-3 py-2">
            <p className="text-xs text-muted-foreground">{c.label}</p>
            <p className="mt-0.5 text-lg font-semibold tabular-nums">{c.count}건</p>
            <p className="text-[11px] text-muted-foreground">{c.hint}</p>
          </div>
        ))}
      </div>
    </>
  );
}

/** 신뢰도 구간별 인원 (70 미만만 색) + 낮은 순 3명 */
function ReliabilityView({ rel }: { rel: ReturnType<typeof reliabilityDistribution> }) {
  const max = Math.max(1, ...rel.bands.map((b) => b.count));
  return (
    <>
      <ul className="space-y-1.5">
        {rel.bands.map((b) => {
          const watch = b.key === "watch" || b.key === "low";
          return (
            <li key={b.key} className="grid grid-cols-[64px_1fr_36px] items-center gap-2 text-[13px]">
              <span className="text-xs text-muted-foreground tabular-nums">{b.label}</span>
              <span className="h-3.5 rounded-sm bg-muted/40">
                <span
                  className="block h-full rounded-sm"
                  style={{
                    width: `${(b.count / max) * 100}%`,
                    background: watch && b.count > 0 ? SERIES : BAR_BASE,
                    opacity: watch && b.count > 0 ? 1 : BAR_BASE_OPACITY,
                  }}
                />
              </span>
              <span className="text-right tabular-nums">{b.count}명</span>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-xs text-muted-foreground tabular-nums">
        평균 {rel.average}점 · 통역사 {rel.total}명
        {rel.lowest.length > 0 && <> · 낮은 순 {rel.lowest.map((p) => `${p.name} ${p.score}`).join(", ")}</>}
      </p>
    </>
  );
}

function ChangePanel({ now }: { now: number }) {
  const changes = usePolicyChanges();
  const s = changes ? changeSummary(changes, now) : null;
  return (
    <div className="xl:col-span-2">
      <Panel
        title="변화 반영"
        subtitle="최근 30일 매뉴얼·가이드북 변경과 통역사 확인률"
        action={
          <Link href="/changes" className="shrink-0 text-[13px] font-semibold text-primary underline-offset-4 hover:underline">
            변경 이력으로
          </Link>
        }
      >
        {!s ? (
          <Skeleton className="h-24" />
        ) : (
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat compact label="정책 변경" value={`${s.policy}건`} hint="운영자가 직접 고친 변경" />
            <Stat compact label="현장 데이터" value={`${s.field}건`} hint="개선 후보에서 반영한 변경" />
            <Stat
              compact
              label="평균 확인률"
              value={s.averageRate === null ? "-" : `${s.averageRate}%`}
              hint={s.notified === 0 ? "통역사에게 알린 변경이 없어요" : `통역사에게 알린 변경 ${s.notified}건 기준`}
            />
          </div>
        )}
      </Panel>
    </div>
  );
}

function ImprovementPanel({ tickets }: { tickets: ReturnType<typeof useTickets>["tickets"] }) {
  const { deflections } = useImprovementRecords();
  const m = tickets && deflections ? improvementMetrics(tickets, deflections.length) : null;
  const rows = tickets ? improvementTable(tickets) : null;
  return (
    <div className="space-y-3 xl:col-span-2">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {!m ? (
          Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-28 rounded-xl" />)
        ) : (
          <>
            <Stat label="가이드북으로 해결된 보고" value={`${m.deflection.count}건 · ${m.deflection.rate}%`} hint={`보고 시도 ${m.deflection.attempts}건 중`} />
            <Stat label="답변 초안 정확도" value={`${m.accuracy.rate}%`} hint={`초안이 있던 ${m.accuracy.withDraft}건 중 그대로 보냄 ${m.accuracy.asIs}건`} />
            <Stat label="초안 없음 비율" value={`${m.noDraft.rate}%`} hint={`답변한 ${m.noDraft.replies}건 중 초안 없음 ${m.noDraft.count}건`} />
          </>
        )}
      </div>
      <p className="text-[13px] text-muted-foreground">현장 신호가 쌓이면 가이드북과 매뉴얼을 고쳐, 다음 답변이 더 정확해지게 해요.</p>
      <Panel
        title="개선 후보"
        subtitle="같은 유형에서 예외, 초안 수정, 초안 없음이 합쳐서 3회 이상이면 개선 후보예요. 반영하면 0으로 돌아가요"
        action={
          <Link href="/tickets" className="shrink-0 text-[13px] font-semibold text-primary underline-offset-4 hover:underline">
            문의·이슈함으로
          </Link>
        }
      >
        {!rows ? (
          <Skeleton className="h-40" />
        ) : rows.length === 0 ? (
          <Empty>처리한 이슈가 없어요</Empty>
        ) : (
          <>
          {/* 휴대폰: 유형마다 한 줄, 숫자는 작은 칩 */}
          <ul className="divide-y md:hidden">
            {rows.map((r) => (
              <li key={r.type} className="py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[13px] font-semibold">{TICKET_TYPE_LABELS[r.type]}</p>
                  {r.isCandidate && (
                    <Link
                      href={`/improvements?type=${r.type}`}
                      className="inline-flex shrink-0 items-center gap-1 rounded-md bg-primary-soft px-1.5 py-0.5 text-xs text-primary-hover"
                    >
                      <ScrollTextIcon className="size-3" />
                      개선 후보
                    </Link>
                  )}
                </div>
                <p className="mt-1 flex flex-wrap gap-1 text-xs tabular-nums text-muted-foreground">
                  <span className="rounded-md bg-surface px-1.5 py-0.5">처리 {r.handled}</span>
                  <span className="rounded-md bg-surface px-1.5 py-0.5">예외 {r.exceptions}</span>
                  <span className="rounded-md bg-surface px-1.5 py-0.5">초안 수정 {r.edited}</span>
                  <span className="rounded-md bg-surface px-1.5 py-0.5">초안 없음 {r.noDraft}</span>
                </p>
              </li>
            ))}
          </ul>
          <table className="hidden w-full text-[13px] md:table">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="py-2 font-normal">유형</th>
                <th className="py-2 text-right font-normal">처리</th>
                <th className="py-2 text-right font-normal">예외</th>
                <th className="py-2 text-right font-normal">초안 수정</th>
                <th className="py-2 text-right font-normal">초안 없음</th>
                <th className="py-2 font-normal"></th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {rows.map((r) => (
                <tr key={r.type} className="border-b last:border-b-0">
                  <td className="py-2.5">{TICKET_TYPE_LABELS[r.type]}</td>
                  <td className="py-2.5 text-right">{r.handled}</td>
                  <td className="py-2.5 text-right">{r.exceptions}</td>
                  <td className="py-2.5 text-right">{r.edited}</td>
                  <td className="py-2.5 text-right">{r.noDraft}</td>
                  <td className="py-2.5 pl-4 text-right whitespace-nowrap">
                    {r.isCandidate && (
                      <Link
                        href={`/improvements?type=${r.type}`}
                        className="inline-flex items-center gap-1 rounded-md bg-primary-soft px-1.5 py-0.5 text-xs text-primary-hover hover:underline"
                      >
                        <ScrollTextIcon className="size-3" />
                        개선 후보
                      </Link>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </>
        )}
      </Panel>
    </div>
  );
}

function Stat({ label, value, hint, compact = false }: { label: string; value: string; hint: string; compact?: boolean }) {
  return (
    <div className={cn("min-w-0 rounded-xl border", compact ? "p-3" : "p-4")}>
      <p className={cn("text-muted-foreground", compact ? "text-xs" : "text-[13px]")}>{label}</p>
      <p className={cn("mt-1 font-semibold tabular-nums", compact ? "text-xl" : "text-2xl")}>{value}</p>
      <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

function Panel({
  title,
  subtitle,
  action,
  children,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section aria-label={title} className="rounded-xl border p-4">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">{title}</h2>
          {subtitle && <p className="text-xs text-muted-foreground">{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="py-10 text-center text-[13px] text-muted-foreground">{children}</p>;
}

function TooltipBox({ title, lines }: { title: string; lines: string[] }) {
  return (
    <div className="rounded-lg border bg-background px-3 py-2 text-xs shadow-sm">
      <p className="font-semibold">{title}</p>
      {lines.map((l) => (
        <p key={l} className="text-muted-foreground">
          {l}
        </p>
      ))}
    </div>
  );
}

function TrendChart({ data }: { data: ReturnType<typeof unassignedTrend> }) {
  const [table, setTable] = React.useState(false);
  if (data.length === 0) return <Empty>아직 시작된 요청이 없어요</Empty>;
  const rows = data.map((d) => ({ ...d, label: dayLabel(d.day) }));
  const last = rows[rows.length - 1];
  return (
    <>
      {table ? (
        <table className="w-full text-[13px] tabular-nums">
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th className="py-1.5 font-normal">날짜</th>
              <th className="py-1.5 text-right font-normal">시작</th>
              <th className="py-1.5 text-right font-normal">누락</th>
              <th className="py-1.5 text-right font-normal">미배정률</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((d) => (
              <tr key={d.day} className="border-b last:border-b-0">
                <td className="py-1.5">{d.label}</td>
                <td className="py-1.5 text-right">{d.total}</td>
                <td className="py-1.5 text-right">{d.missed}</td>
                <td className="py-1.5 text-right font-semibold">{d.rate}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <ChartContainer config={singleSeries("rate", "미배정률")} className="aspect-auto h-56 w-full">
          <AreaChart data={rows} margin={{ top: 16, right: 44, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: "var(--border)" }} tick={AXIS_TICK} interval="preserveStartEnd" minTickGap={24} />
            <YAxis tickLine={false} axisLine={false} width={40} tick={AXIS_TICK} tickFormatter={(v) => `${v}%`} allowDecimals={false} domain={[0, (max: number) => Math.max(10, Math.ceil(max / 10) * 10)]} />
            <ReferenceLine y={GOAL_RATE} stroke="var(--muted-foreground)" strokeDasharray="4 4" ifOverflow="extendDomain" />
            <ChartTooltip
              cursor={{ stroke: "var(--border)" }}
              content={({ active, payload }) => {
                const d = active ? payload?.[0]?.payload : null;
                return d ? <TooltipBox title={d.label} lines={[`미배정률 ${d.rate}%`, `시작 ${d.total}건 중 ${d.missed}건 누락`]} /> : null;
              }}
            />
            <Area
              dataKey="rate"
              type="linear"
              stroke={SERIES}
              strokeWidth={2}
              fill={SERIES}
              fillOpacity={0.1}
              dot={{ r: 4, fill: SERIES, stroke: "var(--background)", strokeWidth: 2 }}
              activeDot={{ r: 5, fill: SERIES, stroke: "var(--background)", strokeWidth: 2 }}
              isAnimationActive={false}
            >
              {/* 끝점에만 값 표시 */}
              <LabelList
                dataKey="rate"
                content={(p) => {
                  const { x, y, index } = p as { x: number; y: number; index: number };
                  if (index !== rows.length - 1) return null;
                  return (
                    <text x={x + 8} y={y + 4} fill="var(--foreground)" fontSize={12} fontWeight={600}>
                      {last.rate}%
                    </text>
                  );
                }}
              />
            </Area>
          </AreaChart>
        </ChartContainer>
      )}
      <button
        type="button"
        onClick={() => setTable((v) => !v)}
        className="mt-2 text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
      >
        {table ? "차트로 보기" : "표로 보기"}
      </button>
    </>
  );
}

const BAR_ROW = 22;

function WorkloadChart({ data }: { data: { id: string; name: string; count: number }[] }) {
  // 평균에서 표준편차의 1.5배 넘게 벗어난 사람만 색: 많으면 주황(쏠림), 적으면 파랑(여유)
  const n = data.length || 1;
  const mean = data.reduce((s, d) => s + d.count, 0) / n;
  const sd = Math.sqrt(data.reduce((s, d) => s + (d.count - mean) ** 2, 0) / n);
  const tone = (c: number) => (sd > 0 && c >= mean + 1.5 * sd ? "high" : sd > 0 && c <= mean - 1.5 * sd ? "low" : "base");
  return (
    <>
      <div className="max-h-72 overflow-y-auto pr-1">
        <ChartContainer config={singleSeries("count", "배정 건수")} className="aspect-auto w-full" style={{ height: data.length * BAR_ROW + 8 }}>
          <BarChart data={data} layout="vertical" margin={{ top: 0, right: 28, left: 0, bottom: 0 }} barCategoryGap={4}>
            <YAxis type="category" dataKey="name" width={76} tickLine={false} axisLine={false} tick={AXIS_TICK} interval={0} />
            <XAxis type="number" hide allowDecimals={false} domain={[0, "dataMax"]} />
            <ReferenceLine x={mean} stroke="var(--foreground)" strokeOpacity={0.35} strokeDasharray="3 3" />
            <ChartTooltip
              cursor={{ fill: "var(--muted)" }}
              content={({ active, payload }) => {
                const d = active ? payload?.[0]?.payload : null;
                return d ? <TooltipBox title={d.name} lines={[`배정 ${d.count}건 · 평균 ${Math.round(mean * 10) / 10}건`]} /> : null;
              }}
            />
            <Bar dataKey="count" radius={[0, 4, 4, 0]} barSize={14} minPointSize={0} isAnimationActive={false}>
              {data.map((d) => {
                const t = tone(d.count);
                return <Cell key={d.id} fill={t === "high" ? SERIES : t === "low" ? BAR_LOW : BAR_BASE} fillOpacity={t === "base" ? BAR_BASE_OPACITY : 1} />;
              })}
              <LabelList dataKey="count" position="right" fill="var(--foreground)" fontSize={12} />
            </Bar>
          </BarChart>
        </ChartContainer>
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
        <span className="flex items-center gap-1">
          <span className="h-px w-4 border-t border-dashed border-foreground/40" />
          평균 {Math.round(mean * 10) / 10}건
        </span>
        <span className="flex items-center gap-1">
          <span className="size-2 rounded-sm" style={{ background: "var(--chart-1)" }} />
          많이 몰림
        </span>
        <span className="flex items-center gap-1">
          <span className="size-2 rounded-sm" style={{ background: BAR_LOW }} />
          여유 있음
        </span>
      </div>
    </>
  );
}

function ReasonChart({ data }: { data: { code: string; label: string; count: number }[] }) {
  const top = Math.max(...data.map((d) => d.count));
  return (
    <ChartContainer config={singleSeries("count", "건수")} className="aspect-auto w-full" style={{ height: data.length * 32 + 8 }}>
      <BarChart data={data} layout="vertical" margin={{ top: 0, right: 84, left: 0, bottom: 0 }} barCategoryGap={8}>
        <YAxis type="category" dataKey="label" width={96} tickLine={false} axisLine={false} tick={AXIS_TICK} interval={0} />
        <XAxis type="number" hide allowDecimals={false} domain={[0, "dataMax"]} />
        <ChartTooltip
          cursor={{ fill: "var(--muted)" }}
          content={({ active, payload }) => {
            const d = active ? payload?.[0]?.payload : null;
            return d ? <TooltipBox title={d.label} lines={[`${d.count}건`]} /> : null;
          }}
        />
        <Bar dataKey="count" radius={[0, 4, 4, 0]} barSize={16} isAnimationActive={false}>
          {data.map((d) => (
            <Cell key={d.code} fill={d.count === top ? SERIES : BAR_BASE} fillOpacity={d.count === top ? 1 : BAR_BASE_OPACITY} />
          ))}
          <LabelList
            dataKey="count"
            content={(p) => {
              const { x, y, width, height, value, index } = p as { x: number; y: number; width: number; height: number; value: number; index: number };
              const isTop = data[index]?.count === top;
              return (
                <text x={x + width + 6} y={y + height / 2 + 4} fontSize={12} fill="var(--foreground)">
                  {value}
                  {isTop && (
                    <tspan fill="var(--primary-hover)" fontWeight={600} dx={6}>
                      가장 많음
                    </tspan>
                  )}
                </text>
              );
            }}
          />
        </Bar>
      </BarChart>
    </ChartContainer>
  );
}

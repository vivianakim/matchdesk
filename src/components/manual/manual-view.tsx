"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowLeftIcon,
  BookOpenIcon,
  Building2Icon,
  CircleHelpIcon,
  ClockIcon,
  CompassIcon,
  HistoryIcon,
  HourglassIcon,
  ListChecksIcon,
  MessageCircleWarningIcon,
  MessageSquareTextIcon,
  PencilIcon,
  RefreshCwIcon,
  ScaleIcon,
  ScrollTextIcon,
  ShieldCheckIcon,
  TriangleAlertIcon,
  type LucideIcon,
  AwardIcon,
  ClipboardCheckIcon,
} from "lucide-react";
import { AssignmentDoc, GradeCriteriaDoc, ReliabilityDoc } from "./evaluation-docs";
import { GRADE_CRITERIA } from "@/lib/interpreters/grades";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { effectiveRule, type DocEdit } from "@/lib/docs/edits";
import { useDocEdits } from "@/lib/docs/use-doc-edits";
import { registerDocChange, type ChangeMeta } from "@/app/actions/changes";
import type { DocEditInput } from "@/app/actions/tickets";
import { ChangeDialog } from "@/components/changes/change-dialog";
import { CountChip, DocBlock, DocItem, ExpandAllButton, useOpenItems } from "@/components/docs/doc-item";
import { selectTicket } from "@/lib/tickets/selection";
import { useTickets } from "@/lib/tickets/use-tickets";
import { improvementStats, signalSummary, type ImprovementStat } from "@/lib/tickets/logic";
import { BUSINESS_DIRECTION, MANUAL_SECTIONS, PLAYBOOKS, TICKET_TYPE_LABELS, type Playbook } from "@/lib/tickets/playbook";
import { HOSPITAL_CHANNEL_LABEL, INTERPRETER_CHANNEL_LABEL, effectiveTemplates } from "@/lib/tickets/templates";

const DIRECTION_ID = "direction";
const ASSIGN_ID = "assignment";
const GRADES_ID = "grades";
const RELIABILITY_ID = "reliability";
const HISTORY_ID = "history";

/** 구역마다 한눈에 알아보는 아이콘 */
const SECTION_ICONS: Record<string, LucideIcon> = {
  late: ClockIcon,
  hospital_delay: HourglassIcon,
  patient_complaint: MessageCircleWarningIcon,
  procedure_change: RefreshCwIcon,
  terminology: BookOpenIcon,
  hospital: Building2Icon,
  other: CircleHelpIcon,
  [ASSIGN_ID]: ClipboardCheckIcon,
  [GRADES_ID]: AwardIcon,
  [RELIABILITY_ID]: ShieldCheckIcon,
  [DIRECTION_ID]: CompassIcon,
};

/** 첫 문장만 (접힌 줄 미리보기) */
const firstSentence = (text: string) => text.split(/(?<=\.)\s/)[0];

/** 운영자 매뉴얼: 이슈 유형별 체크리스트·규정·예외 상황·재발 방지 + 운영 방향 (PRD 8번) */
export function ManualView() {
  const router = useRouter();
  const params = useSearchParams();
  const section = params.get("section");
  const fromTicket = params.get("from");
  const { tickets } = useTickets();
  const candidates = React.useMemo(() => (tickets ? improvementStats(tickets).filter((c) => c.isCandidate) : []), [tickets]);
  const edits = useDocEdits();

  // 주소로 고른 구역으로 이동
  React.useEffect(() => {
    if (section) document.getElementById(section)?.scrollIntoView();
  }, [section]);

  const openIds = React.useMemo(() => [...MANUAL_SECTIONS.map((s) => s.id as string), GRADES_ID, RELIABILITY_ID, DIRECTION_ID], []);
  const items = useOpenItems(openIds, section);
  // 목차 표시: 목차로 고르든 본문에서 직접 열든 지금 보는 항목 (개정 이력은 접히는 항목이 아니라 주소로)
  const active = items.current ?? (section === HISTORY_ID ? HISTORY_ID : null);
  const hrefFor = (id: string) => `/manual?section=${id}${fromTicket ? `&from=${fromTicket}` : ""}`;
  const toc = [
    ...MANUAL_SECTIONS.map((s) => ({ id: s.id as string, label: PLAYBOOKS[s.types[0]].title })),
    { id: ASSIGN_ID, label: "배정 방식" },
    { id: GRADES_ID, label: "통역사 등급 기준" },
    { id: RELIABILITY_ID, label: "신뢰도·확정 후 취소" },
    { id: DIRECTION_ID, label: "운영 방향" },
    { id: HISTORY_ID, label: "개정 이력" },
  ];

  return (
    <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-[180px_minmax(0,1fr)] md:gap-8">
      <nav aria-label="운영자 매뉴얼 목차" className="min-w-0 space-y-3 md:sticky md:top-20">
        {fromTicket && (
          <Button
            variant="outline"
            size="sm"
            className="w-full"
            onClick={() => {
              selectTicket(fromTicket);
              router.push("/tickets");
            }}
          >
            <ArrowLeftIcon />
            이슈로 돌아가기
          </Button>
        )}
        {/* 휴대폰: 목차를 가로로 밀어 보는 칩 줄 */}
        <ul className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1 md:mx-0 md:block md:space-y-0.5 md:overflow-visible md:px-0 md:pb-0">
          {toc.map((item) => (
            <li key={item.id} className="shrink-0">
              <Link
                href={hrefFor(item.id)}
                replace
                scroll={false}
                aria-current={active === item.id ? "true" : undefined}
                className={cn(
                  "flex items-center gap-2 whitespace-nowrap rounded-md px-2.5 py-1.5 text-[13px] transition-colors",
                  active === item.id ? "bg-primary-soft font-semibold text-primary-hover" : "text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
              >
                {(() => {
                  const Icon = item.id === HISTORY_ID ? HistoryIcon : (SECTION_ICONS[item.id] ?? CircleHelpIcon);
                  return <Icon className="size-3.5 shrink-0" />;
                })()}
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <div className="min-w-0 max-w-3xl space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold">운영자 매뉴얼 (가정)</h1>
            <p className="mt-1 text-[13px] text-muted-foreground">이슈 유형별로 먼저 확인할 것과 규정을 정리했어요. 누르면 펼쳐져요. 예외는 상황을 보고 판단해 주세요.</p>
          </div>
          <ExpandAllButton allOpen={items.allOpen} onChange={items.setAll} />
        </div>

        {MANUAL_SECTIONS.map((s) => (
          <RuleSection
            key={s.id}
            id={s.id}
            playbook={PLAYBOOKS[s.types[0]]}
            active={active === s.id}
            open={items.isOpen(s.id)}
            onToggle={() => items.toggle(s.id)}
            candidate={candidates.find((c) => (s.types as readonly string[]).includes(c.type)) ?? null}
            edits={edits}
            templateTypes={s.types}
          />
        ))}

        <DocItem
          id={ASSIGN_ID}
          icon={ClipboardCheckIcon}
          title="배정 방식: 모집 후 점수로 확정"
          preview="조건이 맞는 통역사에게 짧게 지원을 받고, 마감할 때 점수 1위를 확정해요."
          badges={<CountChip>4가지</CountChip>}
          open={items.isOpen(ASSIGN_ID)}
          highlighted={active === ASSIGN_ID}
          onToggle={() => items.toggle(ASSIGN_ID)}
        >
          <AssignmentDoc />
        </DocItem>

        <DocItem
          id={GRADES_ID}
          icon={AwardIcon}
          title="통역사 등급과 숙련도 기준"
          preview="두 언어 실력, 의료통역 교육, 현장 경험으로 S·A·B·C를 나눠요."
          badges={<CountChip>{GRADE_CRITERIA.length}등급</CountChip>}
          open={items.isOpen(GRADES_ID)}
          highlighted={active === GRADES_ID}
          onToggle={() => items.toggle(GRADES_ID)}
        >
          <GradeCriteriaDoc />
        </DocItem>

        <DocItem
          id={RELIABILITY_ID}
          icon={ShieldCheckIcon}
          title="신뢰도·확정 후 취소·전날 확인"
          preview="펑크·확정 후 취소·늦은 체크인을 점수로 남겨 확정 순서에 반영해요."
          badges={<CountChip>3가지</CountChip>}
          open={items.isOpen(RELIABILITY_ID)}
          highlighted={active === RELIABILITY_ID}
          onToggle={() => items.toggle(RELIABILITY_ID)}
        >
          <ReliabilityDoc />
        </DocItem>

        <DocItem
          id={DIRECTION_ID}
          icon={CompassIcon}
          title="운영 방향"
          preview="예외를 판단할 때 참고해요."
          badges={<CountChip>{BUSINESS_DIRECTION.length}가지</CountChip>}
          open={items.isOpen(DIRECTION_ID)}
          highlighted={active === DIRECTION_ID}
          onToggle={() => items.toggle(DIRECTION_ID)}
        >
          <p className="text-xs text-muted-foreground">예외를 판단할 때 참고해요.</p>
          <dl className="space-y-2 text-[13px]">
            {BUSINESS_DIRECTION.map((d) => (
              <div key={d.label} className="grid gap-0.5 sm:grid-cols-[96px_1fr] sm:gap-2">
                <dt className="font-semibold text-muted-foreground">{d.label}</dt>
                <dd>{d.text}</dd>
              </div>
            ))}
          </dl>
        </DocItem>

        <section id={HISTORY_ID} className={cn("scroll-mt-24 flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3 sm:p-4", section === HISTORY_ID && "border-primary ring-1 ring-primary")}>
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary-hover">
              <HistoryIcon className="size-[18px]" />
            </span>
            <div>
            <h2 className="font-semibold">개정 이력</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">정책 변경과 현장 데이터로 고친 기록, 통역사 확인 현황은 변경 이력에 모여 있어요.</p>
            </div>
          </div>
          <Button variant="outline" asChild>
            <Link href="/changes">
              <HistoryIcon />
              변경 이력 보기
            </Link>
          </Button>
        </section>
      </div>
    </div>
  );
}

function RuleSection({
  id,
  playbook,
  active,
  open,
  onToggle,
  candidate,
  edits,
  templateTypes,
}: {
  id: string;
  playbook: Playbook;
  active: boolean;
  open: boolean;
  onToggle: () => void;
  candidate: ImprovementStat | null;
  edits: DocEdit[];
  templateTypes: readonly string[];
}) {
  const router = useRouter();
  const rule = effectiveRule(id, playbook.rule, edits);
  const templates = effectiveTemplates(edits).filter((t) => templateTypes.includes(t.type));
  const [editing, setEditing] = React.useState(false);
  const [ruleDraft, setRuleDraft] = React.useState("");
  const [templateDrafts, setTemplateDrafts] = React.useState<Record<string, string>>({});
  const [pending, setPending] = React.useState<DocEditInput[] | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [problem, setProblem] = React.useState<string | null>(null);

  const start = () => {
    setRuleDraft(rule.text);
    setTemplateDrafts(Object.fromEntries(templates.map((t) => [t.id, t.body])));
    setProblem(null);
    setEditing(true);
  };

  const changedEdits = (): DocEditInput[] => [
    ...(ruleDraft.trim() && ruleDraft.trim() !== rule.text.trim() ? [{ doc: "manual" as const, key: id, title: null, body: ruleDraft.trim(), issueTypes: [] }] : []),
    ...templates
      .filter((t) => templateDrafts[t.id]?.trim() && templateDrafts[t.id].trim() !== t.body.trim())
      .map((t) => ({ doc: "template" as const, key: t.id, title: t.title, body: templateDrafts[t.id].trim(), issueTypes: [t.type] })),
  ];

  const submit = async (meta: ChangeMeta) => {
    if (!pending) return;
    setBusy(true);
    const res = await registerDocChange({ source: "policy", type: null, edits: pending, meta });
    setBusy(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    setPending(null);
    setEditing(false);
    toast.success(meta.notify ? "매뉴얼을 고치고 통역사에게 알렸어요" : "매뉴얼을 고쳤어요");
    router.push(`/changes#change-${res.data.id}`);
  };

  const editButtons = editing ? (
    <div className="flex gap-2">
      <Button variant="ghost" size="sm" onClick={() => setEditing(false)}>
        취소
      </Button>
      <Button
        size="sm"
        onClick={() => {
          const list = changedEdits();
          if (list.length === 0) return setProblem("바뀐 내용이 없어요");
          setProblem(null);
          setPending(list);
        }}
      >
        저장
      </Button>
    </div>
  ) : (
    <Button variant="ghost" size="sm" onClick={start}>
      <PencilIcon />
      수정
    </Button>
  );

  return (
    <DocItem
      id={id}
      icon={SECTION_ICONS[id] ?? CircleHelpIcon}
      title={playbook.title}
      preview={firstSentence(rule.text)}
      badges={
        <>
          <CountChip>체크리스트 {playbook.checklist.length}</CountChip>
          {templates.length > 0 && <CountChip>템플릿 {templates.length}</CountChip>}
          {candidate && (
            <span className="inline-flex items-center gap-1 rounded-md bg-primary-soft px-1.5 py-0.5 text-[11px] font-semibold text-primary-hover">
              <ScrollTextIcon className="size-3" />
              개선 후보
            </span>
          )}
          {rule.edited && <span className="rounded-md bg-primary-soft px-1.5 py-0.5 text-[11px] font-semibold text-primary-hover">최근 수정됨</span>}
        </>
      }
      open={open || editing}
      highlighted={active}
      onToggle={() => !editing && onToggle()}
      action={editButtons}
    >
      {problem && (
        <p role="alert" className="text-xs font-semibold text-urgent">
          {problem}
        </p>
      )}
      <ChangeDialog
        open={pending !== null}
        what={`운영자 매뉴얼 · ${playbook.title}`}
        defaultNotify={false}
        busy={busy}
        onCancel={() => setPending(null)}
        onSubmit={submit}
      />

      <DocBlock icon={ListChecksIcon} title="즉시 체크리스트">
        <ol className="space-y-1.5 text-[13px]">
          {playbook.checklist.map((item, i) => (
            <li key={item} className="flex gap-2">
              <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-semibold tabular-nums">{i + 1}</span>
              <span className="pt-px">{item}</span>
            </li>
          ))}
        </ol>
      </DocBlock>

      <DocBlock icon={ScaleIcon} title="기본 규정" tone="rule">
        {editing ? (
          <Textarea aria-label={`${playbook.title} 기본 규정`} rows={4} className="bg-background" value={ruleDraft} onChange={(e) => setRuleDraft(e.target.value)} />
        ) : (
          <p className="text-[13px] leading-relaxed">{rule.text}</p>
        )}
        {rule.edited && <p className="mt-1 text-xs font-semibold text-primary-hover">최근 수정됨</p>}
        {candidate && (
          <p className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-primary-hover">
            <ScrollTextIcon className="size-3.5" />
            개선 후보 · {signalSummary(candidate)}
          </p>
        )}
      </DocBlock>

      <DocBlock icon={TriangleAlertIcon} title="예외를 고려할 만한 상황" tone="warn">
        {playbook.exceptionExamples === null ? (
          <p className="text-[13px] font-semibold">이 규정은 예외 없이 지켜요.</p>
        ) : playbook.exceptionExamples.length === 0 ? (
          <p className="text-[13px] text-muted-foreground">정해 둔 예시가 없어요. 상황을 보고 판단해 주세요.</p>
        ) : (
          <>
            <ul className="list-disc space-y-1 pl-4 text-[13px]">
              {playbook.exceptionExamples.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
            <p className="mt-1.5 text-xs text-muted-foreground">판단을 돕는 예시일 뿐, 정답이나 의무가 아니에요.</p>
          </>
        )}
      </DocBlock>

      <DocBlock icon={ShieldCheckIcon} title="재발 방지">
        <p className="text-[13px]">{playbook.prevention}</p>
      </DocBlock>

      {templates.length > 0 && (
        <DocBlock
          icon={MessageSquareTextIcon}
          title={id === "hospital" ? `병원 답변 템플릿 · 출처: ${HOSPITAL_CHANNEL_LABEL}` : `답변 템플릿 · 보낼 곳: ${INTERPRETER_CHANNEL_LABEL}`}
        >
          <ul className="space-y-2 text-[13px]">
            {templates.map((t) => (
              <li key={t.id} className="rounded-lg bg-surface px-3 py-2">
                <p className="text-xs font-semibold">
                  {TICKET_TYPE_LABELS[t.type]} · {t.title}
                  {t.edited && <span className="ml-1.5 text-primary-hover">최근 수정됨</span>}
                </p>
                {editing ? (
                  <Textarea
                    aria-label={`${t.title} 템플릿`}
                    className="mt-1 bg-background"
                    rows={3}
                    value={templateDrafts[t.id] ?? t.body}
                    onChange={(e) => setTemplateDrafts((d) => ({ ...d, [t.id]: e.target.value }))}
                  />
                ) : (
                  <p className="mt-0.5">{t.body}</p>
                )}
              </li>
            ))}
          </ul>
          <p className="mt-1.5 text-xs text-muted-foreground">이름과 요청 일시는 문의 데이터로 자동으로 채워요.</p>
        </DocBlock>
      )}
    </DocItem>
  );
}

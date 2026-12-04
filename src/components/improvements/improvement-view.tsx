"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeftIcon, Loader2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { formatShortTime } from "@/lib/demo-clock";
import { applyImprovement, type DocEditInput } from "@/app/actions/tickets";
import { registerDocChange, type ChangeMeta } from "@/app/actions/changes";
import { ChangeDialog } from "@/components/changes/change-dialog";
import type { ImprovementTarget, TicketType } from "@/lib/db/types";
import { effectiveRule, effectiveSectionsForType, sectionBodyText, type DocEdit } from "@/lib/docs/edits";
import { useDocEdits } from "@/lib/docs/use-doc-edits";
import { draftTitle } from "@/lib/tickets/drafts";
import { improvementStats, signalSummary, type ImprovementStat, type Signal, type SignalKind } from "@/lib/tickets/logic";
import { PLAYBOOKS, TICKET_TYPE_LABELS, manualSectionFor } from "@/lib/tickets/playbook";
import { effectiveTemplates } from "@/lib/tickets/templates";
import { useTickets } from "@/lib/tickets/use-tickets";

const TARGETS: { key: ImprovementTarget; label: string }[] = [
  { key: "guide", label: "통역사 가이드북" },
  { key: "manual", label: "운영자 매뉴얼" },
  { key: "both", label: "둘 다" },
  { key: "none", label: "반영 안 함" },
];

const SIGNAL_LABELS: Record<SignalKind, string> = {
  exception: "예외 적용",
  edited: "초안 수정",
  no_draft: "초안 없음",
};

const NEW_SECTION = "__new__";
const NO_TEMPLATE = "__none__";
const NEW_TEMPLATE = "__new_template__";

/** 개선 후보 모아 보기: 신호를 시간순으로 읽고, 반영할 곳을 골라 문서를 고쳐요 */
export function ImprovementView() {
  const type = useSearchParams().get("type") as TicketType | null;
  const { tickets, error } = useTickets();
  const edits = useDocEdits();
  const stat = React.useMemo(
    () => (tickets && type ? (improvementStats(tickets).find((s) => s.type === type) ?? null) : null),
    [tickets, type]
  );

  if (error) return <p className="rounded-xl border border-urgent/30 bg-urgent-soft p-4 text-urgent">{error}</p>;
  if (!type || !(type in TICKET_TYPE_LABELS)) return <EmptyState text="이슈 유형을 찾을 수 없어요" />;
  if (!tickets) return <Skeleton className="h-96 rounded-xl" />;
  if (!stat) return <EmptyState text={`${TICKET_TYPE_LABELS[type]}에 쌓인 신호가 없어요`} />;

  return <Collected key={type} type={type} stat={stat} edits={edits} />;
}

function EmptyState({ text }: { text: string }) {
  return (
    <div className="flex flex-col items-center rounded-xl border border-dashed bg-surface px-6 py-14 text-center">
      <p className="font-semibold">{text}</p>
      <Button variant="outline" className="mt-4" asChild>
        <Link href="/tickets">문의·이슈함으로</Link>
      </Button>
    </div>
  );
}

function Collected({ type, stat, edits }: { type: TicketType; stat: ImprovementStat; edits: DocEdit[] }) {
  const router = useRouter();
  const [target, setTarget] = React.useState<ImprovementTarget | null>(null);
  const [summary, setSummary] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [problem, setProblem] = React.useState<string | null>(null);
  // 문서를 고칠 때는 변경 등록 창을 거쳐요 (이유는 한 줄 요약으로 미리 채워요)
  const [pending, setPending] = React.useState<DocEditInput[] | null>(null);

  // 가이드북 편집
  const sections = effectiveSectionsForType(type, "ko", edits);
  const [sectionId, setSectionId] = React.useState<string | null>(null);
  const [guideTitle, setGuideTitle] = React.useState("");
  const [guideBody, setGuideBody] = React.useState("");

  // 매뉴얼 편집
  const manualKey = manualSectionFor(type);
  const currentRule = effectiveRule(manualKey, PLAYBOOKS[type].rule, edits).text;
  const templates = effectiveTemplates(edits).filter((t) => t.type === type);
  const [rule, setRule] = React.useState(currentRule);
  const [templateId, setTemplateId] = React.useState(NO_TEMPLATE);
  const [templateTitle, setTemplateTitle] = React.useState("");
  const [templateBody, setTemplateBody] = React.useState("");

  const pickSection = (id: string) => {
    const s = sections.find((x) => x.id === id);
    setSectionId(id);
    setGuideTitle(s?.title ?? "");
    setGuideBody(s ? sectionBodyText(s) : "");
  };

  const chooseTarget = (k: ImprovementTarget) => {
    setTarget(k);
    setProblem(null);
    if ((k === "guide" || k === "both") && !sectionId) pickSection(sections[0]?.id ?? NEW_SECTION);
    if (k === "manual" || k === "both") setRule((r) => (r === PLAYBOOKS[type].rule ? currentRule : r));
  };

  const buildEdits = (): DocEditInput[] | string => {
    const out: DocEditInput[] = [];
    if (target === "guide" || target === "both") {
      const original = sections.find((s) => s.id === sectionId);
      if (!guideTitle.trim() || !guideBody.trim()) return "가이드북 항목의 제목과 내용을 적어 주세요";
      if (original && guideTitle.trim() === original.title && guideBody.trim() === sectionBodyText(original).trim()) {
        return "가이드북 항목을 고쳐 주세요";
      }
      out.push({
        doc: "guide",
        key: original ? original.id : null,
        title: guideTitle.trim(),
        body: guideBody.trim(),
        issueTypes: [...new Set([...(original?.issueTypes ?? []), type])],
      });
    }
    if (target === "manual" || target === "both") {
      const before = out.length;
      if (rule.trim() && rule.trim() !== currentRule.trim()) {
        out.push({ doc: "manual", key: manualKey, title: null, body: rule.trim(), issueTypes: [] });
      }
      const template = templates.find((t) => t.id === templateId);
      if (templateId === NEW_TEMPLATE) {
        if (!templateTitle.trim() || !templateBody.trim()) return "새 답변 템플릿의 이름과 내용을 적어 주세요";
        out.push({ doc: "template", key: null, title: templateTitle.trim(), body: templateBody.trim(), issueTypes: [type] });
      } else if (template && templateBody.trim() && templateBody.trim() !== template.body.trim()) {
        out.push({ doc: "template", key: template.id, title: template.title, body: templateBody.trim(), issueTypes: [type] });
      }
      if (out.length === before) return "운영자 매뉴얼을 고쳐 주세요";
    }
    return out;
  };

  const save = async () => {
    if (!target) return;
    const built = target === "none" ? [] : buildEdits();
    if (typeof built === "string") {
      setProblem(built);
      return;
    }
    if (!summary.trim()) {
      setProblem(target === "none" ? "반영하지 않는 이유를 적어 주세요" : "한 줄 요약을 적어 주세요");
      return;
    }
    setProblem(null);
    if (target !== "none") {
      setPending(built);
      return;
    }
    setBusy(true);
    const res = await applyImprovement({ type, target, summary, edits: [] });
    setBusy(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("반영 안 함으로 기록했어요");
    router.push("/tickets");
  };

  const register = async (meta: ChangeMeta) => {
    if (!pending) return;
    setBusy(true);
    const res = await registerDocChange({ source: "field", type, edits: pending, meta });
    setBusy(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    setPending(null);
    toast.success(target === "guide" ? "가이드북에 반영했어요" : target === "manual" ? "매뉴얼에 반영했어요" : "가이드북과 매뉴얼에 반영했어요");
    router.push(`/changes#change-${res.data.id}`);
  };

  return (
    <div className="space-y-4 pb-6">
      <ChangeDialog
        open={pending !== null}
        what={`현장 데이터 · ${TICKET_TYPE_LABELS[type]}`}
        defaultNotify={pending?.some((e) => e.doc === "guide") ?? false}
        defaultReason={summary}
        busy={busy}
        onCancel={() => setPending(null)}
        onSubmit={register}
      />
      <div>
        <Button variant="ghost" size="sm" className="-ml-2" asChild>
          <Link href="/tickets">
            <ArrowLeftIcon />
            문의·이슈함으로
          </Link>
        </Button>
        <h1 className="mt-1 text-xl font-semibold">{TICKET_TYPE_LABELS[type]} · 개선 후보 모아 보기</h1>
        <p className="mt-1 text-[13px] text-muted-foreground">
          {signalSummary(stat)} · 같은 일인지 모아 읽고, 어느 문서를 고칠지 판단해 주세요.
        </p>
      </div>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(320px,420px)]">
        <section aria-label="반영할 곳" className="space-y-4 rounded-xl border p-5">
          <div>
            <h2 className="font-semibold">어디에 반영할까요?</h2>
            <div role="radiogroup" aria-label="반영할 곳" className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {TARGETS.map((o) => (
                <button
                  key={o.key}
                  type="button"
                  role="radio"
                  aria-checked={target === o.key}
                  onClick={() => chooseTarget(o.key)}
                  className={cn(
                    "min-h-11 rounded-lg border px-2 text-[13px] transition-colors",
                    target === o.key ? "border-primary bg-primary-soft font-semibold text-primary-hover" : "hover:bg-surface"
                  )}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </div>

          {(target === "guide" || target === "both") && (
            <div className="space-y-2 rounded-lg bg-surface p-3">
              <p className="text-xs font-semibold text-primary-hover">통역사 가이드북</p>
              <Select value={sectionId ?? undefined} onValueChange={pickSection}>
                <SelectTrigger aria-label="고칠 가이드북 항목" className="w-full bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {sections.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.title}
                    </SelectItem>
                  ))}
                  <SelectItem value={NEW_SECTION}>새 항목 만들기</SelectItem>
                </SelectContent>
              </Select>
              <Input aria-label="항목 제목" placeholder="항목 제목" className="bg-background" value={guideTitle} onChange={(e) => setGuideTitle(e.target.value)} />
              <Textarea aria-label="항목 내용" placeholder="통역사가 읽을 내용을 적어 주세요" className="bg-background" rows={8} value={guideBody} onChange={(e) => setGuideBody(e.target.value)} />
              <p className="text-xs text-muted-foreground">앱에는 바로 반영돼요. PDF는 다음 판에 반영되고, 영어 화면에는 번역 준비 중으로 보여요.</p>
            </div>
          )}

          {(target === "manual" || target === "both") && (
            <div className="space-y-2 rounded-lg bg-surface p-3">
              <p className="text-xs font-semibold text-primary-hover">운영자 매뉴얼 · {PLAYBOOKS[type].title}</p>
              <Textarea aria-label="기본 규정" className="bg-background" rows={5} value={rule} onChange={(e) => setRule(e.target.value)} />
              <Select
                value={templateId}
                onValueChange={(id) => {
                  setTemplateId(id);
                  setTemplateTitle("");
                  setTemplateBody(templates.find((t) => t.id === id)?.body ?? "");
                }}
              >
                <SelectTrigger aria-label="고칠 답변 템플릿" className="w-full bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_TEMPLATE}>답변 템플릿은 그대로 두기</SelectItem>
                  {templates.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.title}
                    </SelectItem>
                  ))}
                  <SelectItem value={NEW_TEMPLATE}>새 답변 템플릿 만들기</SelectItem>
                </SelectContent>
              </Select>
              {templateId === NEW_TEMPLATE && (
                <Input aria-label="템플릿 이름" placeholder="템플릿 이름" className="bg-background" value={templateTitle} onChange={(e) => setTemplateTitle(e.target.value)} />
              )}
              {templateId !== NO_TEMPLATE && (
                <>
                  <Textarea aria-label="답변 템플릿" placeholder="답변을 적어 주세요" className="bg-background" rows={4} value={templateBody} onChange={(e) => setTemplateBody(e.target.value)} />
                  <p className="text-xs text-muted-foreground">{"{hospital}, {when}, {interpreter}를 쓰면 문의 데이터로 채워요. 다음 문의부터 답변 초안으로 떠요."}</p>
                </>
              )}
            </div>
          )}

          {target && (
            <div className="space-y-1.5">
              <label htmlFor="improvement-summary" className="text-xs font-semibold text-muted-foreground">
                {target === "none" ? "반영하지 않는 이유 (필수)" : "한 줄 요약 (필수, 변경 이유로 이어져요)"}
              </label>
              <Input
                id="improvement-summary"
                maxLength={120}
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder={target === "none" ? "예: 같은 병원에서만 일어난 일이라 병원에 직접 전달했어요" : "예: 상담 직전 연장 기준을 규정에 넣었어요"}
              />
            </div>
          )}

          {problem && (
            <p role="alert" className="text-xs font-semibold text-urgent">
              {problem}
            </p>
          )}

          {target && (
            <div className="flex justify-end">
              <Button disabled={busy} onClick={save}>
                {busy && <Loader2Icon className="animate-spin" />}
                {target === "none" ? "반영 안 함으로 기록" : "다음: 변경 등록"}
              </Button>
            </div>
          )}
        </section>

        <section aria-label="쌓인 신호" className="space-y-2">
          <h2 className="font-semibold">쌓인 신호 {stat.total}건</h2>
          <p className="text-xs text-muted-foreground">시간순이에요. 고칠 때 참고해 주세요.</p>
          <ol className="max-h-[70svh] space-y-2 overflow-y-auto pr-1">
            {stat.signals.map((s) => (
              <SignalCard key={`${s.ticketId}-${s.kind}`} signal={s} edits={edits} />
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}

function SignalCard({ signal: s, edits }: { signal: Signal; edits: DocEdit[] }) {
  const title = draftTitle(s.draftId, edits);
  return (
    <li className="space-y-1.5 rounded-xl border p-3 text-[13px]">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="rounded-md bg-primary-soft px-1.5 py-0.5 font-semibold text-primary-hover">{SIGNAL_LABELS[s.kind]}</span>
        <span className="text-muted-foreground">{formatShortTime(s.at)}</span>
      </div>
      {s.memo && <p>{s.memo}</p>}
      {s.note && (
        <p>
          <span className="text-xs font-semibold text-muted-foreground">예외 사유</span>
          <br />
          {s.note}
        </p>
      )}
      {s.sentText && (
        <div>
          <p className="text-xs font-semibold text-muted-foreground">보낸 답변{title && ` · ${title}`}</p>
          <p className="mt-0.5 line-clamp-5 rounded-lg bg-surface px-2.5 py-1.5 whitespace-pre-line">{s.sentText}</p>
        </div>
      )}
    </li>
  );
}

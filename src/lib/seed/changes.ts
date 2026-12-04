/**
 * 변경 기록 목업 (데모 초기화하면 이 상태로 돌아가요)
 * - 현장 데이터 1건: 병원 대기 지연 규정 개정, 전원 확인
 * - 정책 변경 1건: 확인률 80% (미확인 6명, "한 번 더 알림 보내기" 시연용)
 * - 정책 변경 1건: 데모 시각 다음 날 시행 예정, 전체 통역사 대상, 아직 아무도 확인 안 함
 */
import type { Interpreter } from "@/lib/db/types";
import { currentDocText, type DocKind } from "@/lib/docs/current";
import { textToBlocks, type DocEdit } from "@/lib/docs/edits";
import { guideSection } from "@/lib/guidebook/content";
import type { AudienceKind, ChangeSource } from "@/lib/changes/logic";
import { DAY, HOUR, MINUTE } from "@/lib/time";
import type { Rng } from "./random";

type Spec = {
  source: ChangeSource;
  ticketType: string | null;
  doc: DocKind;
  key: string;
  addition: string;
  reason: string;
  summary: string;
  registeredAgo: number;
  effectiveAfter: number;
  audience: { kind: AudienceKind; value: string | null };
  /** 확인하지 않은 통역사를 고르는 규칙 */
  pending: (i: Interpreter, index: number) => boolean;
};

const SPECS: Spec[] = [
  {
    source: "field",
    ticketType: "hospital_delay",
    doc: "manual",
    key: "hospital_delay",
    addition: "대기가 30분을 넘기면 통역사는 운영자에게 먼저 알린다.",
    reason: "병원 대기 지연 보고가 늦게 들어와 다음 일정 조정이 늦어지는 일이 반복됐어요.",
    summary: "병원 대기가 30분을 넘기면 먼저 알려 주세요",
    registeredAgo: 6 * DAY,
    effectiveAfter: 0,
    audience: { kind: "all", value: null },
    pending: () => false,
  },
  {
    source: "policy",
    ticketType: null,
    doc: "guide",
    key: "faq-decline",
    addition: "시작 24시간 이내 배정은 거절하기 전에 운영자에게 먼저 연락해 주세요.",
    reason: "직전 거절로 시작 전까지 다른 통역사를 배정하지 못하는 요청이 생겼어요.",
    summary: "24시간 이내 배정은 거절 전에 먼저 연락해 주세요",
    registeredAgo: 4 * DAY,
    effectiveAfter: 0,
    audience: { kind: "all", value: null },
    pending: (_, index) => index % 5 === 0,
  },
  {
    source: "policy",
    ticketType: null,
    doc: "guide",
    key: "faq-complaint",
    addition: "후기나 SNS에 통역사 이름이 언급되면 직접 답하지 말고 운영자에게 알려 주세요.",
    reason: "후기에 통역사가 직접 답하면 병원과 환자 사이의 분쟁에 통역사가 끼게 돼요.",
    summary: "후기·SNS에서 언급되면 운영자에게 먼저 알려 주세요",
    registeredAgo: 30 * MINUTE,
    effectiveAfter: DAY + 30 * MINUTE,
    audience: { kind: "all", value: null },
    pending: () => true,
  },
];

/** 가이드북 항목에 문장을 더할 때 "이럴 땐 보고해 주세요" 같은 강조 칸 앞에 넣어요 */
function insertBeforeNote(body: string, addition: string) {
  const lines = body.split("\n");
  const at = lines.findIndex((line) => textToBlocks(line)[0]?.kind === "note");
  if (at < 0) return `${body}\n${addition}`;
  return [...lines.slice(0, at), addition, ...lines.slice(at)].join("\n");
}

export function generatePolicyChanges(rng: Rng, interpreters: Interpreter[], now: number) {
  const edits: DocEdit[] = [];
  const docRows: { doc: DocKind; key: string; title: string | null; body: string; issue_types: string[]; updated_at: string }[] = [];
  const changes: Record<string, unknown>[] = [];
  const acks: { change_id: string; interpreter_id: string; acked_at: string | null }[] = [];

  for (const s of SPECS) {
    const before = currentDocText(s.doc, s.key, edits)!;
    const after = s.doc === "manual" ? `${before.body} ${s.addition}` : insertBeforeNote(before.body, s.addition);
    const title = s.doc === "guide" ? before.title : null;
    const issueTypes = s.doc === "guide" ? (guideSection("ko", s.key)?.issueTypes ?? []) : [];
    const registeredAt = now - s.registeredAgo;
    edits.push({ doc: s.doc, key: s.key, title, body: after, issueTypes });
    docRows.push({ doc: s.doc, key: s.key, title, body: after, issue_types: issueTypes, updated_at: new Date(registeredAt).toISOString() });

    const id = rng.uuid();
    changes.push({
      id,
      source: s.source,
      ticket_type: s.ticketType,
      reason: s.reason,
      summary: s.summary,
      effective_at: new Date(registeredAt + s.effectiveAfter).toISOString(),
      notify: true,
      audience_kind: s.audience.kind,
      audience_value: s.audience.value,
      items: [{ doc: s.doc, key: s.key, title: before.title, before_title: before.title, before: before.body, after }],
      registered_at: new Date(registeredAt).toISOString(),
      renotified_at: null,
    });

    interpreters.forEach((it, index) => {
      const target = s.audience.kind === "all" || it.languages.some((l) => l.language === s.audience.value);
      if (!target) return;
      const ackedAt = s.pending(it, index) ? null : Math.min(registeredAt + rng.int(1, 48) * HOUR, now - MINUTE);
      acks.push({ change_id: id, interpreter_id: it.id, acked_at: ackedAt === null ? null : new Date(ackedAt).toISOString() });
    });
  }

  return { doc_edits: docRows, policy_changes: changes, policy_acks: acks };
}

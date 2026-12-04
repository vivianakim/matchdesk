/**
 * 문의·이슈 목업. 병원 문의는 파트너 채널로 들어온다고 가정 (PRD 3번).
 * - 처리 전·처리 중 6건 + 지난 3일의 처리 기록 27건(답변 기록 포함)
 * - 답변 방식: 그대로 약 60%, 수정 약 25%, 초안 없음 약 15%
 * - 병원 대기 지연은 이미 개선 후보(예외 2 + 초안 수정 1)
 * - 기타는 신호 2회: 시연 중 초안 없는 문의에 1건만 더 답하면 개선 후보가 떠요
 * - "이걸로 해결됐어요" 과거 기록 9건
 */
import { formatShortTime } from "@/lib/demo-clock-format";
import type {
  Assignment,
  GuideDeflection,
  Hospital,
  InterpretationRequest,
  Interpreter,
  ReplyMethod,
  Ticket,
  TicketReply,
  TicketType,
} from "@/lib/db/types";
import { guideSectionForTicket } from "@/lib/guidebook/links";
import type { IssueTypeCode } from "@/lib/interpreter/constants";
import { REPLY_TEMPLATES, fillTemplate } from "@/lib/tickets/templates";
import { HOUR, MINUTE } from "@/lib/time";
import type { Rng } from "./random";

type Reply = {
  method: ReplyMethod;
  /** 답변 템플릿 id. 없으면 유형의 기본 템플릿 */
  template?: string;
  /** 고쳐서 보낼 때 덧붙인 말, 직접 쓴 답변 */
  text?: string;
};

type Seed = {
  source: Ticket["source"];
  type: TicketType;
  urgency?: Ticket["urgency"];
  memo: string;
  /** 어떤 요청에 붙일지 */
  on: "assigned" | "in_progress" | "completed";
  status?: Ticket["status"];
  exception?: string;
  /** 규정대로 처리한 건의 처리 코멘트 */
  comment?: string;
  reply?: Reply;
};

const AS_IS: Reply = { method: "as_is" };

const DEFAULT_TEMPLATE: Partial<Record<TicketType, string>> = {
  late: "late-noted",
  hospital_delay: "delay-record",
  patient_complaint: "complaint-service",
  procedure_change: "change-extra",
  terminology: "term-support",
};

const OPEN: Seed[] = [
  { source: "interpreter", type: "patient_complaint", urgency: "urgent", on: "in_progress", memo: "환자가 도착했는데 대기가 길다며 비용 설명에도 불만을 얘기하세요. 후기를 쓰겠다고 하세요." },
  { source: "interpreter", type: "hospital_delay", on: "in_progress", status: "in_progress", memo: "앞 환자 시술이 밀려서 대기가 40분은 더 걸린대요. 다음 일정이 걱정돼요." },
  // 초안이 그대로 맞는 문의
  { source: "hospital", type: "schedule_change", on: "assigned", memo: "안녕하세요, 코디네이터입니다. 환자분 항공편이 지연돼서 시술을 오후로 옮겨야 할 것 같아요. 통역사님 일정도 같이 조정 가능할까요?" },
  { source: "hospital", type: "interpreter_request", on: "assigned", memo: "지난번에 오셨던 통역사님이 환자분 응대를 정말 잘해 주셨어요. 이번에도 같은 분으로 배정 부탁드려도 될까요?" },
  { source: "interpreter", type: "terminology", on: "assigned", memo: "지난 상담 때 재수술 관련 용어가 어려웠어요. 이 병원 용어 자료가 있을까요?" },
  // 초안이 없는 문의
  { source: "interpreter", type: "other", on: "in_progress", memo: "병원 주차 등록이 안 된다고 하는데 주차비는 어떻게 처리하면 돼요?" },
];

const RESOLVED: Seed[] = [
  // 병원 대기 지연: 예외 2 + 초안 수정 1 = 개선 후보
  { source: "interpreter", type: "hospital_delay", on: "completed", memo: "상담이 1시간 밀렸어요.", exception: "다음 일정이 없어 연장해서 끝까지 통역했어요. 상담 직전이라 교대하면 환자가 불안해했을 상황이에요.", reply: AS_IS },
  { source: "interpreter", type: "hospital_delay", on: "completed", memo: "수술 준비가 늦어져 대기 중이에요.", exception: "동의서 설명 직전에 계약 시간이 끝나 연장했어요.", reply: AS_IS },
  { source: "interpreter", type: "hospital_delay", on: "completed", memo: "앞 환자 시술이 길어졌대요. 동의서 설명 직전인데 시간이 끝나요.", comment: "상담 직전이면 연장해도 된다고 안내했어요.", reply: { method: "edited", text: "상담이나 동의서 설명 직전이면 교대하지 말고 끝까지 통역해 주세요." } },
  { source: "interpreter", type: "hospital_delay", on: "completed", memo: "20분 정도 지연됐어요.", comment: "병원에 예상 대기 시간을 확인했고, 다음 일정과 겹치지 않아 초과 시간만 기록했어요.", reply: AS_IS },

  // 기타: 초안 없음 2 (다음 1건이면 개선 후보)
  { source: "interpreter", type: "other", on: "completed", memo: "병원 주차장이 꽉 차서 근처 유료 주차장에 세웠어요. 주차비를 받을 수 있나요?", comment: "영수증을 받아 두도록 안내했어요.", reply: { method: "no_draft", text: "영수증을 받아 두시고 사진을 보내 주세요. 확인한 뒤 안내드릴게요." } },
  { source: "interpreter", type: "other", on: "completed", memo: "병원 건물에 주차가 안 된대요. 차를 어디에 세워야 하나요?", comment: "건물 옆 공영주차장을 안내했어요.", reply: { method: "no_draft", text: "건물 옆 공영주차장을 이용해 주세요. 주차비 영수증은 받아 두시면 돼요." } },

  { source: "interpreter", type: "late", on: "completed", memo: "지하철 지연으로 10분 늦어요.", exception: "지하철 고장으로 인한 불가항력이라 경고 없이 기록만 남겼어요.", reply: AS_IS },
  { source: "interpreter", type: "late", on: "completed", memo: "직전 병원에서 늦게 끝나 20분 늦어요.", comment: "병원 코디에게 지연을 공유하고 경고 1회를 기록했어요.", reply: { method: "edited", text: "병원 코디에게는 저희가 먼저 알렸어요. 도착하면 바로 체크인해 주세요." } },
  { source: "interpreter", type: "late", on: "completed", memo: "버스가 막혀서 5분 정도 늦을 것 같아요.", comment: "지각으로만 기록했어요.", reply: AS_IS },
  { source: "interpreter", type: "late", on: "completed", memo: "길을 잘못 들어 10분 늦을 것 같아요.", comment: "지각으로만 기록했어요.", reply: AS_IS },

  { source: "interpreter", type: "procedure_change", on: "completed", memo: "상담 후 시술이 하나 추가됐어요.", comment: "다음 일정이 없어 추가 시간으로 기록했어요.", reply: AS_IS },
  { source: "interpreter", type: "procedure_change", on: "completed", memo: "비용 설명 중에 시술 범위가 바뀌었어요.", exception: "비용 설명 도중이라 교대하지 않고 같은 통역사가 끝까지 맡았어요.", reply: AS_IS },
  { source: "interpreter", type: "procedure_change", on: "completed", memo: "레이저가 필러로 바뀌었어요. 30분 더 걸린대요.", comment: "요청의 예상 소요시간을 고쳤어요.", reply: { method: "edited", text: "요청 시간을 30분 늘려 두었어요. 끝나면 체크아웃만 해 주세요." } },
  { source: "interpreter", type: "procedure_change", on: "completed", memo: "시술이 하나 빠져서 일찍 끝날 것 같아요.", comment: "실제 시간은 체크아웃으로 기록했어요.", reply: AS_IS },

  { source: "interpreter", type: "patient_complaint", on: "completed", memo: "환자가 회복실 안내가 부족했다고 하셨어요.", comment: "병원에 전달했어요.", reply: AS_IS },
  { source: "interpreter", type: "patient_complaint", on: "completed", memo: "환자가 대기 시간이 길다고 불만을 말씀하셨어요.", comment: "병원에 전달했어요.", reply: AS_IS },
  { source: "interpreter", type: "patient_complaint", on: "completed", memo: "환자가 시술 결과가 기대와 다르다고 하세요.", comment: "의료진 상담으로 연결했어요.", reply: { method: "edited", text: "결과에 대한 판단은 의료진에게 그대로 전달해 주세요." } },
  { source: "interpreter", type: "patient_complaint", on: "completed", memo: "환자가 후기에 통역사 이름을 쓰겠다고 하세요. 어떻게 해야 해요?", comment: "개인정보 보호 차원에서 병원과 함께 안내했어요.", reply: { method: "no_draft", text: "이름을 쓰지 않도록 부탁드리고, 그래도 쓰시면 알려 주세요." } },

  { source: "interpreter", type: "terminology", on: "completed", memo: "상담에서 코 재수술 용어가 나왔는데 처음 들었어요.", comment: "의료진 설명을 받아 전달한 것을 확인했어요.", reply: AS_IS },
  { source: "interpreter", type: "terminology", on: "completed", memo: "치과 보철 용어가 어려웠어요.", comment: "현장 가이드에 용어를 추가했어요.", reply: { method: "edited", text: "해당 용어는 병원 현장 가이드에 추가해 두었어요." } },
  { source: "interpreter", type: "terminology", on: "completed", memo: "이 병원에서 쓰는 약어 목록을 받을 수 있을까요?", comment: "병원에 약어 목록을 요청했어요.", reply: { method: "no_draft", text: "병원에 약어 목록을 요청해 두었어요. 받는 대로 보내 드릴게요." } },

  { source: "hospital", type: "schedule_change", on: "completed", memo: "환자분 요청으로 예약을 1시간 앞당기려고 하는데요, 통역사님도 그 시간에 오실 수 있을까요?", comment: "통역사 일정을 맞춰 확정했어요.", reply: { method: "as_is", template: "schedule-accepted" } },
  { source: "hospital", type: "schedule_change", on: "completed", memo: "내일 시술 시간을 오후로 변경 부탁드려요.", comment: "통역사 일정을 맞춰 확정했어요.", reply: { method: "as_is", template: "schedule-accepted" } },
  { source: "hospital", type: "schedule_change", on: "completed", memo: "오늘 오후 예약을 급하게 옮길 수 있을까요?", comment: "기한이 지났지만 가능한 통역사를 찾았어요.", reply: { method: "edited", template: "schedule-late", text: "다행히 가능한 통역사님이 있어 다시 안내드릴게요." } },

  { source: "hospital", type: "interpreter_request", on: "completed", memo: "지난번 통역사님으로 지정 부탁드려요.", comment: "조건이 맞아 지정했어요.", reply: { method: "as_is", template: "request-accepted" } },
  { source: "hospital", type: "interpreter_request", on: "completed", memo: "이번 환자분은 러시아어 통역사님으로 교체 부탁드려요.", comment: "다른 통역사로 바꿨어요.", reply: { method: "as_is", template: "replace-accepted" } },
  { source: "hospital", type: "interpreter_request", on: "completed", memo: "같은 분으로 다시 와 주실 수 있을까요?", comment: "일정이 맞지 않아 다른 통역사로 안내했어요.", reply: { method: "edited", template: "request-unavailable", text: "다음 일정부터는 요청하신 통역사님으로 먼저 확인해 드릴게요." } },
];

const DEFLECTIONS: IssueTypeCode[] = [
  "hospital_delay",
  "hospital_delay",
  "hospital_delay",
  "late",
  "late",
  "procedure_change",
  "procedure_change",
  "terminology",
  "patient_complaint",
];

export function generateTickets(
  rng: Rng,
  requests: InterpretationRequest[],
  assignments: Assignment[],
  hospitals: Hospital[],
  interpreters: Interpreter[],
  now: number
): { tickets: Ticket[]; replies: TicketReply[]; deflections: GuideDeflection[] } {
  const activeByRequest = new Map(
    assignments.filter((a) => a.status === "accepted" || a.status === "proposed").map((a) => [a.request_id, a])
  );
  const hospitalName = new Map(hospitals.map((h) => [h.id, h.name]));
  const interpreterName = new Map(interpreters.map((i) => [i.id, i.name]));
  const withInterpreter = (status: InterpretationRequest["status"]) =>
    requests.filter((r) => r.status === status && activeByRequest.has(r.id));

  // 같은 요청에 몰리지 않게 순서대로 돌려 씀
  const pools = {
    assigned: withInterpreter("assigned").slice(0, 12),
    in_progress: withInterpreter("in_progress"),
    completed: withInterpreter("completed"),
  };
  const cursor = { assigned: 0, in_progress: 0, completed: 0 };
  const next = (on: Seed["on"]) => {
    const pool = pools[on];
    return pool[cursor[on]++ % pool.length];
  };

  const replies: TicketReply[] = [];

  const replyFor = (s: Seed, ticket: Ticket, r: InterpretationRequest): TicketReply | null => {
    if (!s.reply) return null;
    const { method, template: templateId, text } = s.reply;
    const reportedAt = Date.parse(ticket.reported_at);
    const resolvedAt = ticket.resolved_at ? Date.parse(ticket.resolved_at) : now;
    const at = Math.min(reportedAt + rng.int(3, 20) * MINUTE, resolvedAt - MINUTE);
    const assigned = interpreterName.get(ticket.interpreter_id ?? activeByRequest.get(r.id)!.interpreter_id) ?? null;
    const template = method === "no_draft" ? null : REPLY_TEMPLATES.find((t) => t.id === (templateId ?? DEFAULT_TEMPLATE[s.type]))!;
    const draftText = template
      ? fillTemplate(template.body, {
          hospital: hospitalName.get(r.hospital_id) ?? null,
          when: formatShortTime(Date.parse(r.starts_at)),
          interpreter: assigned,
        })
      : "";
    return {
      id: rng.uuid(),
      ticket_id: ticket.id,
      draft_id: template?.id ?? null,
      method,
      sent_text: method === "as_is" ? draftText : method === "edited" ? `${draftText}\n${text}` : text!,
      demo_at: new Date(at).toISOString(),
    };
  };

  const make = (s: Seed): Ticket => {
    const r = next(s.on);
    const start = Date.parse(r.starts_at);
    const resolved = s.on === "completed";
    // 처리 기록은 통역 중에 접수, 진행 중 통역은 도착한 직후, 그 외는 데모 시작 전에 접수
    const reportedAt = resolved
      ? start + rng.int(5, 40) * MINUTE
      : s.on === "in_progress"
        ? now - rng.int(1, 8) * MINUTE
        : now - rng.int(5, 90) * MINUTE;
    const ticket: Ticket = {
      id: rng.uuid(),
      source: s.source,
      type: s.type,
      urgency: s.urgency ?? "normal",
      memo: s.memo,
      request_id: r.id,
      hospital_id: r.hospital_id,
      interpreter_id: s.source === "interpreter" ? activeByRequest.get(r.id)!.interpreter_id : null,
      status: resolved ? "resolved" : (s.status ?? "open"),
      handling: resolved ? (s.exception ? "exception" : "as_rule") : null,
      resolution_note: s.exception ?? s.comment ?? null,
      reported_at: new Date(reportedAt).toISOString(),
      resolved_at: resolved ? new Date(Math.min(reportedAt + rng.int(1, 5) * HOUR, now - MINUTE)).toISOString() : null,
    };
    const reply = replyFor(s, ticket, r);
    if (reply) replies.push(reply);
    return ticket;
  };

  const tickets = [...OPEN, ...RESOLVED].map(make);

  // 해결된 보고는 그때 통역 중이던 통역사의 기록으로 남겨요
  const deflections: GuideDeflection[] = DEFLECTIONS.map((type) => ({
    id: rng.uuid(),
    interpreter_id: activeByRequest.get(next("completed").id)!.interpreter_id,
    issue_type: type,
    guide_section: guideSectionForTicket(type)!,
    demo_at: new Date(now - rng.int(2, 72) * HOUR).toISOString(),
  }));

  return { tickets, replies, deflections };
}

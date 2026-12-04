/**
 * 답변 템플릿 (운영자 매뉴얼). 이슈 유형마다 운영자가 보내는 답변이에요.
 * 병원은 보는 화면이 없어 파트너 채널로 보낸다고 가정하고, 통역사는 앱으로 받아요.
 * {hospital} {when} {interpreter} 는 문의 데이터로 채워요.
 */
import type { TicketType } from "@/lib/db/types";
import type { DocEdit } from "@/lib/docs/edits";

export const HOSPITAL_CHANNEL_LABEL = "병원 · 파트너 채널(가정)";
export const INTERPRETER_CHANNEL_LABEL = "통역사 앱";

export type ReplyTemplate = {
  id: string;
  type: TicketType;
  title: string;
  body: string;
  /** 문의 본문에 이 말이 있으면 먼저 보여줘요 */
  keywords: string[];
  /** 접수 기한(시작 24시간 전)을 기준으로 고르는 템플릿 */
  deadline?: "before" | "after";
};

export const REPLY_TEMPLATES: ReplyTemplate[] = [
  // 통역사 문의
  {
    id: "late-noted",
    type: "late",
    title: "지각 접수 (30분 미만)",
    body: "{interpreter} 통역사님, 보고 확인했어요. 병원 코디에게는 저희가 공유할게요. 도착하면 바로 체크인해 주세요.",
    keywords: ["5분", "10분", "20분"],
  },
  {
    id: "late-replace",
    type: "late",
    title: "대체 통역사 투입 (30분 이상)",
    body: "{interpreter} 통역사님, 30분 이상 늦으실 것 같아 대체 통역사를 보내고 이번 배정은 취소할게요. 병원에는 저희가 안내드려요.",
    keywords: ["30분", "40분", "1시간"],
  },
  {
    id: "delay-record",
    type: "hospital_delay",
    title: "대기 확인, 추가 시간 기록",
    body: "{interpreter} 통역사님, 병원에 예상 대기 시간을 확인할게요. 예상 소요시간을 넘긴 시간은 추가 시간으로 기록돼요. 마치면 체크아웃해 주세요.",
    keywords: ["지연", "대기", "밀렸"],
  },
  {
    id: "delay-conflict",
    type: "hospital_delay",
    title: "다음 일정과 겹칠 때",
    body: "{interpreter} 통역사님, 다음 일정과 겹칠 수 있어 후속 배정을 저희가 조정할게요. 지금 통역을 이어가 주세요.",
    keywords: ["다음 일정", "겹치", "겹칠"],
  },
  {
    id: "complaint-service",
    type: "patient_complaint",
    title: "병원 서비스 불만 전달",
    body: "{interpreter} 통역사님, 보고 확인했어요. 불만 내용은 저희가 병원에 전달할게요. 환자분 말씀은 중립을 지켜 그대로 통역해 주세요. 의료적 문제가 의심되면 바로 의료진에게 연결해 주세요.",
    keywords: ["대기", "안내", "비용", "서비스", "후기"],
  },
  {
    id: "complaint-quality",
    type: "patient_complaint",
    title: "통역 관련 불만 확인",
    body: "{interpreter} 통역사님, 보고 확인했어요. 경위를 확인하고 싶어요. 통역을 마친 뒤 어떤 상황이었는지 짧게 적어 주세요.",
    keywords: ["통역이", "통역사가", "전달이"],
  },
  {
    id: "change-extra",
    type: "procedure_change",
    title: "추가 시간 기록",
    body: "{interpreter} 통역사님, 변경 내용 확인했어요. 사전 요청에 없던 통역은 추가 시간으로 기록돼요. 환자분이 변경 내용을 이해했는지 확인해 주세요.",
    keywords: ["추가", "바뀌", "바뀌었"],
  },
  {
    id: "change-relief",
    type: "procedure_change",
    title: "교대 통역사 투입",
    body: "{interpreter} 통역사님, 다음 일정과 겹쳐 교대 통역사를 보낼게요. 도착할 때까지 통역을 이어가 주세요.",
    keywords: ["다음 일정", "겹치", "겹칠"],
  },
  {
    id: "term-support",
    type: "terminology",
    title: "용어 확인 지원",
    body: "{interpreter} 통역사님, 용어 확인을 도와드릴게요. 어려웠던 용어를 적어 보내 주세요. 그동안은 의료진에게 쉬운 표현으로 확인한 뒤 전달해 주세요.",
    keywords: ["용어", "처음 들", "모르"],
  },
  {
    id: "term-guide",
    type: "terminology",
    title: "현장 가이드에 용어 추가",
    body: "{interpreter} 통역사님, {hospital}에서 자주 나오는 용어를 현장 가이드에 추가해 둘게요. 다음 통역 전에 확인해 주세요.",
    keywords: ["자료", "가이드", "목록"],
  },
  // 병원 문의
  {
    id: "schedule-accepted",
    type: "schedule_change",
    title: "변경 접수 (기한 내)",
    body: "{hospital} 담당자님, 안녕하세요. {when} 통역 일정 변경 요청을 접수했어요. 통역사 일정을 맞춘 뒤 확정되는 대로 안내드릴게요.",
    keywords: ["옮기", "변경", "앞당기", "미루"],
    deadline: "before",
  },
  {
    id: "schedule-late",
    type: "schedule_change",
    title: "변경 안내 (기한 지남)",
    body: "{hospital} 담당자님, 안녕하세요. {when} 통역은 시작까지 24시간이 남지 않아 원칙상 변경이 어려워요. 가능한지 확인해 보고 다시 안내드릴게요.",
    keywords: ["오늘", "방금", "지금", "급하", "당일"],
    deadline: "after",
  },
  {
    id: "request-accepted",
    type: "interpreter_request",
    title: "지정 요청 수락",
    body: "{hospital} 담당자님, 안녕하세요. {when} 통역은 요청하신 {interpreter} 통역사님으로 배정했어요. 감사합니다.",
    keywords: ["같은 분", "지난번", "지정", "이번에도"],
  },
  {
    id: "request-unavailable",
    type: "interpreter_request",
    title: "지정 요청 불가",
    body: "{hospital} 담당자님, 안녕하세요. 요청하신 통역사님은 {when} 일정이 맞지 않아요. 비슷한 경험이 있는 통역사님으로 배정해 드릴게요.",
    keywords: ["가능한지", "되나요", "가능할까요"],
  },
  {
    id: "replace-accepted",
    type: "interpreter_request",
    title: "교체 요청 접수",
    body: "{hospital} 담당자님, 안녕하세요. 말씀하신 사유를 확인했어요. 다음 일정부터 다른 통역사님으로 배정해 드릴게요.",
    keywords: ["교체", "바꿔", "다른 분", "다른 통역사"],
  },
];

export function fillTemplate(body: string, vars: { hospital: string | null; when: string | null; interpreter: string | null }) {
  return body
    .replaceAll("{hospital}", vars.hospital ?? "병원")
    .replaceAll("{when}", vars.when ?? "요청하신 일정의")
    .replaceAll("{interpreter}", vars.interpreter ?? "담당");
}

/** 수정이 반영된 템플릿. 운영자가 새로 만든 템플릿은 먼저 보여줘요 */
export function effectiveTemplates(edits: DocEdit[]): (ReplyTemplate & { edited: boolean })[] {
  const templateEdits = edits.filter((e) => e.doc === "template");
  const known = new Set(REPLY_TEMPLATES.map((t) => t.id));
  const created = templateEdits
    .filter((e) => !known.has(e.key) && e.issueTypes[0])
    .map((e) => ({ id: e.key, type: e.issueTypes[0], title: e.title ?? "", body: e.body, keywords: [], edited: true }));
  return [
    ...created,
    ...REPLY_TEMPLATES.map((t) => {
      const edit = templateEdits.find((e) => e.key === t.id);
      return { ...t, title: edit?.title || t.title, body: edit?.body ?? t.body, edited: !!edit };
    }),
  ];
}

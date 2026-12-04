/**
 * 현장 이슈 플레이북 (PRD 8번). 규정 내용은 실제 정책을 모르기 때문에 가정이에요.
 * "예외를 고려할 만한 상황"은 판단을 돕는 예시일 뿐, 정답이나 의무가 아니에요.
 */
import type { TicketType } from "@/lib/db/types";

export type Playbook = {
  title: string;
  checklist: string[];
  rule: string;
  /** null 이면 예외 없이 지키는 규정 */
  exceptionExamples: string[] | null;
  prevention: string;
};

const HOSPITAL_INQUIRY: Playbook = {
  title: "병원 문의 (채널톡)",
  checklist: ["관련 요청 카드 연결", "변경이면 접수 기한(시작 24시간 전) 확인", "변경이면 확정 통역사에게 가능 여부 확인, 안 되면 다시 모집", "취소면 병원 취소로 처리하고 보전 비율 확인", "지정 요청이면 통역사 조건 확인", "교체 요청이면 사유 기록"],
  rule: "일정 변경은 시술 시작 24시간 전까지 접수한 건을 처리한다. 병원 취소는 시점과 관계없이 받되, 확정된 통역사가 있으면 시작이 가까울수록 많이 병원이 보전한다 (비율은 설정값, 기본 당일 100%·전날 50%). 환자 노쇼도 병원이 보전한다 (기본 100%). 통역사 지정 요청은 언어·근무 시간·일정 조건을 충족할 때 모집 없이 확정한다.",
  exceptionExamples: ["기한이 지났지만 환자 측 사정(항공편 지연 등)으로 일정이 바뀌었을 때"],
  prevention: "병원 문의 유형별로 집계하고, 반복 문의는 문의 분류·FAQ 에이전트로 자동응답한다. 교체 요청이 반복되는 통역사는 교육·코칭 대상으로 올린다.",
};

export const PLAYBOOKS: Record<TicketType, Playbook> = {
  late: {
    title: "지각·도착 지연",
    checklist: ["통역사에게 예상 도착 시간 확인", "병원 코디에게 지연 공유", "환자 대기 여부 확인", "30분 이상 지각 예상 시 예비 1순위에게 연락"],
    rule: "시작 시각보다 늦게 체크인하면 지각으로 기록하고 신뢰도에서 3점을 뺀다. 30분 이상 지각이 예상되면 예비 1순위 통역사를 투입하고 원 배정을 취소한다. 신뢰도가 70점 아래로 내려가면 운영자 면담을 진행한다.",
    exceptionExamples: ["환자가 이미 도착해 기다리고 있을 때", "교통사고 등 불가항력일 때"],
    prevention: "직전 배정과의 이동 버퍼를 다시 점검하고, 반복 지각 통역사는 원거리 배정에서 제외한다.",
  },
  hospital_delay: {
    title: "병원 대기 지연",
    checklist: ["병원에 예상 대기 시간 확인", "통역사의 다음 일정 확인", "다음 일정과 겹치면 후속 배정 조정"],
    rule: "배정된 예상 소요시간까지 통역하는 것을 원칙으로 하고, 초과한 시간은 추가 시간으로 기록한다.",
    exceptionExamples: ["상담·동의 직전에 시간이 끝날 때", "같은 병원에서 대기 지연이 반복될 때"],
    prevention: "병원별 평균 지연 시간을 기록해 해당 병원 요청의 기본 소요시간에 반영한다.",
  },
  patient_complaint: {
    title: "환자 불만",
    checklist: ["의료적 문제 여부 확인, 해당 시 즉시 병원 의료진에게 연결", "불만 대상 구분 (통역 품질 / 병원 서비스 / 가격·시술 결과)", "통역사에게 상황 기록 요청"],
    rule: "의료적 문제가 의심되면 즉시 병원 의료진에게 연결한다. 통역 품질 문제는 경위를 확인한 뒤 통역사에게 피드백한다. 병원 서비스 문제는 병원에 전달하며, 통역사는 중립을 유지한다.",
    exceptionExamples: ["환자가 크게 불안해할 때", "후기·재방문에 영향이 클 것 같을 때"],
    prevention: "불만 유형별로 집계하고, 통역 품질 관련 사항은 교육 커리큘럼에 반영한다.",
  },
  procedure_change: {
    title: "시술 변경·추가",
    checklist: ["변경 내용과 추가 소요시간 확인", "통역사의 다음 일정 확인", "환자가 변경 내용을 이해했는지 재확인", "요청의 예상 소요시간 수정"],
    rule: "사전 요청 범위를 벗어난 통역은 추가 시간으로 기록한다. 다음 일정과 겹치면 교대 통역사를 투입한다.",
    exceptionExamples: ["동의서·비용·부작용 설명 도중에 교대 시점이 올 때"],
    prevention: "시술 유형별 변경 빈도를 기록하고, 변경이 잦은 시술은 기본 소요시간을 상향한다.",
  },
  terminology: {
    title: "의료 용어·설명 어려움",
    checklist: ["의료진에게 쉬운 표현으로 다시 설명 요청", "필요하면 운영자가 용어 확인 지원", "환자 이해 여부 확인"],
    rule: "모르는 용어는 추측하여 통역하지 않고, 의료진에게 확인한 후 전달한다. 해당 사례는 이슈로 기록한다. 이 규정에는 예외를 두지 않는다.",
    exceptionExamples: null,
    prevention: "같은 병원·시술에서 반복되면 현장 가이드에 용어를 추가하고, 해당 세부 분야 경험 통역사를 우선 배정하며, 신규 통역사 교육에 반영한다.",
  },
  other: {
    title: "기타",
    checklist: ["환자 안전과 관련되는지 확인", "통역사에게 상황 확인", "관련 요청 카드 확인"],
    rule: "별도 규정이 없는 이슈는 상황을 기록한다. 같은 이슈가 반복되면 새 유형이나 규정 신설을 검토한다.",
    exceptionExamples: [],
    prevention: "기타로 들어온 이슈를 모아 새 이슈 유형이 필요한지 점검한다.",
  },
  schedule_change: HOSPITAL_INQUIRY,
  interpreter_request: HOSPITAL_INQUIRY,
};

/** 운영자 매뉴얼의 구역 순서. 병원 문의 두 유형은 규정을 함께 써서 한 구역이에요 */
export const MANUAL_SECTIONS = [
  { id: "late", types: ["late"] },
  { id: "hospital_delay", types: ["hospital_delay"] },
  { id: "patient_complaint", types: ["patient_complaint"] },
  { id: "procedure_change", types: ["procedure_change"] },
  { id: "terminology", types: ["terminology"] },
  { id: "hospital", types: ["schedule_change", "interpreter_request"] },
  { id: "other", types: ["other"] },
] as const satisfies readonly { id: string; types: readonly TicketType[] }[];

export type ManualSectionId = (typeof MANUAL_SECTIONS)[number]["id"];

/** 이슈 유형 → 그 규정이 있는 매뉴얼 구역 */
export function manualSectionFor(type: TicketType): ManualSectionId {
  return MANUAL_SECTIONS.find((s) => (s.types as readonly TicketType[]).includes(type))!.id;
}

/** 유형 이름 (운영자 화면) */
export const TICKET_TYPE_LABELS: Record<TicketType, string> = {
  late: "지각·도착 지연",
  hospital_delay: "병원 대기 지연",
  patient_complaint: "환자 불만",
  procedure_change: "시술 변경·추가",
  terminology: "의료 용어·설명 어려움",
  other: "기타",
  schedule_change: "일정 변경·취소",
  interpreter_request: "통역사 지정·교체",
};

/**
 * 운영 방향 (PRD 8-1). 예외를 판단할 때 참고하는 맥락이며 체크리스트가 아니에요.
 */
export const BUSINESS_DIRECTION: { label: string; text: string }[] = [
  { label: "목표", text: "언어 때문에 진료가 멈추거나 늦어지지 않게" },
  { label: "병원에게", text: "필요할 때 그 언어에 맞는 통역사를 제때 보내고, 취소·노쇼 규칙을 미리 알려 줌" },
  { label: "통역사에게", text: "일을 고르게 나누고, 확정된 시간을 지켜 줌" },
  { label: "환자에게", text: "접수부터 수납까지 말이 막히지 않게 곁에 있음" },
];

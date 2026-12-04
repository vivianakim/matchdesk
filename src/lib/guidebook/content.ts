/**
 * 통역사 가이드북 원본. 앱 화면과 PDF(scripts/build-guidebook.mts)를 모두 여기서 만들어요.
 * 내용을 고치면 `npm run guidebook` 으로 PDF와 쪽 번호를 다시 만들어 주세요.
 * 규정은 src/lib/tickets/playbook.ts 와 같아야 하고, 실제 정책을 모르기 때문에 가정이에요.
 */
import type { TicketType } from "@/lib/db/types";

export type GuideBlock =
  | { kind: "p"; text: string }
  | { kind: "steps"; items: string[] }
  | { kind: "list"; items: string[] }
  | { kind: "table"; head: string[]; rows: string[][] }
  /** 규정·보고 기준처럼 눈에 띄어야 하는 글 */
  | { kind: "note"; label: string; text: string };

export type GuideSection = {
  id: string;
  title: string;
  /** 제목 아래 한 줄 설명. 질문과 답으로 된 항목에는 없어요 */
  summary?: string;
  /** 연결된 이슈 유형(여러 개 가능). 이슈 보고 창과 답변 초안에서 이 연결로 항목을 찾아요 */
  issueTypes?: TicketType[];
  blocks: GuideBlock[];
};
export type GuidePart = { title: string; description: string; sections: GuideSection[] };
export type Guidebook = {
  title: string;
  subtitle: string;
  assumption: string;
  tocTitle: string;
  footer: string;
  parts: GuidePart[];
};

const ko: Guidebook = {
  title: "통역사 가이드북",
  subtitle: "처음 가는 병원에서도 같은 품질로 통역하기 위한 안내서",
  assumption: "규정과 교육 과정은 데모를 위한 가정이에요. 환자의 안전이 걸린 상황에서는 이 가이드북보다 병원 의료진의 판단이 먼저예요.",
  tocTitle: "차례",
  footer: "통역사 가이드북",
  parts: [
    {
      title: "시작하기",
      description: "신규 통역사 교육에서 함께 익히는 내용이에요.",
      sections: [
        {
          id: "role",
          title: "통역사의 역할과 원칙",
          summary: "정확하게 전달하고, 중립을 지키고, 판단은 의료진에게 맡겨요.",
          blocks: [
            {
              kind: "list",
              items: [
                "들은 내용을 더하거나 빼지 않고 그대로 전달해요.",
                "시술을 권하거나 말리지 않아요. 환자가 \"어떻게 생각하세요?\"라고 물으면 의료진에게 그대로 물어봐 주세요.",
                "의학적 판단이나 설명을 대신하지 않아요. 예상 결과와 회복 기간도 의료진의 말로만 전달해요.",
                "환자의 이름, 사진, 진료 내용은 업무 밖에서 말하거나 보관하지 않아요.",
                "병원과 환자 사이에서 어느 한쪽 편을 들지 않아요.",
              ],
            },
            { kind: "note", label: "가장 먼저", text: "환자의 안전이 걸리면 통역 절차보다 의료진 연결이 먼저예요." },
          ],
        },
        {
          id: "workflow",
          title: "배정부터 체크아웃까지",
          summary: "앱에서 하는 일을 순서대로 정리했어요.",
          blocks: [
            {
              kind: "steps",
              items: [
                "배정 요청 탭에서 모집 중인 통역의 병원, 시술, 시간을 보고 지원해요. 모집은 짧게 열려요 (시작까지 24시간 이상 10분, 3~24시간 5분, 1~3시간 2분, 1시간 미만은 먼저 지원한 분이 바로 확정).",
                "모집이 끝나면 점수가 가장 높은 지원자가 확정되고 2·3위는 예비가 돼요. 점수에는 업무량 균형과 신뢰도가 들어가요.",
                "내 일정 탭에서 확정된 통역을 확인하고, 처음 가는 병원이면 전날 체크리스트를 봐요.",
                "시작 전날 18시에 일정 확인 요청이 오면 확인 버튼을 눌러 주세요.",
                "병원에 도착하면 현장 탭에서 체크인해요. 체크인은 시작 1시간 전부터 할 수 있어요.",
                "통역 중 문제가 생기거나 궁금한 점이 있으면 문의 내역 탭에서 보고해요.",
                "통역을 마치면 체크아웃해요. 실제 통역 시간은 체크아웃 시각으로 남아요.",
              ],
            },
            { kind: "note", label: "이럴 땐 보고해 주세요", text: "병원에 도착했는데 체크인이 안 될 때. 확정된 통역에 갈 수 없게 됐다면 보고 대신 내 일정 탭에서 확정 취소해 주세요." },
          ],
        },
        {
          id: "training",
          title: "신규 통역사 교육 과정",
          summary: "첫 배정 전에 오프라인 교육을 받고, 첫 통역 뒤에 피드백을 받아요.",
          blocks: [
            {
              kind: "table",
              head: ["순서", "내용", "확인 방법"],
              rows: [
                ["1. 역할과 원칙", "중립, 의료 판단 금지, 개인정보", "사례 토론"],
                ["2. 앱 실습", "지원·확정 취소, 체크인, 이슈 보고", "직접 해 보기"],
                ["3. 진료 동선", "접수부터 수납까지 단계별 통역", "역할극"],
                ["4. 분야별 용어", "담당 언어로 자주 쓰는 표현 정리", "용어 확인"],
                ["5. 상황 대응", "지각, 시술 변경, 환자 불만", "역할극"],
              ],
            },
            { kind: "p", text: "교육을 마친 뒤 첫 3회 통역은 운영자가 이슈 기록과 병원 의견을 함께 보고 피드백해요." },
          ],
        },
      ],
    },
    {
      title: "처음 가는 병원",
      description: "처음 가는 병원에서도 헤매지 않도록 준비하는 방법이에요.",
      sections: [
        {
          id: "new-hospital",
          title: "처음 가는 병원 체크리스트",
          summary: "전날, 도착, 통역 중, 마친 뒤로 나눠 확인해요.",
          blocks: [
            {
              kind: "table",
              head: ["언제", "확인할 것"],
              rows: [
                ["전날", "병원별 현장 가이드 읽기, 이동 시간 확인, 시술 분야 용어 훑어보기"],
                ["도착", "시작 전 도착, 체크인, 담당 코디에게 인사, 환자 도착 여부 확인"],
                ["통역 중", "동선과 다음 단계를 코디에게 확인, 예상 시간과 다음 일정 확인"],
                ["마친 뒤", "체크아웃, 가이드와 달랐던 점을 이슈(기타)로 공유"],
              ],
            },
          ],
        },
        {
          id: "hospital-guide",
          title: "병원별 현장 가이드 보는 법",
          summary: "병원마다 다른 정보를 현장 가이드에서 확인해요.",
          blocks: [
            {
              kind: "table",
              head: ["항목", "왜 필요한가요"],
              rows: [
                ["위치와 입구", "건물이 복잡해도 늦지 않고 찾아가요."],
                ["담당 코디", "도착하면 누구를 찾을지 미리 알아요."],
                ["진료 동선", "상담, 수납, 시술, 회복이 어디서 이뤄지는지 알아요."],
                ["자주 하는 시술", "그 병원에서 자주 나오는 용어를 준비해요."],
                ["병원 요청 사항", "병원마다 다른 통역 방식과 주의점을 지켜요."],
              ],
            },
            { kind: "p", text: "현장 가이드가 실제와 다르면 이슈(기타)로 알려 주세요. 다음 통역사를 위해 운영자가 가이드를 고쳐요." },
          ],
        },
        {
          id: "visit-flow",
          title: "진료 단계별 통역 포인트",
          summary: "단계마다 놓치기 쉬운 점을 정리했어요.",
          blocks: [
            {
              kind: "table",
              head: ["단계", "포인트"],
              rows: [
                ["접수", "이름, 예약 내용, 동행인 여부를 확인하고 작성할 서류를 안내해요."],
                ["상담", "환자의 말을 줄이지 않고 전달해요. 원하는 결과와 걱정을 빠뜨리지 않아요."],
                ["동의서", "시술 내용, 부작용, 비용을 끝까지 통역하고, 환자가 이해했는지 확인해요."],
                ["수납", "금액과 항목은 병원 설명 그대로 전달해요. 할인이나 환불을 약속하지 않아요."],
                ["시술·회복", "의료진의 지시를 짧고 분명하게 전달해요. 통증이나 이상 증상은 바로 알려요."],
                ["귀가 안내", "복약, 주의사항, 재방문 일정을 다시 확인해요."],
              ],
            },
          ],
        },
        {
          id: "specialty",
          title: "분야별 자주 나오는 말",
          summary: "분야별 핵심 용어예요. 담당 언어 표현은 교육 때 함께 정리해요.",
          blocks: [
            {
              kind: "table",
              head: ["분야", "자주 나오는 말", "특히 확인할 것"],
              rows: [
                ["성형 수술", "쌍꺼풀 매몰법·절개법, 콧대, 코끝, 보형물, 사각턱, 광대, 부기", "마취 방법, 회복 기간, 재수술 가능성"],
                ["피부·미용 시술", "레이저 토닝, 색소, 보툴리눔 톡신, 필러, 스킨부스터, 리프팅", "시술 횟수, 유지 기간, 시술 후 주의사항"],
                ["치과", "임플란트, 보철, 교정, 라미네이트, 잇몸뼈", "치료 기간, 내원 횟수, 귀국 일정"],
                ["안과", "시력교정, 각막, 안구건조, 렌즈삽입", "검사 결과, 수술 가능 여부, 시력 회복 시기"],
                ["모발", "모낭, 공여부, 수혜부, 절개·비절개", "이식 모수, 삭발 여부, 생착 기간"],
              ],
            },
          ],
        },
      ],
    },
    {
      title: "자주 묻는 상황",
      description: "먼저 확인해 보고, 해결되지 않으면 문의 내역 탭에서 보고해 주세요.",
      sections: [
        {
          id: "faq-checkin",
          title: "체크인은 언제부터 할 수 있어요?",
          blocks: [
            { kind: "p", text: "통역 시작 1시간 전부터 현장 탭에서 할 수 있어요. 병원에 도착하면 바로 체크인해 주세요." },
            { kind: "note", label: "이럴 땐 보고해 주세요", text: "병원에 도착했는데 체크인이 안 될 때" },
          ],
        },
        {
          id: "faq-late",
          issueTypes: ["late"],
          title: "몇 분 늦으면 지각이에요?",
          blocks: [
            { kind: "p", text: "시작 시각보다 늦게 체크인하면 지각으로 기록되고 신뢰도에서 3점이 빠져요. 신뢰도가 70점 아래로 내려가면 운영자와 면담해요." },
            { kind: "note", label: "이럴 땐 보고해 주세요", text: "늦을 것 같을 때. 30분 이상 늦을 것 같으면 예비 통역사를 보내야 하니 긴급으로 보고해 주세요" },
          ],
        },
        {
          id: "faq-waiting",
          issueTypes: ["hospital_delay"],
          title: "병원 대기가 길어져 예상 시간을 넘기면 어떻게 해요?",
          blocks: [
            { kind: "p", text: "배정된 예상 소요시간까지 통역하는 게 원칙이고, 넘긴 시간은 추가 시간으로 기록돼요. 실제 시간은 체크아웃 시각으로 남아요." },
            { kind: "note", label: "이럴 땐 보고해 주세요", text: "다음 일정과 겹칠 것 같거나, 상담·동의 직전에 시간이 끝날 것 같을 때" },
          ],
        },
        {
          id: "faq-procedure-change",
          issueTypes: ["procedure_change"],
          title: "현장에서 시술이 바뀌거나 추가되면 어떻게 해요?",
          blocks: [
            { kind: "p", text: "사전 요청에 없던 통역은 추가 시간으로 기록돼요. 실제 시간은 체크아웃 시각으로 남아요." },
            { kind: "note", label: "이럴 땐 보고해 주세요", text: "다음 일정과 겹칠 것 같거나, 동의서·비용·부작용 설명 중에 시간이 끝날 것 같을 때" },
          ],
        },
        {
          id: "faq-terminology",
          issueTypes: ["terminology"],
          title: "모르는 의료 용어가 나오면 어떻게 해요?",
          blocks: [
            { kind: "p", text: "추측해서 통역하지 말고, 의료진에게 쉬운 표현으로 다시 설명해 달라고 요청한 뒤 전달해 주세요. 이 규정에는 예외가 없어요." },
            { kind: "note", label: "이럴 땐 보고해 주세요", text: "모르는 용어가 나왔을 때는 모두 이슈로 남겨 주세요. 의료진 설명으로도 어려우면 운영자가 확인을 도와요" },
          ],
        },
        {
          id: "faq-complaint",
          issueTypes: ["patient_complaint"],
          title: "환자가 불만을 말하면 어떻게 해요?",
          blocks: [
            { kind: "p", text: "의료적 문제가 의심되면 보고보다 먼저 병원 의료진에게 연결해 주세요. 병원 서비스에 대한 불만이라면 중립을 유지해 주세요." },
            { kind: "note", label: "이럴 땐 보고해 주세요", text: "환자가 불만을 말했을 때는 모두. 운영자가 경위를 확인하고 병원에 전달해요" },
          ],
        },
        {
          id: "faq-decline",
          title: "지원하지 않거나 확정을 취소해도 돼요?",
          blocks: [
            { kind: "p", text: "지원은 자유예요. 지원하지 않아도 불이익이 없어요. 확정된 뒤 갈 수 없게 되면 내 일정 탭에서 사유를 골라 확정 취소해 주세요. 예비 1순위가 바로 이어받아요." },
            { kind: "note", label: "규정", text: "확정 후 취소는 신뢰도에서 빠져요: 시작 24시간 이내 −10점, 그 전 −4점. 연락 없이 오지 않으면(펑크) −20점이에요. 제시간에 마친 통역 10건마다 2점씩 회복해요." },
          ],
        },
      ],
    },
    {
      title: "현장에서 생긴 일",
      description: "상황별로 먼저 할 일과 규정, 보고 기준을 정리했어요.",
      sections: [
        {
          id: "late",
          issueTypes: ["late"],
          title: "늦을 것 같을 때",
          summary: "늦을 것 같으면 도착 전에 먼저 보고해요.",
          blocks: [
            { kind: "steps", items: ["예상 도착 시간을 확인해요.", "문의 내역 탭에서 지각·도착 지연으로 보고해요.", "도착하면 바로 체크인해요."] },
            {
              kind: "note",
              label: "규정",
              text: "시작 시각보다 늦게 체크인하면 지각으로 기록하고 신뢰도에서 3점을 빼요. 신뢰도가 70점 아래로 내려가면 운영자와 면담해요. 30분 이상 늦을 것 같으면 예비 통역사를 보내고 원 배정을 취소해요.",
            },
            { kind: "note", label: "이럴 땐 보고해 주세요", text: "늦을 것 같을 때 모두. 30분 이상 늦을 것 같으면 긴급으로 보고해 주세요." },
          ],
        },
        {
          id: "waiting",
          issueTypes: ["hospital_delay"],
          title: "병원 대기가 길어질 때",
          summary: "예상 소요시간까지 통역하는 게 원칙이에요.",
          blocks: [
            { kind: "steps", items: ["코디에게 예상 대기 시간을 물어봐요.", "내 다음 일정과 겹치는지 확인해요.", "겹칠 것 같으면 바로 보고해요."] },
            { kind: "note", label: "규정", text: "배정된 예상 소요시간까지 통역하는 것이 원칙이고, 넘긴 시간은 추가 시간으로 기록해요." },
            { kind: "note", label: "이럴 땐 보고해 주세요", text: "다음 일정과 겹칠 것 같을 때, 상담이나 동의 직전에 시간이 끝날 것 같을 때." },
          ],
        },
        {
          id: "procedure-change",
          issueTypes: ["procedure_change"],
          title: "시술이 바뀌거나 추가될 때",
          summary: "환자가 변경 내용을 이해했는지 먼저 확인해요.",
          blocks: [
            { kind: "steps", items: ["변경 내용과 늘어나는 시간을 코디에게 확인해요.", "환자가 이해했는지 다시 확인해요.", "내 다음 일정과 겹치는지 확인해요."] },
            { kind: "note", label: "규정", text: "사전 요청에 없던 통역은 추가 시간으로 기록해요. 다음 일정과 겹치면 교대 통역사를 보내요." },
            { kind: "note", label: "이럴 땐 보고해 주세요", text: "다음 일정과 겹칠 것 같을 때, 동의서·비용·부작용 설명 중에 시간이 끝날 것 같을 때." },
          ],
        },
        {
          id: "terminology",
          issueTypes: ["terminology"],
          title: "모르는 의료 용어가 나올 때",
          summary: "추측하지 말고, 의료진에게 확인한 뒤 전달해요.",
          blocks: [
            {
              kind: "steps",
              items: [
                "\"정확히 전달하기 위해 다시 여쭤볼게요\"라고 말하고 잠시 멈춰요.",
                "의료진에게 쉬운 표현으로 다시 설명을 요청해요.",
                "이해한 내용을 전달하고, 환자가 이해했는지 확인해요.",
                "통역을 마친 뒤 이슈로 남겨요.",
              ],
            },
            { kind: "note", label: "규정", text: "모르는 용어는 추측해서 통역하지 않아요. 이 규정에는 예외가 없어요." },
            { kind: "note", label: "이럴 땐 보고해 주세요", text: "모르는 용어가 나왔을 때 모두. 의료진 설명으로도 어려우면 운영자가 확인을 도와요." },
          ],
        },
        {
          id: "complaint",
          issueTypes: ["patient_complaint"],
          title: "환자가 불만을 말할 때",
          summary: "의료적 문제인지 먼저 확인하고, 중립을 지켜요.",
          blocks: [
            {
              kind: "steps",
              items: [
                "의료적 문제가 의심되면 보고보다 먼저 의료진에게 연결해요.",
                "불만의 대상이 통역, 병원 서비스, 가격·시술 결과 중 어느 쪽인지 들어요.",
                "병원을 대신해 사과하거나 보상을 약속하지 않고, 환자의 말을 그대로 전달해요.",
                "통역을 마친 뒤 있었던 일을 이슈로 남겨요.",
              ],
            },
            { kind: "note", label: "규정", text: "통역 품질 문제는 경위를 확인한 뒤 피드백해요. 병원 서비스 문제는 운영자가 병원에 전달해요. 통역사는 중립을 지켜요." },
            { kind: "note", label: "이럴 땐 보고해 주세요", text: "환자가 불만을 말했을 때 모두." },
          ],
        },
        {
          id: "reporting",
          title: "이슈 보고 잘하는 법",
          summary: "운영자가 바로 움직일 수 있게 짧고 구체적으로 적어요.",
          blocks: [
            {
              kind: "table",
              head: ["긴급도", "언제 고르나요"],
              rows: [
                ["긴급", "환자 안전에 관한 일, 30분 이상 지각 예상, 곧 통역을 이어 갈 수 없는 상황"],
                ["보통", "그 밖의 일. 운영자가 순서대로 확인해요."],
              ],
            },
            { kind: "note", label: "메모 예시", text: "\"상담 후 시술 1개 추가, 40분 더 걸린다고 해요. 다음 일정이 15시라 겹칠 것 같아요.\"" },
            { kind: "p", text: "어느 유형에도 맞지 않으면 기타로 보고해 주세요. 같은 일이 반복되면 운영자가 새 규정을 검토해요." },
          ],
        },
      ],
    },
    {
      title: "더 나은 현장을 위해",
      description: "통역 품질을 함께 높이는 방법이에요.",
      sections: [
        {
          id: "quality",
          title: "통역 후 셀프 체크",
          summary: "통역을 마친 뒤 1분 동안 돌아보고, 알게 된 점을 공유해요.",
          blocks: [
            {
              kind: "list",
              items: [
                "환자가 중요한 내용을 이해했는지 확인했나요?",
                "더하거나 뺀 말 없이 전달했나요?",
                "모르는 용어를 추측하지 않았나요?",
                "동의서와 주의사항을 끝까지 통역했나요?",
                "현장 가이드와 달랐던 점을 공유했나요?",
              ],
            },
            { kind: "p", text: "현장에서 공유한 사례는 운영자가 모아 가이드북, 병원별 현장 가이드, 신규 교육에 반영해요." },
          ],
        },
      ],
    },
  ],
};

const en: Guidebook = {
  title: "Interpreter Guidebook",
  subtitle: "Consistent quality, even at a clinic you've never visited",
  assumption: "The rules and training program are assumptions for this demo. When patient safety is at stake, the medical staff's judgment comes before this guidebook.",
  tocTitle: "Contents",
  footer: "Interpreter Guidebook",
  parts: [
    {
      title: "Getting started",
      description: "Covered together in new interpreter training.",
      sections: [
        {
          id: "role",
          title: "Your role and principles",
          summary: "Interpret accurately, stay neutral, and leave medical judgment to the staff.",
          blocks: [
            {
              kind: "list",
              items: [
                "Interpret what you hear without adding or leaving anything out.",
                "Don't recommend or discourage a procedure. If a patient asks what you think, put the question to the medical staff.",
                "Don't give medical judgment or explanations yourself. Expected results and recovery times come only from the staff.",
                "Don't discuss or keep patients' names, photos or medical details outside of work.",
                "Don't take sides between the clinic and the patient.",
              ],
            },
            { kind: "note", label: "First of all", text: "When patient safety is at stake, connecting to the medical staff comes before any procedure." },
          ],
        },
        {
          id: "workflow",
          title: "From assignment to check-out",
          summary: "What you do in the app, in order.",
          blocks: [
            {
              kind: "steps",
              items: [
                "In the Requests tab, check the clinic, procedure and time of open sessions and apply. Applications stay open briefly (10 min if the start is 24+ hours away, 5 min for 3–24 hours, 2 min for 1–3 hours; under 1 hour, the first applicant is confirmed).",
                "When applications close, the highest-scoring applicant is confirmed and the next two become standby. The score includes workload balance and reliability.",
                "Find confirmed sessions in the Schedule tab. For a new clinic, go through the day-before checklist.",
                "At 18:00 the day before, you'll be asked to confirm your schedule. Please tap the confirm button.",
                "Check in from the On-site tab when you arrive. Check-in opens 1 hour before the start.",
                "If a problem comes up or you have a question, report it from the Inquiries tab.",
                "Check out when you finish. Your check-out time shows the actual time.",
              ],
            },
            { kind: "note", label: "Report it when", text: "You're at the clinic but can't check in. If you can no longer make a confirmed session, cancel it from the Schedule tab instead." },
          ],
        },
        {
          id: "training",
          title: "New interpreter training",
          summary: "Attend offline training before your first assignment, and get feedback after your first sessions.",
          blocks: [
            {
              kind: "table",
              head: ["Module", "Content", "How it's checked"],
              rows: [
                ["1. Role and principles", "Neutrality, no medical judgment, privacy", "Case discussion"],
                ["2. App practice", "Applying, canceling, check-in, issue reports", "Hands-on"],
                ["3. Clinic visit flow", "Interpreting from reception to payment", "Role play"],
                ["4. Terms by field", "Common expressions in your language", "Term check"],
                ["5. Handling situations", "Lateness, procedure changes, complaints", "Role play"],
              ],
            },
            { kind: "p", text: "For your first 3 sessions after training, the operator reviews issue records and clinic comments and gives you feedback." },
          ],
        },
      ],
    },
    {
      title: "A clinic you've never visited",
      description: "How to prepare so you don't get lost at a new clinic.",
      sections: [
        {
          id: "new-hospital",
          title: "New clinic checklist",
          summary: "Check these the day before, on arrival, during the session and afterward.",
          blocks: [
            {
              kind: "table",
              head: ["When", "What to check"],
              rows: [
                ["Day before", "Read the clinic guide, check travel time, review terms for the procedure's field"],
                ["On arrival", "Arrive before the start, check in, greet the coordinator, see whether the patient has arrived"],
                ["During", "Confirm the route and next step with the coordinator, watch the estimated time and your next session"],
                ["Afterward", "Check out, and share anything that differed from the guide as an issue (Other)"],
              ],
            },
          ],
        },
        {
          id: "hospital-guide",
          title: "Using the clinic guide",
          summary: "Each clinic's guide has the details that differ from clinic to clinic.",
          blocks: [
            {
              kind: "table",
              head: ["Item", "Why it matters"],
              rows: [
                ["Location and entrance", "You arrive on time even in a confusing building."],
                ["Coordinator", "You know who to look for when you arrive."],
                ["Visit route", "You know where consultation, payment, treatment and recovery happen."],
                ["Common procedures", "You can prepare the terms that clinic uses most."],
                ["Clinic requests", "You can follow that clinic's way of working."],
              ],
            },
            { kind: "p", text: "If the guide doesn't match what you find, report it as an issue (Other). The operator will update it for the next interpreter." },
          ],
        },
        {
          id: "visit-flow",
          title: "Tips for each stage of a visit",
          summary: "What's easy to miss at each stage.",
          blocks: [
            {
              kind: "table",
              head: ["Stage", "Tips"],
              rows: [
                ["Reception", "Confirm the name, booking and any companion, and explain which forms to fill in."],
                ["Consultation", "Don't shorten what the patient says. Include their goals and concerns."],
                ["Consent", "Interpret the procedure, side effects and cost in full, and check the patient understands."],
                ["Payment", "Give amounts and items exactly as the clinic explains. Don't promise discounts or refunds."],
                ["Treatment and recovery", "Relay instructions briefly and clearly. Report pain or unusual symptoms right away."],
                ["Going home", "Go over medication, precautions and the next visit again."],
              ],
            },
          ],
        },
        {
          id: "specialty",
          title: "Common terms by field",
          summary: "Key terms by field. You'll prepare expressions in your language during training.",
          blocks: [
            {
              kind: "table",
              head: ["Field", "Common terms", "Be sure to check"],
              rows: [
                ["Plastic surgery", "Non-incisional and incisional double eyelid, nasal bridge, nasal tip, implant, square jaw, cheekbone, swelling", "Anesthesia, recovery time, possible revision"],
                ["Skin and aesthetic", "Laser toning, pigmentation, botulinum toxin, filler, skin booster, lifting", "Number of sessions, how long it lasts, aftercare"],
                ["Dental", "Implant, prosthetic, orthodontics, veneer, jawbone", "Treatment period, number of visits, return flight"],
                ["Ophthalmology", "Vision correction, cornea, dry eye, lens implant", "Test results, eligibility, when vision recovers"],
                ["Hair", "Follicle, donor area, recipient area, strip and FUE", "Number of grafts, shaving, time for grafts to settle"],
              ],
            },
          ],
        },
      ],
    },
    {
      title: "Common situations",
      description: "Check here first. If that doesn't solve it, report it in the Inquiries tab.",
      sections: [
        {
          id: "faq-checkin",
          title: "When can I check in?",
          blocks: [
            { kind: "p", text: "From 1 hour before the session, in the On-site tab. Please check in as soon as you arrive at the clinic." },
            { kind: "note", label: "Report it when", text: "You're at the clinic but can't check in" },
          ],
        },
        {
          id: "faq-late",
          issueTypes: ["late"],
          title: "How late counts as late?",
          blocks: [
            { kind: "p", text: "Checking in after the start time is recorded as late and takes 3 points off your reliability. If your reliability falls below 70, you'll meet with the operator." },
            { kind: "note", label: "Report it when", text: "You expect to be late. If it may be 30 minutes or more, report it as urgent, because a standby interpreter must be sent" },
          ],
        },
        {
          id: "faq-waiting",
          issueTypes: ["hospital_delay"],
          title: "What if waiting at the clinic runs past the estimated time?",
          blocks: [
            { kind: "p", text: "You interpret up to the assigned estimated time, and anything beyond it is recorded as extra time. Your check-out time shows the actual time." },
            { kind: "note", label: "Report it when", text: "It may overlap your next session, or time may run out right before a consultation or consent" },
          ],
        },
        {
          id: "faq-procedure-change",
          issueTypes: ["procedure_change"],
          title: "What if a procedure is changed or added on-site?",
          blocks: [
            { kind: "p", text: "Interpreting beyond the original request is recorded as extra time. Your check-out time shows the actual time." },
            { kind: "note", label: "Report it when", text: "It may overlap your next session, or time may run out while explaining consent, cost or side effects" },
          ],
        },
        {
          id: "faq-terminology",
          issueTypes: ["terminology"],
          title: "What if I don't know a medical term?",
          blocks: [
            { kind: "p", text: "Don't guess. Ask the medical staff to explain it in simpler words, then interpret. There are no exceptions to this rule." },
            { kind: "note", label: "Report it when", text: "You hit a term you didn't know, every time. If the staff's explanation doesn't help, the operator can assist" },
          ],
        },
        {
          id: "faq-complaint",
          issueTypes: ["patient_complaint"],
          title: "What if a patient complains?",
          blocks: [
            { kind: "p", text: "If you suspect a medical problem, connect them to the clinic's medical staff before reporting. If it's about the clinic's service, stay neutral." },
            { kind: "note", label: "Report it when", text: "A patient complained, every time. The operator will look into it and inform the clinic" },
          ],
        },
        {
          id: "faq-decline",
          title: "Can I skip applying or cancel after confirmation?",
          blocks: [
            { kind: "p", text: "Applying is up to you, and not applying has no penalty. If you can't make a confirmed session, cancel it from the Schedule tab with a reason. The first standby takes over right away." },
            { kind: "note", label: "Rule", text: "Canceling after confirmation lowers your reliability: −10 within 24 hours of the start, −4 earlier. Not showing up without notice is −20. You recover 2 points for every 10 sessions finished on time." },
          ],
        },
      ],
    },
    {
      title: "When something happens on-site",
      description: "What to do first, the rule, and when to report, by situation.",
      sections: [
        {
          id: "late",
          issueTypes: ["late"],
          title: "If you may be late",
          summary: "If you may be late, report it before you arrive.",
          blocks: [
            { kind: "steps", items: ["Work out your expected arrival time.", "Report it in the Inquiries tab as a late arrival.", "Check in as soon as you arrive."] },
            {
              kind: "note",
              label: "Rule",
              text: "Checking in after the start time is recorded as late and takes 3 points off your reliability. If your reliability falls below 70, you'll meet with the operator. If you may be 30 minutes or more late, a standby interpreter is sent and your assignment is canceled.",
            },
            { kind: "note", label: "Report it when", text: "You may be late, every time. If it may be 30 minutes or more, report it as urgent." },
          ],
        },
        {
          id: "waiting",
          issueTypes: ["hospital_delay"],
          title: "If waiting at the clinic runs long",
          summary: "You interpret up to the estimated time as a rule.",
          blocks: [
            { kind: "steps", items: ["Ask the coordinator how long the wait will be.", "Check whether it overlaps your next session.", "If it may overlap, report it right away."] },
            { kind: "note", label: "Rule", text: "You interpret up to the assigned estimated time as a rule, and anything beyond it is recorded as extra time." },
            { kind: "note", label: "Report it when", text: "It may overlap your next session, or time may run out right before a consultation or consent." },
          ],
        },
        {
          id: "procedure-change",
          issueTypes: ["procedure_change"],
          title: "If a procedure is changed or added",
          summary: "First make sure the patient understands the change.",
          blocks: [
            { kind: "steps", items: ["Confirm the change and the extra time with the coordinator.", "Check again that the patient understands.", "Check whether it overlaps your next session."] },
            { kind: "note", label: "Rule", text: "Interpreting beyond the original request is recorded as extra time. If it overlaps your next session, a relief interpreter is sent." },
            { kind: "note", label: "Report it when", text: "It may overlap your next session, or time may run out while explaining consent, cost or side effects." },
          ],
        },
        {
          id: "terminology",
          issueTypes: ["terminology"],
          title: "If you don't know a medical term",
          summary: "Don't guess. Check with the medical staff, then interpret.",
          blocks: [
            {
              kind: "steps",
              items: [
                "Say you'd like to ask again so you can interpret accurately, and pause.",
                "Ask the medical staff to explain it in simpler words.",
                "Interpret what you understood, and check the patient understands.",
                "Log it as an issue after the session.",
              ],
            },
            { kind: "note", label: "Rule", text: "Never guess at a term you don't know. There are no exceptions to this rule." },
            { kind: "note", label: "Report it when", text: "You hit a term you didn't know, every time. If the staff's explanation doesn't help, the operator can assist." },
          ],
        },
        {
          id: "complaint",
          issueTypes: ["patient_complaint"],
          title: "If a patient complains",
          summary: "Check first whether it's a medical problem, and stay neutral.",
          blocks: [
            {
              kind: "steps",
              items: [
                "If you suspect a medical problem, connect them to the medical staff before reporting.",
                "Listen for what it's about: the interpreting, the clinic's service, or the price or result.",
                "Don't apologize for the clinic or promise compensation. Interpret what the patient says as it is.",
                "Log what happened as an issue after the session.",
              ],
            },
            { kind: "note", label: "Rule", text: "Interpreting quality problems get feedback once the facts are checked. Clinic service problems are passed on by the operator. Interpreters stay neutral." },
            { kind: "note", label: "Report it when", text: "A patient complained, every time." },
          ],
        },
        {
          id: "reporting",
          title: "Writing a good issue report",
          summary: "Keep it short and specific so the operator can act right away.",
          blocks: [
            {
              kind: "table",
              head: ["Urgency", "When to choose it"],
              rows: [
                ["Urgent", "Patient safety, being 30 minutes or more late, or when you soon can't continue interpreting"],
                ["Normal", "Everything else. The operator goes through these in order."],
              ],
            },
            { kind: "note", label: "Example memo", text: "\"1 procedure added after the consultation, 40 more minutes. My next session is at 15:00, so it may overlap.\"" },
            { kind: "p", text: "If no type fits, report it as Other. If the same thing keeps happening, the operator will consider a new rule." },
          ],
        },
      ],
    },
    {
      title: "Making the field better",
      description: "How we raise interpreting quality together.",
      sections: [
        {
          id: "quality",
          title: "Self-check after a session",
          summary: "Take a minute to look back after each session, and share what you learned.",
          blocks: [
            {
              kind: "list",
              items: [
                "Did you check that the patient understood the important points?",
                "Did you interpret without adding or leaving anything out?",
                "Did you avoid guessing at terms you didn't know?",
                "Did you interpret the consent form and precautions in full?",
                "Did you share anything that differed from the clinic guide?",
              ],
            },
            { kind: "p", text: "The operator collects what you share and uses it to improve this guidebook, the clinic guides and new interpreter training." },
          ],
        },
      ],
    },
  ],
};

export const GUIDEBOOKS: Record<"ko" | "en", Guidebook> = { ko, en };

/** 언어와 상관없이 쓰는 구역 목록 */
export const GUIDE_SECTION_IDS = ko.parts.flatMap((p) => p.sections.map((s) => s.id));

export function guideSection(locale: "ko" | "en", id: string): GuideSection | null {
  return GUIDEBOOKS[locale].parts.flatMap((p) => p.sections).find((s) => s.id === id) ?? null;
}

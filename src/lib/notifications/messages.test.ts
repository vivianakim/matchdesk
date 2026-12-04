import { describe, expect, it } from "vitest";
import { AUTO_DISMISS_MS, renderNotification, type NotificationRow } from "./messages";

const base: NotificationRow = {
  id: "n1",
  kind: "assignment_declined",
  severity: "warning",
  audience: "operator",
  request_id: "r1",
  assignment_id: "a1",
  interpreter_id: "i1",
  params: {
    hospital: "C성형외과",
    procedure: "쌍꺼풀 수술",
    procedure_en: "Double eyelid surgery",
    interpreter: "이통역",
    starts_at: "2026-11-06T01:00:00Z", // 11/6 (금) 10:00 KST
  },
  demo_at: "2026-11-05T00:00:00Z",
  read_at: null,
  created_at: "2026-11-05T00:00:00Z",
};

describe("상황 알림 문구 (프롬프트 예시와 같은 톤)", () => {
  it("거절: 경고 + 다시 배정하기", () => {
    const r = renderNotification(base);
    expect(r.body).toBe("이통역님이 C성형외과 배정을 거절했어요. 차순위 후보가 준비됐어요");
    expect(r.action).toEqual({ label: "다시 배정하기", target: "request" });
  });

  it("확정: 요청 보기", () => {
    const r = renderNotification({ ...base, kind: "assignment_accepted", severity: "info" });
    expect(r.body).toBe("이통역님으로 C성형외과 배정이 확정됐어요");
    expect(r.action?.label).toBe("요청 보기");
  });

  it("모집: 알림·결과·지원자 없음", () => {
    const open = renderNotification({ ...base, kind: "recruit_open", severity: "info", params: { ...base.params, closes_at: base.params.starts_at } });
    expect(open.title).toBe("모집 중인 요청");
    expect(open.action?.target).toBe("interpreter_requests");
    const res = (result: "confirmed" | "standby" | "not_selected" | "promoted", rank?: number) =>
      renderNotification({ ...base, kind: "recruit_result", severity: "info", params: { ...base.params, result, rank } }).title;
    expect(res("confirmed")).toBe("확정됐어요");
    expect(res("standby", 2)).toBe("예비 2순위예요");
    expect(res("not_selected")).toBe("다른 분으로 확정됐어요");
    expect(res("promoted")).toBe("예비에서 확정으로 바뀌었어요");
    expect(renderNotification({ ...base, kind: "recruit_result", severity: "info", params: { ...base.params, result: "standby", rank: 1 } }, "en").title).toBe("Standby #1");
    expect(renderNotification({ ...base, kind: "recruit_empty", severity: "warning" }).action?.target).toBe("request");
  });

  it("확정 후 취소 · 전날 확인", () => {
    const c = renderNotification({ ...base, kind: "confirmed_cancel", severity: "warning", params: { ...base.params, reason_code: "illness", hours: 20, promoted: "박예비" } });
    expect(c.body).toBe("이통역님이 C성형외과 (11/6 (금) 10:00) 통역을 취소했어요 (건강 문제 · 시작 20시간 전). 예비 1순위 박예비님이 이어받았어요");
    const none = renderNotification({ ...base, kind: "confirmed_cancel", severity: "error", params: { ...base.params, reason_code: "other", promoted: null } });
    expect(none.action?.label).toBe("다시 모집하기");
    expect(renderNotification({ ...base, kind: "reconfirm_request", severity: "info" }, "en").action?.target).toBe("interpreter_schedule");
    expect(renderNotification({ ...base, kind: "reconfirm_missing", severity: "warning", params: { ...base.params, standby: null } }).body).toMatch("예비가 없어요");
  });

  it("미배정 72시간 / 24·6시간 전", () => {
    expect(renderNotification({ ...base, kind: "unassigned_72" }).body).toBe(
      "C성형외과 요청이 아직 미배정이에요 (11/6 (금) 10:00, 72시간 이내)"
    );
    expect(renderNotification({ ...base, kind: "unassigned_24", severity: "error" }).body).toBe(
      "C성형외과 요청이 시작까지 24시간도 안 남았는데 아직 미배정이에요 (11/6 (금) 10:00)"
    );
    expect(renderNotification({ ...base, kind: "unassigned_6", severity: "error" }).title).toBe("미배정 6시간 전");
  });

  it("새 요청: 병원 · 언어 · 일시", () => {
    const r = renderNotification({ ...base, kind: "new_request", severity: "info", params: { ...base.params, language: "th" } });
    expect(r).toMatchObject({ title: "새 요청", body: "C성형외과 · 태국어 · 11/6 (금) 10:00", action: { label: "요청 보기" } });
  });

  it("설정에서 바꾼 시간을 문구에 씀", () => {
    expect(renderNotification({ ...base, kind: "unassigned_72", params: { ...base.params, hours: 48 } }).title).toBe("미배정 48시간 전");
    expect(renderNotification({ ...base, kind: "unassigned_24", severity: "error", params: { ...base.params, hours: 12 } }).body).toMatch("12시간도 안 남았는데");
  });

  it("통역사에게 새 배정 요청: 한국어/영어", () => {
    const n = { ...base, kind: "assignment_proposed" as const, audience: "interpreter" as const, severity: "info" as const };
    expect(renderNotification(n, "ko")).toEqual({
      title: "새 배정 요청",
      body: "C성형외과 · 쌍꺼풀 수술 · 11/6 (금) 10:00",
      action: { label: "확인하기", target: "interpreter_requests" },
    });
    expect(renderNotification(n, "en").body).toBe("C성형외과 · Double eyelid surgery · 11/6 (Fri) 10:00");
  });

  it("현장: 체크인(지각), 체크아웃, 체크인 누락, 긴급 이슈", () => {
    expect(renderNotification({ ...base, kind: "checked_in", severity: "info", params: { ...base.params, late_minutes: 0 } }).body).toBe(
      "이통역님이 C성형외과에 도착했어요"
    );
    expect(renderNotification({ ...base, kind: "checked_in", severity: "info", params: { ...base.params, late_minutes: 12 } })).toMatchObject({
      title: "체크인 (지각)",
      body: "이통역님이 C성형외과에 도착했어요 (12분 지각)",
    });
    expect(renderNotification({ ...base, kind: "checked_out", severity: "info", params: { ...base.params, actual_minutes: 95 } }).body).toBe(
      "이통역님이 C성형외과 통역을 마쳤어요 (실제 95분)"
    );
    expect(renderNotification({ ...base, kind: "checkin_missing", severity: "error" })).toMatchObject({
      body: "이통역님이 아직 체크인하지 않았어요 (C성형외과 11/6 (금) 10:00)",
      action: { label: "이슈함 열기", target: "tickets" },
    });
    expect(renderNotification({ ...base, kind: "urgent_issue", severity: "error", params: { ...base.params, issue_type: "procedure_change" } }).body).toBe(
      "긴급 이슈: 시술 변경·추가 · C성형외과 (이통역)"
    );
  });

  it("정보만 6초 뒤 자동으로 사라지고, 경고·오류는 남음", () => {
    expect(AUTO_DISMISS_MS).toEqual({ info: 6000, warning: null, error: null });
  });
});

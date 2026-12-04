import { describe, expect, it } from "vitest";
import { kst } from "@/lib/time";
import { doneToday, groupUpcoming, pickFieldSession, relativeDay } from "./field";
import type { MyAssignment } from "./use-interpreter-data";

const now = kst(2026, 11, 5, 9, 0);

function a(
  id: string,
  startsAt: number,
  opts: Partial<{ status: MyAssignment["status"]; reqStatus: MyAssignment["request"]["status"]; in: number; out: number; minutes: number }> = {}
): MyAssignment {
  return {
    id,
    status: opts.status ?? "accepted",
    confirmedAt: now - 86_400_000,
    respondedAt: now - 80_000_000,
    reconfirmedAt: null,
    request: {
      id: `r-${id}`,
      status: opts.reqStatus ?? "assigned",
      startsAt,
      durationMinutes: opts.minutes ?? 60,
      language: "ja",
      patientNationality: "JP",
      isFirstVisit: false,
      specialTags: [],
      notes: null,
      hospital: { name: "A성형외과", district: "강남구", neighborhood: "신사동", guideUrl: null },
      procedure: { name: "보톡스", nameEn: "Botox", subcategoryId: "petit", isSurgery: false },
    },
    checkin: opts.in ? { id: `c-${id}`, checkedInAt: opts.in, checkedOutAt: opts.out ?? null } : null,
  };
}

describe("현장 탭에 보여줄 통역", () => {
  it("체크인하고 아직 안 마친 통역이 있으면 그것 (지각 분 계산)", () => {
    const s = pickFieldSession(
      [a("later", kst(2026, 11, 5, 14)), a("now", kst(2026, 11, 5, 8, 50), { reqStatus: "in_progress", in: kst(2026, 11, 5, 9, 2) })],
      now
    );
    expect(s).toMatchObject({ mode: "in_session", lateMinutes: 12 });
    expect(s?.assignment.id).toBe("now");
  });

  it("없으면 수락한 통역 중 가장 빠른 것, 시작 1시간 전부터 체크인 가능", () => {
    const list = [a("b", kst(2026, 11, 5, 14)), a("a", kst(2026, 11, 5, 9, 45)), a("waiting", kst(2026, 11, 5, 9, 30), { status: "proposed" })];
    const s = pickFieldSession(list, now);
    expect(s).toMatchObject({ mode: "next", canCheckIn: true });
    expect(s?.assignment.id).toBe("a");

    const early = pickFieldSession([a("x", kst(2026, 11, 5, 10, 30))], now);
    expect(early).toMatchObject({ mode: "next", canCheckIn: false, opensAt: kst(2026, 11, 5, 9, 30) });
  });

  it("수락 대기·완료된 통역만 있으면 없음", () => {
    expect(
      pickFieldSession(
        [a("p", kst(2026, 11, 5, 14), { status: "proposed" }), a("done", kst(2026, 11, 4, 10), { reqStatus: "completed", in: 1, out: 2 })],
        now
      )
    ).toBeNull();
  });

  it("끝난 시각이 지난 미체크인 통역은 건너뜀", () => {
    const s = pickFieldSession([a("missed", kst(2026, 11, 5, 7), { minutes: 60 }), a("next", kst(2026, 11, 5, 13))], now);
    expect(s?.assignment.id).toBe("next");
  });
});

describe("내 일정", () => {
  it("아직 안 끝난 통역을 날짜별로 시작 시각순 (수락 대기 포함, 완료 제외)", () => {
    const groups = groupUpcoming([
      a("tom", kst(2026, 11, 6, 10)),
      a("today2", kst(2026, 11, 5, 15), { status: "proposed" }),
      a("today1", kst(2026, 11, 5, 11)),
      a("done", kst(2026, 11, 4, 10), { reqStatus: "completed" }),
    ]);
    expect(groups.map((g) => [relativeDay(g.dayStart, now), g.items.map((i) => i.id)])).toEqual([
      ["today", ["today1", "today2"]],
      ["tomorrow", ["tom"]],
    ]);
  });

  it("오늘 마친 통역", () => {
    const list = [
      a("y", kst(2026, 11, 4, 10), { reqStatus: "completed", in: kst(2026, 11, 4, 10), out: kst(2026, 11, 4, 11) }),
      a("t", kst(2026, 11, 5, 7), { reqStatus: "completed", in: kst(2026, 11, 5, 7), out: kst(2026, 11, 5, 8) }),
    ];
    expect(doneToday(list, now).map((x) => x.id)).toEqual(["t"]);
  });
});

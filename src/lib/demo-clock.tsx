"use client";

import * as React from "react";
import { getBrowserSupabase } from "@/lib/supabase/browser";
import { advanceDemoClock, resetDemo } from "@/app/actions/demo";
import { DEMO_START_ISO } from "./demo-clock-constants";

/**
 * 데모 시계 — 모든 시간 계산은 실제 시계가 아니라 이 값을 기준으로 해요.
 * - Supabase demo_state 에 저장되고, 빨리감기를 누를 때만 앞으로 가요(평소엔 멈춤).
 * - 실시간 구독으로 운영자·통역사 화면, 다른 탭이 같은 시각을 봐요.
 */
export { DEMO_START_ISO };

type DemoClockContextValue = {
  /** 현재 데모 시각 (epoch ms). 불러오기 전에는 시작 시각 */
  now: number;
  /** DB에서 시각을 불러왔는지 */
  ready: boolean;
  /** 데모 시각을 minutes만큼 앞으로 이동. 성공하면 true */
  advance: (minutes: number) => Promise<boolean>;
  /** 데모 데이터와 시계를 처음 상태로. 성공하면 true */
  reset: () => Promise<boolean>;
};

const DemoClockContext = React.createContext<DemoClockContextValue | null>(null);

export function DemoClockProvider({ children }: { children: React.ReactNode }) {
  const [now, setNow] = React.useState(() => Date.parse(DEMO_START_ISO));
  const [ready, setReady] = React.useState(false);

  React.useEffect(() => {
    const supabase = getBrowserSupabase();
    let cancelled = false;

    supabase
      .from("demo_state")
      .select("now_at")
      .single()
      .then(({ data }) => {
        if (cancelled || !data) return;
        setNow(Date.parse(data.now_at));
        setReady(true);
      });

    const channel = supabase
      .channel("demo_state")
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "demo_state" }, (payload) => {
        const next = (payload.new as { now_at?: string }).now_at;
        if (next) setNow(Date.parse(next));
      })
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, []);

  const value = React.useMemo<DemoClockContextValue>(
    () => ({
      now,
      ready,
      advance: async (minutes) => {
        const res = await advanceDemoClock(minutes);
        if (res.ok) setNow(Date.parse(res.data));
        return res.ok;
      },
      reset: async () => {
        const res = await resetDemo();
        if (res.ok) setNow(Date.parse(res.data));
        return res.ok;
      },
    }),
    [now, ready]
  );

  return <DemoClockContext.Provider value={value}>{children}</DemoClockContext.Provider>;
}

export function useDemoClock() {
  const ctx = React.useContext(DemoClockContext);
  if (!ctx) throw new Error("useDemoClock must be used within DemoClockProvider");
  return ctx;
}

export { formatClock, formatDemoTime, formatDuration, formatShortTime } from "./demo-clock-format";

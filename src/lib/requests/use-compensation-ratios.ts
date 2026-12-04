"use client";

import * as React from "react";
import { getBrowserSupabase } from "@/lib/supabase/browser";
import { DEFAULT_COMPENSATION_RATIOS, type CompensationRatios } from "./cancel";

/** 설정 화면의 보전 비율. refreshKey 가 바뀔 때마다(예: 취소 창을 열 때) 다시 읽어요 */
export function useCompensationRatios(refreshKey: unknown): CompensationRatios {
  const [ratios, setRatios] = React.useState<CompensationRatios>(DEFAULT_COMPENSATION_RATIOS);
  React.useEffect(() => {
    let cancelled = false;
    getBrowserSupabase()
      .from("app_settings")
      .select("compensation_ratios")
      .single()
      .then(({ data }) => {
        if (!cancelled && data?.compensation_ratios) setRatios(data.compensation_ratios as CompensationRatios);
      });
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);
  return ratios;
}

"use client";

import * as React from "react";

/**
 * 화면 밖에서도 열 수 있는 "선택된 항목" 저장소 (알림 바로가기가 칸반 패널·이슈를 열 때 씀).
 * 화면을 떠나면 선택을 비워요. 바로 다시 붙으면(개발 모드의 effect 두 번 실행) 비우지 않아요.
 */
export function createSelectionStore() {
  let selectedId: string | null = null;
  let clearTimer: ReturnType<typeof setTimeout> | null = null;
  const listeners = new Set<() => void>();

  const select = (id: string | null) => {
    selectedId = id;
    listeners.forEach((l) => l());
  };

  const subscribe = (cb: () => void) => {
    listeners.add(cb);
    return () => {
      listeners.delete(cb);
    };
  };

  const useSelected = () =>
    React.useSyncExternalStore(
      subscribe,
      () => selectedId,
      () => null
    );

  /** 이 훅을 쓰는 화면을 떠나면 선택을 비움 */
  const useClearOnLeave = () => {
    React.useEffect(() => {
      if (clearTimer) clearTimeout(clearTimer);
      clearTimer = null;
      return () => {
        clearTimer = setTimeout(() => select(null), 0);
      };
    }, []);
  };

  return { select, useSelected, useClearOnLeave };
}

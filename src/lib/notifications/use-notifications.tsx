"use client";

import * as React from "react";
import { getBrowserSupabase } from "@/lib/supabase/browser";
import { dismissNotifications, markNotificationsRead } from "@/app/actions/notifications";
import { applyNotificationUpdate, readIds } from "./list";
import type { NotificationRow } from "./messages";

type Scope = { audience: "operator" | "interpreter"; interpreterId?: string | null };

type NotificationsValue = {
  list: NotificationRow[];
  unreadCount: number;
  /** 새 알림이 들어오면 호출 (화면 카드·배너용). 해제 함수를 돌려줌 */
  onArrive: (cb: (n: NotificationRow) => void) => () => void;
  /** 초기화 등으로 목록이 통째로 바뀌면 호출 */
  onReset: (cb: () => void) => () => void;
  markRead: (ids: string[] | null) => void;
  /** 알림 지우기 (ids 또는 "read" = 읽은 알림 모두). 지운 id를 돌려줘요 */
  dismiss: (ids: string[] | "read") => Promise<string[]>;
  /** 지운 알림 되돌리기 */
  restore: (ids: string[]) => void;
};

const NotificationsContext = React.createContext<NotificationsValue | null>(null);

/**
 * 종 목록 + 새 알림 이벤트. 운영자 화면은 운영자 알림, 통역사 화면은 현재 통역사 알림만.
 */
export function NotificationsProvider({ scope, children }: { scope: Scope; children: React.ReactNode }) {
  const [list, setList] = React.useState<NotificationRow[]>([]);
  const arriveListeners = React.useRef(new Set<(n: NotificationRow) => void>());
  const resetListeners = React.useRef(new Set<() => void>());
  const { audience, interpreterId } = scope;
  const enabled = audience === "operator" || !!interpreterId;

  React.useEffect(() => {
    if (!enabled) return;
    const supabase = getBrowserSupabase();
    let cancelled = false;

    const fetchList = () => {
      let q = supabase.from("notifications").select("*").eq("audience", audience).is("dismissed_at", null).order("created_at", { ascending: false }).limit(50);
      if (interpreterId) q = q.eq("interpreter_id", interpreterId);
      return q.then(({ data }) => {
        if (!cancelled && data) setList(data as NotificationRow[]);
        return (data ?? []) as NotificationRow[];
      });
    };
    fetchList().then((rows) => {
      // 통역사 화면: 운영자가 배정하면서 이 탭의 통역사가 막 바뀐 경우,
      // 바뀌기 직전에 들어온 알림을 놓치지 않도록 1분 안의 안 읽은 알림을 배너로 한 번 보여줌
      if (cancelled || audience !== "interpreter") return;
      const recent = rows.find((n) => !n.read_at && Date.now() - Date.parse(n.created_at) < 60_000);
      if (recent) arriveListeners.current.forEach((cb) => cb(recent));
    });

    const matches = (n: NotificationRow) => n.audience === audience && (!interpreterId || n.interpreter_id === interpreterId);

    const channel = supabase
      .channel(`notifications-${audience}-${interpreterId ?? "all"}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications" }, (payload) => {
        const n = payload.new as NotificationRow;
        if (!matches(n)) return;
        setList((prev) => [n, ...prev.filter((x) => x.id !== n.id)].slice(0, 50));
        if (!n.read_at) arriveListeners.current.forEach((cb) => cb(n));
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "notifications" }, (payload) => {
        const n = payload.new as NotificationRow;
        if (!matches(n)) return;
        setList((prev) => applyNotificationUpdate(prev, n));
      })
      // 데모 초기화(TRUNCATE)는 행 알림이 없어서 시계 변경으로 감지
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "demo_state" }, () => {
        fetchList();
        resetListeners.current.forEach((cb) => cb());
      })
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [enabled, audience, interpreterId]);

  // 구독 함수는 항상 같은 함수여야 해요 (바뀌면 화면 카드의 6초 타이머가 다시 시작되거나 취소됨)
  const onArrive = React.useCallback((cb: (n: NotificationRow) => void) => {
    arriveListeners.current.add(cb);
    return () => {
      arriveListeners.current.delete(cb);
    };
  }, []);
  const onReset = React.useCallback((cb: () => void) => {
    resetListeners.current.add(cb);
    return () => {
      resetListeners.current.delete(cb);
    };
  }, []);
  const markRead = React.useCallback(
    (ids: string[] | null) => {
      const now = new Date().toISOString();
      // 화면은 바로 반영하고, 서버는 뒤에서 처리
      setList((prev) => prev.map((n) => (!n.read_at && (!ids || ids.includes(n.id)) ? { ...n, read_at: now } : n)));
      void markNotificationsRead({ ids, audience, interpreterId });
    },
    [audience, interpreterId]
  );

  // 지우기·되돌리기: 화면은 바로 반영하고 서버는 뒤에서 (다른 탭은 실시간 UPDATE로 맞춰짐)
  const removedRef = React.useRef(new Map<string, NotificationRow>());
  const dismiss = React.useCallback(
    async (ids: string[] | "read") => {
      let target: string[] = [];
      setList((prev) => {
        target = ids === "read" ? readIds(prev) : ids;
        prev.filter((n) => target.includes(n.id)).forEach((n) => removedRef.current.set(n.id, n));
        return prev.filter((n) => !target.includes(n.id));
      });
      const res = await dismissNotifications({ ids: ids === "read" ? "read" : ids, audience, interpreterId });
      return res.ok ? res.data : target;
    },
    [audience, interpreterId]
  );
  const restore = React.useCallback(
    (ids: string[]) => {
      setList((prev) => ids.reduce((acc, id) => {
        const n = removedRef.current.get(id);
        return n ? applyNotificationUpdate(acc, { ...n, dismissed_at: null }) : acc;
      }, prev));
      void dismissNotifications({ ids, audience, interpreterId, restore: true });
    },
    [audience, interpreterId]
  );

  const value = React.useMemo<NotificationsValue>(
    () => ({
      list: enabled ? list : [],
      unreadCount: enabled ? list.filter((n) => !n.read_at).length : 0,
      onArrive,
      onReset,
      markRead,
      dismiss,
      restore,
    }),
    [enabled, list, onArrive, onReset, markRead, dismiss, restore]
  );

  return <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>;
}

export function useNotifications() {
  const ctx = React.useContext(NotificationsContext);
  if (!ctx) throw new Error("useNotifications must be used within NotificationsProvider");
  return ctx;
}

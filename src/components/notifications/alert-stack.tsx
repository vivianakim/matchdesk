"use client";

import * as React from "react";
import { XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { AUTO_DISMISS_MS, renderNotification, type NotificationRow } from "@/lib/notifications/messages";
import { useNotifications } from "@/lib/notifications/use-notifications";
import { SEVERITY_STYLES } from "./notification-visuals";
import { useNotificationAction } from "./use-notification-action";

const MAX_VISIBLE = 3;
const SEVERITY_RANK = { error: 3, warning: 2, info: 1 } as const;

/**
 * ② 상황 알림 카드 — 화면 오른쪽 아래에 쌓여요.
 * - 경고·오류: 안 읽은 동안 계속 보임 (X 또는 바로가기를 눌러야 사라짐, 새로고침해도 남음)
 * - 정보: 새로 들어왔을 때만 6초 동안
 * - 한 번에 3개까지, 더 있으면 "+N개 더"
 */
export function AlertStack() {
  const { list, onArrive, onReset, markRead } = useNotifications();
  const act = useNotificationAction();
  const [infos, setInfos] = React.useState<NotificationRow[]>([]);

  React.useEffect(() => {
    const timers = new Map<string, ReturnType<typeof setTimeout>>();
    const offArrive = onArrive((n) => {
      const ms = AUTO_DISMISS_MS[n.severity];
      if (ms === null) return; // 경고·오류는 목록에서 바로 보임
      setInfos((prev) => [...prev, n]);
      timers.set(n.id, setTimeout(() => setInfos((prev) => prev.filter((x) => x.id !== n.id)), ms));
    });
    const offReset = onReset(() => setInfos([]));
    return () => {
      offArrive();
      offReset();
      timers.forEach(clearTimeout);
    };
  }, [onArrive, onReset]);

  const persistent = list.filter((n) => !n.read_at && n.severity !== "info");
  const infoIds = new Set(list.filter((n) => n.read_at).map((n) => n.id)); // 읽은 정보 알림은 카드에서도 내림
  // 방금 들어온 정보 알림(6초만 보임)은 맨 위에, 나머지는 심각한 것(오류 > 경고)부터, 같으면 최신 것부터
  const freshInfos = infos.filter((n) => !infoIds.has(n.id)).reverse();
  const cards = [
    ...freshInfos,
    ...persistent.sort(
      (a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] || b.created_at.localeCompare(a.created_at)
    ),
  ];
  const visible = cards.slice(0, MAX_VISIBLE);
  const hidden = cards.length - visible.length;

  const dismiss = (n: NotificationRow) => {
    setInfos((prev) => prev.filter((x) => x.id !== n.id));
    markRead([n.id]);
  };

  if (cards.length === 0) return null;

  return (
    <div aria-live="polite" aria-label="상황 알림" className="fixed right-4 bottom-4 z-40 flex w-[360px] flex-col gap-2">
      {hidden > 0 && (
        <p className="self-end rounded-full border bg-background px-3 py-1 text-xs text-muted-foreground shadow-xs">
          +{hidden}개 더 · 종 아이콘에서 모두 볼 수 있어요
        </p>
      )}
      {visible.map((n) => {
        const r = renderNotification(n);
        const s = SEVERITY_STYLES[n.severity];
        return (
          <div
            key={n.id}
            role={n.severity === "info" ? "status" : "alert"}
            className="relative overflow-hidden rounded-xl border bg-background py-3 pr-9 pl-4 shadow-sm"
          >
            <span className={cn("absolute inset-y-0 left-0 w-1", s.bar)} />
            <div className="flex items-start gap-2">
              <span className="mt-0.5 shrink-0">{s.icon}</span>
              <div className="min-w-0">
                <p className="font-semibold">{r.title}</p>
                <p className="mt-0.5 text-[13px] text-muted-foreground">{r.body}</p>
                {r.action && (
                  <Button size="sm" variant="outline" className="mt-2" onClick={() => {
                    setInfos((prev) => prev.filter((x) => x.id !== n.id));
                    act(n, r);
                  }}>
                    {r.action.label}
                  </Button>
                )}
              </div>
            </div>
            <button
              type="button"
              aria-label="알림 닫기"
              onClick={() => dismiss(n)}
              className="absolute top-2 right-2 rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <XIcon className="size-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

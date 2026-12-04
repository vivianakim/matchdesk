"use client";

import * as React from "react";
import { toast } from "sonner";
import { BellIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { formatShortTime } from "@/lib/demo-clock";
import { renderNotification } from "@/lib/notifications/messages";
import { useNotifications } from "@/lib/notifications/use-notifications";
import { SEVERITY_STYLES } from "@/components/notifications/notification-visuals";
import { useNotificationAction } from "@/components/notifications/use-notification-action";

/** 종 아이콘: 사라진 알림도 모두 남는 목록 (읽음/안 읽음) */
export function NotificationBell() {
  const { list, unreadCount, markRead, dismiss, restore } = useNotifications();
  const readCount = list.filter((n) => n.read_at).length;

  // 지우고 몇 초 동안 되돌리기
  const remove = async (ids: string[] | "read") => {
    const done = await dismiss(ids);
    if (done.length === 0) return;
    toast(done.length === 1 ? "알림을 지웠어요" : `알림 ${done.length}개를 지웠어요`, {
      action: { label: "되돌리기", onClick: () => restore(done) },
    });
  };
  const act = useNotificationAction();
  const [open, setOpen] = React.useState(false);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={`알림 ${unreadCount ? `안 읽음 ${unreadCount}개` : ""}`}>
          <BellIcon />
          {unreadCount > 0 && (
            <span className="absolute top-0.5 right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-urgent px-1 text-[10px] font-semibold text-white">
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-96 gap-0 p-0">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <p className="font-semibold">
            알림 {unreadCount > 0 && <span className="text-xs font-normal text-muted-foreground">안 읽음 {unreadCount}개</span>}
          </p>
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="sm" disabled={unreadCount === 0} onClick={() => markRead(null)}>
              모두 읽음
            </Button>
            <Button variant="ghost" size="sm" className="text-muted-foreground" disabled={readCount === 0} onClick={() => remove("read")}>
              읽은 알림 지우기
            </Button>
          </div>
        </div>
        {list.length === 0 ? (
          <p className="px-4 py-10 text-center text-muted-foreground">아직 알림이 없어요</p>
        ) : (
          <ul className="max-h-[420px] divide-y overflow-y-auto">
            {list.map((n) => {
              const r = renderNotification(n);
              const unread = !n.read_at;
              return (
                <li key={n.id} className="group relative">
                  <button
                    type="button"
                    onClick={() => {
                      if (r.action) {
                        setOpen(false);
                        act(n, r);
                      } else {
                        markRead([n.id]);
                      }
                    }}
                    className={cn("flex w-full gap-3 py-3 pr-11 pl-4 text-left hover:bg-surface", !unread && "opacity-60")}
                  >
                    <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", unread ? SEVERITY_STYLES[n.severity].dot : "bg-transparent")} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2">
                        <span className={cn("text-[13px]", unread && "font-semibold")}>{r.title}</span>
                        <span className="shrink-0 text-[11px] text-muted-foreground">{formatShortTime(Date.parse(n.demo_at))}</span>
                      </span>
                      <span className="mt-0.5 block text-xs text-muted-foreground">{r.body}</span>
                    </span>
                  </button>
                  {/* 개별 지우기: PC는 마우스를 올리면, 휴대폰은 항상 */}
                  <button
                    type="button"
                    aria-label={`알림 지우기: ${r.title}`}
                    onClick={() => remove([n.id])}
                    className="absolute top-2.5 right-2 flex size-7 items-center justify-center rounded-md text-muted-foreground transition-opacity hover:bg-muted hover:text-foreground focus-visible:opacity-100 md:opacity-0 md:group-hover:opacity-100"
                  >
                    <XIcon className="size-4" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}

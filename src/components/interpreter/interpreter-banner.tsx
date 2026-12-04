"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { BellRingIcon, XIcon } from "lucide-react";
import { useLocale } from "@/i18n/locale-provider";
import { AUTO_DISMISS_MS, renderNotification, type NotificationRow } from "@/lib/notifications/messages";
import { useNotifications } from "@/lib/notifications/use-notifications";

/**
 * ② 상황 알림 — 통역사 화면은 휴대폰 위쪽 배너로 (새 배정 요청 등).
 * 정보 알림은 6초 뒤 사라지고(배정 요청 탭에서 확인 가능), 운영자 답변 알림은 닫을 때까지 남아요.
 */
export function InterpreterBanner() {
  const { locale } = useLocale();
  const { onArrive, onReset, markRead } = useNotifications();
  const router = useRouter();
  const [current, setCurrent] = React.useState<NotificationRow | null>(null);

  React.useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const offArrive = onArrive((n) => {
      setCurrent(n);
      if (timer) clearTimeout(timer);
      const ms = AUTO_DISMISS_MS[n.severity];
      if (ms !== null) timer = setTimeout(() => setCurrent(null), ms);
    });
    const offReset = onReset(() => setCurrent(null));
    return () => {
      offArrive();
      offReset();
      if (timer) clearTimeout(timer);
    };
  }, [onArrive, onReset]);

  if (!current) return null;
  const r = renderNotification(current, locale);

  return (
    <div role="status" className="absolute inset-x-3 top-3 z-30 rounded-xl border bg-background p-3 shadow-sm">
      <div className="flex items-start gap-2 pr-6">
        <BellRingIcon className="mt-0.5 size-4 shrink-0 text-primary" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{r.title}</p>
          <p className="truncate text-[13px] text-muted-foreground">{r.body}</p>
        </div>
      </div>
      {r.action && (
        <button
          type="button"
          onClick={() => {
            markRead([current.id]);
            setCurrent(null);
            router.push(
              r.action?.target === "interpreter_inquiries"
                ? `/interpreter/inquiries?ticket=${current.params.ticket_id ?? ""}`
                : r.action?.target === "interpreter_notice"
                  ? `/interpreter/notices?id=${current.params.change_id ?? ""}`
                  : r.action?.target === "interpreter_schedule"
                    ? "/interpreter"
                    : "/interpreter/requests"
            );
          }}
          className="mt-2 flex min-h-11 w-full items-center justify-center rounded-lg bg-primary-soft text-sm font-semibold text-primary-hover"
        >
          {r.action.label}
        </button>
      )}
      <button
        type="button"
        aria-label={locale === "en" ? "Close" : "닫기"}
        onClick={() => setCurrent(null)}
        className="absolute top-2 right-2 rounded-md p-1 text-muted-foreground hover:bg-muted"
      >
        <XIcon className="size-4" />
      </button>
    </div>
  );
}

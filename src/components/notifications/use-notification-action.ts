"use client";

import { usePathname, useRouter } from "next/navigation";
import type { NotificationRow, RenderedNotification } from "@/lib/notifications/messages";
import { selectRequest } from "@/lib/board/selection";
import { selectTicket } from "@/lib/tickets/selection";
import { useNotifications } from "@/lib/notifications/use-notifications";

/** 알림 바로가기: 읽음 처리 후 해당 화면·요청 패널로 */
export function useNotificationAction() {
  const router = useRouter();
  const pathname = usePathname();
  const { markRead } = useNotifications();

  return (n: NotificationRow, rendered: RenderedNotification) => {
    markRead([n.id]);
    const target = rendered.action?.target;
    if (target === "request" && n.request_id) {
      if (pathname !== "/") router.push("/");
      selectRequest(n.request_id);
    } else if (target === "tickets") {
      // 이슈가 있으면 그 이슈를 바로 열어요
      if (n.params.ticket_id) selectTicket(n.params.ticket_id);
      if (pathname !== "/tickets") router.push("/tickets");
    } else if (target === "interpreter_requests") {
      router.push("/interpreter/requests");
    } else if (target === "interpreter_schedule") {
      router.push("/interpreter");
    }
  };
}

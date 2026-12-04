import { CircleAlertIcon, InfoIcon, TriangleAlertIcon } from "lucide-react";
import type { Severity } from "@/lib/notifications/messages";

/** 종류별 색과 아이콘: 정보 = 포인트(초록), 경고 = 주황, 오류 = 빨강 */
export const SEVERITY_STYLES: Record<Severity, { bar: string; icon: React.ReactNode; dot: string; label: string }> = {
  info: { bar: "bg-primary", dot: "bg-primary", icon: <InfoIcon className="size-4 text-primary" />, label: "정보" },
  warning: { bar: "bg-caution", dot: "bg-caution", icon: <TriangleAlertIcon className="size-4 text-caution" />, label: "경고" },
  error: { bar: "bg-urgent", dot: "bg-urgent", icon: <CircleAlertIcon className="size-4 text-urgent" />, label: "오류" },
};

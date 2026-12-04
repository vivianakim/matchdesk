"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { MessageSquarePlusIcon, MessagesSquareIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useLocale } from "@/i18n/locale-provider";
import { fill } from "@/i18n/dictionaries/ko";
import { useDemoClock } from "@/lib/demo-clock";
import { formatShortTime } from "@/lib/demo-clock-format";
import { recordGuideDeflection, reportIssue } from "@/app/actions/interpreter";
import { pickFieldSession } from "@/lib/interpreter/field";
import { useInquiries, type InquiryStatus } from "@/lib/interpreter/use-inquiries";
import { useInterpreter } from "./interpreter-context";
import { IssueDialog } from "./issue-dialog";

const STATUS_STYLES: Record<InquiryStatus, string> = {
  waiting: "bg-muted text-foreground",
  answered: "bg-primary-soft text-primary-hover",
  resolved: "bg-muted text-muted-foreground",
};

/** 문의 내역 탭: 문의·이슈 보고하기 + 내가 보낸 문의와 운영자 답변 */
export function InquiriesView() {
  const { locale, t } = useLocale();
  const { current, assignments } = useInterpreter();
  const { now } = useDemoClock();
  const [reporting, setReporting] = React.useState(false);
  // 지금 통역 중이거나 다음 통역에 연결해요. 없으면 일반 문의로 보내요
  const session = assignments ? pickFieldSession(assignments, now) : null;
  const request = session?.assignment.request ?? null;
  const inquiries = useInquiries(current?.id ?? null);
  const focused = useSearchParams().get("ticket");

  // 답변 알림에서 오면 그 문의로 이동해요
  const ready = inquiries !== null;
  React.useEffect(() => {
    if (focused && ready) document.getElementById(`inquiry-${focused}`)?.scrollIntoView();
  }, [focused, ready]);

  return (
    <>
      <h1 className="text-xl font-semibold">{t.inquiries.title}</h1>
      <p className="mt-1 text-[13px] text-muted-foreground">{t.inquiries.subtitle}</p>

      {current && (
        <>
          <Button className="mt-3 h-11 w-full" onClick={() => setReporting(true)}>
            <MessageSquarePlusIcon />
            {t.inquiries.report}
          </Button>
          <IssueDialog
            open={reporting}
            linkedTo={
              request
                ? fill(t.issue.linkedTo, { hospital: request.hospital.name, time: formatShortTime(request.startsAt, locale) })
                : t.issue.notLinked
            }
            onClose={() => setReporting(false)}
            onSolved={async (type, section) => {
              const res = await recordGuideDeflection({ interpreterId: current.id, type, section });
              if (res.ok) {
                toast.success(t.issue.solvedToast);
                setReporting(false);
              } else {
                toast.error(t.errors[res.code ?? "unknown"]);
              }
            }}
            onSubmit={async (type, urgency, memo) => {
              const res = await reportIssue({ interpreterId: current.id, requestId: request?.id ?? null, type, urgency, memo });
              if (res.ok) {
                toast.success(t.issue.sent);
                setReporting(false);
              } else {
                toast.error(t.errors[res.code ?? "unknown"]);
              }
            }}
          />
        </>
      )}

      {!inquiries ? (
        <Skeleton className="mt-4 h-40 rounded-xl" />
      ) : inquiries.length === 0 ? (
        <div className="mt-4 flex flex-col items-center rounded-xl border border-dashed bg-surface px-6 py-14 text-center">
          <MessagesSquareIcon className="mb-3 size-6 text-muted-foreground" />
          <p className="font-semibold">{t.inquiries.empty}</p>
          <p className="mt-1 text-[13px] text-muted-foreground">{t.inquiries.emptyHint}</p>
        </div>
      ) : (
        <ul className="mt-4 space-y-3">
          {inquiries.map((q) => (
            <li key={q.id} id={`inquiry-${q.id}`} className={cn("scroll-mt-2 rounded-xl border p-3", focused === q.id && "border-primary ring-1 ring-primary")}>
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold">
                  {t.issue.types[q.type]}
                  {q.urgent && <span className="ml-1.5 text-xs text-urgent">{t.issue.urgent}</span>}
                </p>
                <span className={cn("shrink-0 rounded-md px-1.5 py-0.5 text-xs", STATUS_STYLES[q.status])}>{t.inquiries.status[q.status]}</span>
              </div>

              <div className="mt-2">
                <p className="text-xs text-muted-foreground">
                  {t.inquiries.mine} · {formatShortTime(q.reportedAt, locale)}
                </p>
                {q.memo && <p className="mt-0.5 text-[13px]">{q.memo}</p>}
              </div>

              {q.reply && (
                <div className="mt-2 rounded-lg bg-primary-soft p-2.5">
                  <p className="text-xs font-semibold text-primary-hover">
                    {t.inquiries.operator} · {formatShortTime(q.reply.at, locale)}
                  </p>
                  <p className="mt-0.5 text-[13px] whitespace-pre-line">{q.reply.text}</p>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

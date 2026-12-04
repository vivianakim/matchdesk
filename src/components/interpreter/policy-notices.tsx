"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRightIcon, MegaphoneIcon } from "lucide-react";
import { useLocale } from "@/i18n/locale-provider";
import { fill } from "@/i18n/dictionaries/ko";
import type { PolicyChange } from "@/lib/changes/logic";
import { usePolicyChanges } from "@/lib/changes/use-changes";

type Ctx = {
  /** 이 통역사가 알림 대상인 변경 (최신순) */
  notices: PolicyChange[] | null;
  /** 아직 확인하지 않은 변경 */
  pending: PolicyChange[];
  /** 확인 전 변경에 들어 있는 가이드북 항목 id ("새로 바뀜" 배지) */
  freshGuideKeys: Set<string>;
};

const NoticesContext = React.createContext<Ctx>({ notices: null, pending: [], freshGuideKeys: new Set() });

export function PolicyNoticesProvider({ interpreterId, children }: { interpreterId: string | null; children: React.ReactNode }) {
  const notices = usePolicyChanges(interpreterId);
  const value = React.useMemo(() => {
    const pending = (notices ?? []).filter((c) => c.acks.some((a) => a.interpreterId === interpreterId && a.ackedAt === null));
    const freshGuideKeys = new Set(pending.flatMap((c) => c.items.filter((i) => i.doc === "guide").map((i) => i.key)));
    return { notices: interpreterId ? notices : null, pending, freshGuideKeys };
  }, [notices, interpreterId]);
  return <NoticesContext.Provider value={value}>{children}</NoticesContext.Provider>;
}

export const usePolicyNotices = () => React.useContext(NoticesContext);

/** 확인 전 공지가 있으면 앱 위쪽에 계속 보이는 줄 */
export function PolicyStrip() {
  const { t } = useLocale();
  const { pending } = usePolicyNotices();
  const pathname = usePathname();
  if (pending.length === 0 || pathname === "/interpreter/notices") return null;
  return (
    <Link
      href={`/interpreter/notices?id=${pending[0].id}`}
      className="flex min-h-11 shrink-0 items-center gap-2 border-b bg-caution-soft px-4 py-2 text-[13px] font-semibold text-caution"
    >
      <MegaphoneIcon className="size-4 shrink-0" />
      <span className="flex-1">{fill(t.notices.strip, { n: pending.length })}</span>
      <ChevronRightIcon className="size-4 shrink-0" />
    </Link>
  );
}

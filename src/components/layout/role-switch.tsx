"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

/** 운영자 ↔ 통역사 화면 전환 (실제 로그인 없음) */
export function RoleSwitch() {
  const pathname = usePathname();
  const isInterpreter = pathname.startsWith("/interpreter");

  const items = [
    { href: "/", label: "운영자", active: !isInterpreter },
    { href: "/interpreter", label: "통역사", active: isInterpreter },
  ];

  return (
    <div role="tablist" aria-label="역할 전환" className="flex rounded-lg border bg-surface p-0.5">
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          role="tab"
          aria-selected={item.active}
          className={cn(
            "rounded-md px-3 py-1 text-[13px] transition-colors",
            item.active
              ? "bg-background font-semibold text-foreground shadow-xs ring-1 ring-border"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          {item.label}
        </Link>
      ))}
    </div>
  );
}

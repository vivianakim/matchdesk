"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpenTextIcon, CalendarDaysIcon, InboxIcon, MapPinIcon, MessagesSquareIcon, UserRoundIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLocale, type Locale } from "@/i18n/locale-provider";
import { formatDemoTime, useDemoClock } from "@/lib/demo-clock";
import { fill } from "@/i18n/dictionaries/ko";
import { useInterpreter } from "./interpreter-context";
import { InterpreterBanner } from "./interpreter-banner";
import { PolicyNoticesProvider, PolicyStrip } from "./policy-notices";
import { NotificationsProvider } from "@/lib/notifications/use-notifications";

function LanguageToggle() {
  const { locale, setLocale, t } = useLocale();
  const options: Locale[] = ["ko", "en"];
  return (
    <div role="radiogroup" aria-label="Language" className="flex rounded-lg border bg-surface p-0.5">
      {options.map((l) => (
        <button
          key={l}
          role="radio"
          aria-checked={locale === l}
          onClick={() => setLocale(l)}
          className={cn(
            "rounded-md px-2.5 py-1 text-xs transition-colors",
            locale === l
              ? "bg-background font-semibold text-foreground shadow-xs ring-1 ring-border"
              : "text-muted-foreground"
          )}
        >
          {t.language[l]}
        </button>
      ))}
    </div>
  );
}

function BottomTabs() {
  const pathname = usePathname();
  const { t } = useLocale();
  const { assignments } = useInterpreter();
  const pending = assignments?.filter((a) => a.status === "proposed").length ?? 0;
  const tabs = [
    { href: "/interpreter", label: t.tabs.schedule, icon: CalendarDaysIcon, badge: 0 },
    { href: "/interpreter/requests", label: t.tabs.requests, icon: InboxIcon, badge: pending },
    { href: "/interpreter/field", label: t.tabs.field, icon: MapPinIcon, badge: 0 },
    { href: "/interpreter/guide", label: t.tabs.guide, icon: BookOpenTextIcon, badge: 0 },
    { href: "/interpreter/inquiries", label: t.tabs.inquiries, icon: MessagesSquareIcon, badge: 0 },
  ];

  return (
    <nav data-interpreter-tabbar className="grid h-16 shrink-0 grid-cols-5 border-t bg-background">
      {tabs.map((tab) => {
        const active = pathname === tab.href;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex min-h-11 flex-col items-center justify-center gap-1 text-xs",
              active ? "font-semibold text-primary" : "text-muted-foreground"
            )}
          >
            <span className="relative">
              <tab.icon className="size-5" />
              {tab.badge > 0 && (
                <span className="absolute -top-1.5 -right-2.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-urgent px-1 text-[10px] font-semibold text-white">
                  {tab.badge}
                </span>
              )}
            </span>
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}

/** 통역사 화면: 폭 390px 모바일 프레임 + 하단 탭 5개 */
export function InterpreterShell({ children }: { children: React.ReactNode }) {
  const { locale, t } = useLocale();
  const { now, ready } = useDemoClock();
  const { current, options } = useInterpreter();

  return (
    <div className="flex h-full w-full max-w-[390px] flex-col overflow-hidden bg-background sm:max-h-[780px] sm:rounded-xl sm:border">
      <header className="flex h-14 shrink-0 items-center justify-between border-b px-4">
        <div>
          <p className="font-semibold">{current ? fill(t.persona.greeting, { name: current.name }) : t.appName}</p>
          <p className="text-[11px] text-muted-foreground tabular-nums">
            {t.demoTime} {ready ? formatDemoTime(now, locale) : "…"}
          </p>
        </div>
        <LanguageToggle />
      </header>
      <PolicyNoticesProvider interpreterId={current?.id ?? null}>
      <PolicyStrip />
      <NotificationsProvider scope={{ audience: "interpreter", interpreterId: current?.id ?? null }}>
        <div className="relative">
          <InterpreterBanner />
        </div>
      </NotificationsProvider>
      <main className="flex-1 overflow-y-auto p-4">
        {current || !options ? (
          children
        ) : (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center">
            <UserRoundIcon className="mb-3 size-6 text-muted-foreground" />
            <p className="font-semibold">{t.persona.choose}</p>
            <p className="mt-1 text-[13px] text-muted-foreground">{t.persona.chooseHint}</p>
          </div>
        )}
      </main>
      <BottomTabs />
      </PolicyNoticesProvider>
    </div>
  );
}

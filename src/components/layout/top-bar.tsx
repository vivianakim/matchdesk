"use client";

import { MenuIcon } from "lucide-react";
import { Separator } from "@/components/ui/separator";
import { Button } from "@/components/ui/button";
import { useSidebar } from "@/components/ui/sidebar";
import { DemoClock, DemoControls } from "./demo-controls";
import { NotificationBell } from "./notification-bell";
import { RoleSwitch } from "./role-switch";

export function TopBar() {
  const { toggleSidebar } = useSidebar();
  return (
    <header className="sticky top-0 z-20 shrink-0 border-b bg-background">
      <div className="flex h-14 items-center gap-3 px-4 md:gap-4 md:px-6">
        <Button variant="ghost" size="icon-sm" className="-ml-1 md:hidden" onClick={toggleSidebar} aria-label="메뉴 열기">
          <MenuIcon />
        </Button>
        <span className="font-semibold md:hidden">MatchDesk</span>
        <div className="hidden items-center gap-4 md:flex">
          <DemoClock />
          <DemoControls />
        </div>
        <div className="ml-auto flex items-center gap-2 md:gap-3">
          <RoleSwitch />
          <Separator orientation="vertical" className="!h-5" />
          <NotificationBell />
        </div>
      </div>
      {/* 휴대폰: 데모 시각과 조작은 둘째 줄 */}
      <div className="flex items-center justify-between gap-2 border-t px-4 py-1.5 md:hidden">
        <DemoClock compact />
        <DemoControls />
      </div>
    </header>
  );
}

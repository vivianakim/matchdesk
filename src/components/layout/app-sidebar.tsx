"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookMarkedIcon,
  BookOpenTextIcon,
  ChartColumnIcon,
  GanttChartIcon,
  HistoryIcon,
  InboxIcon,
  KanbanSquareIcon,
  MessageSquarePlusIcon,
  SettingsIcon,
} from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";

export const operatorNav = [
  { href: "/", label: "배정 현황", icon: KanbanSquareIcon },
  { href: "/timeline", label: "타임라인", icon: GanttChartIcon },
  { href: "/tickets", label: "문의·이슈함", icon: InboxIcon },
  { href: "/manual", label: "운영자 매뉴얼", icon: BookOpenTextIcon },
  { href: "/guidebook", label: "통역사 가이드북", icon: BookMarkedIcon },
  { href: "/changes", label: "변경 이력", icon: HistoryIcon },
  { href: "/dashboard", label: "대시보드", icon: ChartColumnIcon },
  { href: "/settings", label: "설정", icon: SettingsIcon },
] as const;

export function AppSidebar() {
  const pathname = usePathname();
  const { isMobile, setOpenMobile } = useSidebar();

  // 휴대폰 서랍 메뉴는 화면을 옮기면 닫음
  React.useEffect(() => {
    setOpenMobile(false);
  }, [pathname, setOpenMobile]);

  const body = (
    <>
      <SidebarHeader className="h-14 flex-row items-center gap-2 border-b px-4">
        <span className="flex size-7 items-center justify-center rounded-lg bg-primary text-primary-foreground">
          <MessageSquarePlusIcon className="size-4" />
        </span>
        <span className="text-base font-semibold">MatchDesk</span>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu className="gap-1">
              {operatorNav.map((item) => {
                const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
                return (
                  <SidebarMenuItem key={item.href}>
                    <SidebarMenuButton asChild isActive={active} className="h-9 px-3 text-muted-foreground hover:bg-muted hover:text-foreground data-[active=true]:bg-sidebar-accent data-[active=true]:text-sidebar-accent-foreground data-[active=true]:font-semibold">
                      <Link href={item.href}>
                        <item.icon />
                        <span>{item.label}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="px-4 py-3">
        <p className="text-xs text-muted-foreground">데모 버전 · 가상 데이터</p>
      </SidebarFooter>
    </>
  );

  // 휴대폰(768px 미만): ☰ 버튼으로 여는 서랍. PC: 지금처럼 항상 펼친 사이드바
  if (isMobile) return <Sidebar collapsible="offcanvas">{body}</Sidebar>;
  return (
    <Sidebar collapsible="none" className="sticky top-0 hidden h-svh self-start border-r md:flex">
      {body}
    </Sidebar>
  );
}

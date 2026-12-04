import { SidebarProvider } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { TopBar } from "@/components/layout/top-bar";
import { NotificationsProvider } from "@/lib/notifications/use-notifications";
import { AlertStack } from "@/components/notifications/alert-stack";

export default function OperatorLayout({ children }: LayoutProps<"/">) {
  return (
    <NotificationsProvider scope={{ audience: "operator" }}>
      <SidebarProvider>
        <AppSidebar />
        <div className="flex min-h-svh min-w-0 flex-1 flex-col">
          <TopBar />
          <main className="min-w-0 flex-1 px-4 py-4 md:px-8 md:py-6">{children}</main>
        </div>
      </SidebarProvider>
      <AlertStack />
    </NotificationsProvider>
  );
}

import { DemoClock } from "@/components/layout/demo-controls";
import { RoleSwitch } from "@/components/layout/role-switch";
import { InterpreterShell } from "@/components/interpreter/interpreter-shell";
import { InterpreterProvider } from "@/components/interpreter/interpreter-context";
import { InterpreterPicker } from "@/components/interpreter/interpreter-picker";

export default function InterpreterLayout({ children }: LayoutProps<"/interpreter">) {
  return (
    <InterpreterProvider>
      <div className="flex h-svh flex-col bg-surface">
        {/* 데모용 바: 실제 서비스라면 통역사 휴대폰에는 보이지 않는 영역 */}
        <div className="flex h-12 shrink-0 items-center justify-between gap-3 border-b bg-background px-4 sm:px-6">
          <div className="hidden lg:block">
            <DemoClock />
          </div>
          <InterpreterPicker />
          <RoleSwitch />
        </div>
        <div className="flex min-h-0 flex-1 justify-center sm:items-center sm:py-6">
          <InterpreterShell>{children}</InterpreterShell>
        </div>
      </div>
    </InterpreterProvider>
  );
}

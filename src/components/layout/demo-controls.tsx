"use client";

import * as React from "react";
import { toast } from "sonner";
import { ClockIcon, FastForwardIcon, Loader2Icon, RotateCcwIcon } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { formatDemoTime, formatDuration, useDemoClock } from "@/lib/demo-clock";

const FAST_FORWARD_STEPS = [30, 60, 180, 1440];

/** 현재 데모 시각 표시 */
export function DemoClock({ locale = "ko", compact = false }: { locale?: "ko" | "en"; compact?: boolean }) {
  const { now, ready } = useDemoClock();
  return (
    <div className="flex min-w-0 items-center gap-2" aria-live="polite">
      <ClockIcon className="size-4 shrink-0 text-muted-foreground" />
      <span className={compact ? "sr-only" : "whitespace-nowrap text-[13px] text-muted-foreground"}>{locale === "en" ? "Demo time" : "데모 시각"}</span>
      {ready ? (
        <span className={compact ? "whitespace-nowrap text-sm font-semibold tabular-nums" : "whitespace-nowrap font-semibold tabular-nums"}>{formatDemoTime(now, locale)}</span>
      ) : (
        <Skeleton className="h-4 w-28" />
      )}
    </div>
  );
}

/** 시간 빨리감기 + 데모 데이터 초기화 */
export function DemoControls() {
  const { advance, reset, ready } = useDemoClock();
  const [resetOpen, setResetOpen] = React.useState(false);
  const [busy, setBusy] = React.useState<"advance" | "reset" | null>(null);

  const onAdvance = async (m: number) => {
    setBusy("advance");
    const ok = await advance(m);
    setBusy(null);
    if (ok) toast.success(`${formatDuration(m)} 앞으로 이동했어요`);
    else toast.error("시간을 이동하지 못했어요. 다시 시도해 주세요");
  };

  const onReset = async () => {
    setBusy("reset");
    const ok = await reset();
    setBusy(null);
    setResetOpen(false);
    if (ok) toast.success("데모 데이터를 처음 상태로 되돌렸어요");
    else toast.error("초기화하지 못했어요. 다시 시도해 주세요");
  };

  return (
    <div className="flex items-center gap-2">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" disabled={!ready || busy !== null}>
            <FastForwardIcon />
            빨리감기
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-40">
          <DropdownMenuLabel className="text-xs text-muted-foreground">데모 시각을 앞으로</DropdownMenuLabel>
          {FAST_FORWARD_STEPS.map((m) => (
            <DropdownMenuItem
              key={m}
              onSelect={() => onAdvance(m)}
            >
              {formatDuration(m)}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={resetOpen} onOpenChange={(open) => busy !== "reset" && setResetOpen(open)}>
        <DialogTrigger asChild>
          <Button variant="ghost" size="sm" className="text-muted-foreground" disabled={!ready || busy !== null}>
            <RotateCcwIcon />
            초기화
          </Button>
        </DialogTrigger>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>데모 데이터를 초기화할까요?</DialogTitle>
            <DialogDescription>
              요청·배정·이슈와 데모 시각(11월 5일 09:00)이 모두 처음 상태로 돌아가요. 이 화면을 보는 모든 사람에게
              적용돼요.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline" disabled={busy === "reset"}>
                취소
              </Button>
            </DialogClose>
            <Button onClick={onReset} disabled={busy === "reset"}>
              {busy === "reset" && <Loader2Icon className="animate-spin" />}
              {busy === "reset" ? "초기화 중" : "초기화"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

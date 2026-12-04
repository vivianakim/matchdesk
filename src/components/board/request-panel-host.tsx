"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { selectRequest, useClearRequestOnLeave, useSelectedRequest } from "@/lib/board/selection";
import { setInterpreterPersona } from "@/lib/interpreter-persona";
import type { BoardRequest } from "@/lib/board/use-board";
import { RequestPanel } from "./request-panel";

/**
 * 옆 패널 + 배정 후 "통역사 화면에서 확인할까요?" 팝업 (칸반·타임라인 공용).
 * 어느 화면에서든 selectRequest(id)로 열려요.
 */
export function RequestPanelHost({ requests, now }: { requests: BoardRequest[] | null; now: number }) {
  const selectedId = useSelectedRequest();
  const [justAssigned, setJustAssigned] = React.useState<{ id: string; name: string; message?: string } | null>(null);
  const router = useRouter();
  const selected = requests?.find((r) => r.id === selectedId) ?? null;

  // 화면을 떠나면 열려 있던 패널 선택을 비움 (다시 돌아왔을 때 저절로 열리지 않게)
  useClearRequestOnLeave();

  return (
    <>
      <RequestPanel
        request={selected}
        now={now}
        onClose={() => selectRequest(null)}
        onAssigned={(interpreter) => {
          // 통역사 화면의 "현재 통역사"를 방금 배정한 사람으로
          setInterpreterPersona(interpreter.id);
          selectRequest(null);
          setJustAssigned(interpreter);
        }}
      />

      <Dialog open={!!justAssigned} onOpenChange={(open) => !open && setJustAssigned(null)}>
        <DialogContent className="sm:max-w-sm" showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>{justAssigned?.name}님 화면에서 확인할까요?</DialogTitle>
            <DialogDescription>{justAssigned?.message ?? "통역사 화면에서 이 배정 요청을 수락하거나 거절할 수 있어요."}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setJustAssigned(null)}>
              아니오
            </Button>
            <Button
              onClick={() => {
                setJustAssigned(null);
                router.push("/interpreter/requests");
              }}
            >
              예
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

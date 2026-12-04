"use client";

import * as React from "react";
import { Loader2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useDemoClock } from "@/lib/demo-clock";
import { getBrowserSupabase } from "@/lib/supabase/browser";
import { LANGUAGE_NAMES } from "@/lib/db/taxonomy";
import type { Language } from "@/lib/db/types";
import { parseKstInput, toKstInput } from "@/lib/requests/logic";
import type { AudienceKind } from "@/lib/changes/logic";
import type { ChangeMeta } from "@/app/actions/changes";

const LANGUAGES = Object.keys(LANGUAGE_NAMES) as Language[];

/**
 * 변경 등록 창: 문서를 고쳐 저장할 때마다 이유, 시행 시각, 통역사 알림을 함께 남겨요.
 * 직접 수정(정책 변경)과 개선 후보 반영(현장 데이터)에서 같이 써요.
 */
export function ChangeDialog({
  open,
  what,
  defaultNotify,
  defaultReason = "",
  busy,
  onCancel,
  onSubmit,
}: {
  open: boolean;
  /** 무엇을 바꾸는지 (예: "운영자 매뉴얼 · 지각·도착 지연") */
  what: string;
  defaultNotify: boolean;
  defaultReason?: string;
  busy: boolean;
  onCancel: () => void;
  onSubmit: (meta: ChangeMeta) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && !busy && onCancel()}>
      <DialogContent className="sm:max-w-lg">
        {open && <ChangeForm what={what} defaultNotify={defaultNotify} defaultReason={defaultReason} busy={busy} onCancel={onCancel} onSubmit={onSubmit} />}
      </DialogContent>
    </Dialog>
  );
}

function ChangeForm({
  what,
  defaultNotify,
  defaultReason,
  busy,
  onCancel,
  onSubmit,
}: {
  what: string;
  defaultNotify: boolean;
  defaultReason: string;
  busy: boolean;
  onCancel: () => void;
  onSubmit: (meta: ChangeMeta) => void;
}) {
  const { now } = useDemoClock();
  const [reason, setReason] = React.useState(defaultReason);
  const [effective, setEffective] = React.useState(() => toKstInput(now));
  const [notify, setNotify] = React.useState(defaultNotify);
  const [audienceKind, setAudienceKind] = React.useState<AudienceKind>("all");
  const [language, setLanguage] = React.useState<Language>("en");
  const [hospital, setHospital] = React.useState<string>("");
  const [summary, setSummary] = React.useState("");
  const [problem, setProblem] = React.useState<string | null>(null);
  const hospitals = useHospitals(notify && audienceKind === "hospital");

  const submit = () => {
    const effectiveAt = parseKstInput(effective);
    if (!reason.trim()) return setProblem("변경 이유를 적어 주세요");
    if (effectiveAt === null) return setProblem("시행 시각을 골라 주세요");
    if (notify && audienceKind === "hospital" && !hospital) return setProblem("병원을 골라 주세요");
    setProblem(null);
    onSubmit({
      reason: reason.trim(),
      summary: summary.trim(),
      effectiveAt,
      notify,
      audienceKind,
      audienceValue: audienceKind === "language" ? language : audienceKind === "hospital" ? hospital : null,
    });
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>변경 등록</DialogTitle>
        <DialogDescription>{what} · 왜 바꾸는지 남기고, 필요하면 통역사에게 알려요.</DialogDescription>
      </DialogHeader>

      <div className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="change-reason" className="text-xs font-semibold text-muted-foreground">
            변경 이유 (필수)
          </label>
          <Textarea id="change-reason" rows={2} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="예: 직전 거절로 미배정이 생기는 일이 반복돼서" />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="change-effective" className="text-xs font-semibold text-muted-foreground">
            시행 시각 (데모 시각 기준)
          </label>
          <Input id="change-effective" type="datetime-local" step={1800} value={effective} onChange={(e) => setEffective(e.target.value)} />
          <p className="text-xs text-muted-foreground">문서는 저장하는 즉시 바뀌어요. 시행 시각은 공지에 함께 보여줘요.</p>
        </div>

        <label className="flex items-center gap-2 text-[13px] font-semibold">
          <input id="change-notify" type="checkbox" className="size-4 accent-[var(--primary)]" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
          통역사에게 알림
        </label>

        {notify && (
          <div className="space-y-3 rounded-lg bg-surface p-3">
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-muted-foreground">알림 대상</p>
              <div className="flex flex-wrap gap-2">
                <Select value={audienceKind} onValueChange={(v) => setAudienceKind(v as AudienceKind)}>
                  <SelectTrigger aria-label="알림 대상" className="w-44 bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">전체 통역사</SelectItem>
                    <SelectItem value="language">특정 언어</SelectItem>
                    <SelectItem value="hospital">특정 병원에 배정 이력</SelectItem>
                  </SelectContent>
                </Select>
                {audienceKind === "language" && (
                  <Select value={language} onValueChange={(v) => setLanguage(v as Language)}>
                    <SelectTrigger aria-label="언어" className="w-36 bg-background">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {LANGUAGES.map((l) => (
                        <SelectItem key={l} value={l}>
                          {LANGUAGE_NAMES[l].ko}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
                {audienceKind === "hospital" && (
                  <Select value={hospital} onValueChange={setHospital}>
                    <SelectTrigger aria-label="병원" className="w-44 bg-background">
                      <SelectValue placeholder="병원 고르기" />
                    </SelectTrigger>
                    <SelectContent>
                      {hospitals.map((h) => (
                        <SelectItem key={h.id} value={h.id}>
                          {h.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="change-summary" className="text-xs font-semibold text-muted-foreground">
                통역사에게 보여줄 한 줄 요약 (비우면 변경 이유를 써요)
              </label>
              <Input id="change-summary" maxLength={100} className="bg-background" value={summary} onChange={(e) => setSummary(e.target.value)} />
            </div>
          </div>
        )}

        {problem && (
          <p role="alert" className="text-xs font-semibold text-urgent">
            {problem}
          </p>
        )}
      </div>

      <DialogFooter>
        <Button variant="outline" disabled={busy} onClick={onCancel}>
          취소
        </Button>
        <Button disabled={busy} onClick={submit}>
          {busy && <Loader2Icon className="animate-spin" />}
          등록하고 저장
        </Button>
      </DialogFooter>
    </>
  );
}

function useHospitals(enabled: boolean) {
  const [list, setList] = React.useState<{ id: string; name: string }[]>([]);
  React.useEffect(() => {
    if (!enabled || list.length > 0) return;
    let cancelled = false;
    getBrowserSupabase()
      .from("hospitals")
      .select("id, name")
      .order("name")
      .then(({ data }) => {
        if (!cancelled && data) setList(data);
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, list.length]);
  return list;
}

"use client";

import * as React from "react";
import { toast } from "sonner";
import { Loader2Icon, PlusIcon, Building2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { getBrowserSupabase } from "@/lib/supabase/browser";
import { useDemoClock } from "@/lib/demo-clock";
import { LANGUAGE_NAMES, SUBCATEGORIES } from "@/lib/db/taxonomy";
import { LANGUAGES, type Language, type SpecialTag } from "@/lib/db/types";
import { DAY, HOUR, kstStartOfDay } from "@/lib/time";
import {
  DEFAULT_NATIONALITY,
  MAX_DURATION,
  MIN_DURATION,
  parseKstInput,
  toKstInput,
  validateNewRequest,
  type RequestCatalog,
} from "@/lib/requests/logic";
import { createManualRequest, createVirtualRequest } from "@/app/actions/requests";

const TAGS: { key: SpecialTag; label: string }[] = [
  { key: "companion", label: "동행인" },
  { key: "recovery_care", label: "회복 케어" },
  { key: "wheelchair", label: "휠체어" },
  { key: "minor", label: "미성년자" },
];

/** 칸반 상단: 병원 온라인 요청(가상) 받기 + 전화 등으로 받은 요청 입력 */
export function NewRequestButtons() {
  const [busy, setBusy] = React.useState(false);
  const [open, setOpen] = React.useState(false);

  return (
    <div className="flex items-center gap-2">
      <Button
        variant="outline"
        size="sm"
        disabled={busy}
        title="병원이 파트너 채널로 통역을 요청한 상황을 흉내 내요"
        onClick={async () => {
          setBusy(true);
          const res = await createVirtualRequest();
          setBusy(false);
          if (res.ok) toast.success("병원 요청을 받았어요");
          else toast.error(res.error);
        }}
      >
        {busy ? <Loader2Icon className="animate-spin" /> : <Building2Icon />}
        병원 요청 받기 (가상)
      </Button>
      <Button size="sm" onClick={() => setOpen(true)}>
        <PlusIcon />
        요청 입력
      </Button>
      {open && <ManualRequestDialog onClose={() => setOpen(false)} />}
    </div>
  );
}

function useCatalog() {
  const [catalog, setCatalog] = React.useState<RequestCatalog | null>(null);
  React.useEffect(() => {
    const db = getBrowserSupabase();
    let cancelled = false;
    Promise.all([
      db.from("hospitals").select("id, name").order("name"),
      db.from("hospital_subcategories").select("hospital_id, subcategory_id"),
      db.from("procedure_types").select("id, name, subcategory_id, default_minutes").order("name"),
    ]).then(([h, o, p]) => {
      if (cancelled || !h.data || !o.data || !p.data) return;
      setCatalog({ hospitals: h.data, offered: o.data, procedures: p.data } as RequestCatalog);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return catalog;
}

function ManualRequestDialog({ onClose }: { onClose: () => void }) {
  const { now } = useDemoClock();
  const catalog = useCatalog();
  const [hospitalId, setHospitalId] = React.useState("");
  const [procedureId, setProcedureId] = React.useState("");
  // 기본값: 데모 시각 다음 날 14:00
  const [startsAt, setStartsAt] = React.useState(() => toKstInput(kstStartOfDay(now) + DAY + 14 * HOUR));
  const [duration, setDuration] = React.useState(60);
  const [language, setLanguage] = React.useState<Language>("ja");
  const [nationality, setNationality] = React.useState(DEFAULT_NATIONALITY.ja);
  const [firstVisit, setFirstVisit] = React.useState(false);
  const [tags, setTags] = React.useState<SpecialTag[]>([]);
  const [notes, setNotes] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  const procedures = React.useMemo(() => {
    if (!catalog || !hospitalId) return [];
    const subs = new Set(catalog.offered.filter((o) => o.hospital_id === hospitalId).map((o) => o.subcategory_id));
    return catalog.procedures.filter((p) => subs.has(p.subcategory_id));
  }, [catalog, hospitalId]);

  const startMs = parseKstInput(startsAt);
  const problem = validateNewRequest(
    { hospitalId, procedureTypeId: procedureId, startsAt: startMs, durationMinutes: duration, patientNationality: nationality },
    now
  );

  return (
    <Dialog open onOpenChange={(o) => !o && !saving && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>요청 입력</DialogTitle>
          <DialogDescription>병원에서 전화·채널톡으로 받은 요청을 등록해요. 요청 경로는 운영자 입력으로 기록돼요.</DialogDescription>
        </DialogHeader>

        <div className="grid max-h-[60svh] grid-cols-2 gap-3 overflow-y-auto p-0.5">
          <FieldBox label="병원">
            <Select
              value={hospitalId}
              onValueChange={(v) => {
                setHospitalId(v);
                setProcedureId("");
              }}
            >
              <SelectTrigger className="w-full" aria-label="병원">
                <SelectValue placeholder={catalog ? "병원 선택" : "불러오는 중"} />
              </SelectTrigger>
              <SelectContent position="popper" className="max-h-64">
                {catalog?.hospitals.map((h) => (
                  <SelectItem key={h.id} value={h.id}>
                    {h.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FieldBox>

          <FieldBox label="시술">
            <Select
              value={procedureId}
              disabled={!hospitalId}
              onValueChange={(v) => {
                setProcedureId(v);
                const p = catalog?.procedures.find((x) => x.id === v);
                if (p) setDuration(p.default_minutes);
              }}
            >
              <SelectTrigger className="w-full" aria-label="시술">
                <SelectValue placeholder={hospitalId ? "시술 선택" : "병원을 먼저 골라 주세요"} />
              </SelectTrigger>
              <SelectContent position="popper" className="max-h-64">
                {procedures.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                    <span className="text-xs text-muted-foreground">{SUBCATEGORIES[p.subcategory_id].ko}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FieldBox>

          <FieldBox label="시작 일시 (서울)" htmlFor="new-start">
            <Input id="new-start" type="datetime-local" value={startsAt} step={1800} onChange={(e) => setStartsAt(e.target.value)} />
          </FieldBox>

          <FieldBox label="예상 소요 (분)" htmlFor="new-duration">
            <Input
              id="new-duration"
              type="number"
              min={MIN_DURATION}
              max={MAX_DURATION}
              value={duration}
              onChange={(e) => setDuration(Math.round(Number(e.target.value)))}
            />
          </FieldBox>

          <FieldBox label="언어">
            <Select
              value={language}
              onValueChange={(v) => {
                const next = v as Language;
                // 국적을 직접 바꾸지 않았으면 언어에 맞춰 따라감
                if (nationality === DEFAULT_NATIONALITY[language]) setNationality(DEFAULT_NATIONALITY[next]);
                setLanguage(next);
              }}
            >
              <SelectTrigger className="w-full" aria-label="언어">
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper">
                {LANGUAGES.map((l) => (
                  <SelectItem key={l} value={l}>
                    {LANGUAGE_NAMES[l].ko}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FieldBox>

          <FieldBox label="환자 국적 (영문 두 글자)" htmlFor="new-nationality">
            <Input
              id="new-nationality"
              value={nationality}
              maxLength={2}
              onChange={(e) => setNationality(e.target.value.toUpperCase())}
            />
          </FieldBox>

          <div className="col-span-2 space-y-1.5">
            <p className="text-xs text-muted-foreground">특이사항</p>
            <div className="flex flex-wrap gap-1.5">
              <Toggle on={firstVisit} onClick={() => setFirstVisit((v) => !v)}>
                첫 방문 환자
              </Toggle>
              {TAGS.map((t) => (
                <Toggle
                  key={t.key}
                  on={tags.includes(t.key)}
                  onClick={() => setTags((prev) => (prev.includes(t.key) ? prev.filter((x) => x !== t.key) : [...prev, t.key]))}
                >
                  {t.label}
                </Toggle>
              ))}
            </div>
          </div>

          <div className="col-span-2">
            <FieldBox label="메모" htmlFor="new-notes">
              <Textarea id="new-notes" rows={2} maxLength={200} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </FieldBox>
          </div>
        </div>

        {/* 고를 칸이 남은 동안은 조용히, 값이 틀렸을 때만 안내 */}
        {problem && hospitalId && procedureId && <p className="text-[13px] text-urgent">{problem}</p>}

        <DialogFooter>
          <Button variant="outline" disabled={saving} onClick={onClose}>
            취소
          </Button>
          <Button
            disabled={!!problem || saving}
            onClick={async () => {
              if (startMs === null) return;
              setSaving(true);
              const res = await createManualRequest({
                hospitalId,
                procedureTypeId: procedureId,
                startsAt: startMs,
                durationMinutes: duration,
                language,
                patientNationality: nationality,
                isFirstVisit: firstVisit,
                specialTags: tags,
                notes,
              });
              setSaving(false);
              if (res.ok) {
                toast.success("요청을 등록했어요");
                onClose();
              } else {
                toast.error(res.error);
              }
            }}
          >
            {saving && <Loader2Icon className="animate-spin" />}
            등록
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function FieldBox({ label, htmlFor, children }: { label: string; htmlFor?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor} className="text-xs font-normal text-muted-foreground">
        {label}
      </Label>
      {children}
    </div>
  );
}

function Toggle({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "rounded-md border px-2 py-1 text-xs transition-colors",
        on ? "border-primary bg-primary-soft font-semibold text-primary-hover" : "hover:bg-surface"
      )}
    >
      {children}
    </button>
  );
}

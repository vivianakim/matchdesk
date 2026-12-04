"use client";

import * as React from "react";
import { toast } from "sonner";
import { Loader2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Slider } from "@/components/ui/slider";
import { cn } from "@/lib/utils";
import { getBrowserSupabase } from "@/lib/supabase/browser";
import { saveSettings } from "@/app/actions/settings";
import {
  DEFAULT_SETTINGS,
  WEIGHT_ITEMS,
  validateAlerts,
  validateGradeRatios,
  validateWeights,
  weightSum,
  type AppSettings,
} from "@/lib/settings/settings";
import type { MatchingWeights } from "@/lib/matching/types";
import type { Grade } from "@/lib/db/types";
import { GRADE_CRITERIA } from "@/lib/interpreters/grades";
import { COMPENSATION_ITEMS, validateCompensationRatios, type CompensationRatios } from "@/lib/requests/cancel";

type Row = {
  weights: MatchingWeights;
  unassigned_hours: number[];
  checkin_minutes: number;
  grade_ratios: Record<Grade, number> | null;
  compensation_ratios: CompensationRatios | null;
  updated_at: string;
};

/** 저장된 설정. 데모 초기화(시계 변경)하면 다시 불러와요 */
function useSavedSettings() {
  const [saved, setSaved] = React.useState<(AppSettings & { version: string }) | null>(null);

  const apply = React.useCallback((row: Row) => {
    setSaved({
      weights: row.weights,
      unassignedHours: row.unassigned_hours as AppSettings["unassignedHours"],
      checkinMinutes: row.checkin_minutes,
      gradeRatios: row.grade_ratios ?? DEFAULT_SETTINGS.gradeRatios,
      compensationRatios: row.compensation_ratios ?? DEFAULT_SETTINGS.compensationRatios,
      version: row.updated_at,
    });
  }, []);

  React.useEffect(() => {
    const supabase = getBrowserSupabase();
    let cancelled = false;
    const load = () =>
      supabase
        .from("app_settings")
        .select("weights, unassigned_hours, checkin_minutes, grade_ratios, compensation_ratios, updated_at")
        .single()
        .then(({ data }) => {
          if (!cancelled && data) apply(data as Row);
        });
    load();
    const channel = supabase
      .channel("settings")
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "demo_state" }, load)
      .subscribe();
    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [apply]);

  return { saved, setSaved };
}

export function SettingsView() {
  const { saved, setSaved } = useSavedSettings();

  return (
    <div className="max-w-3xl space-y-4 pb-6">
      <div>
        <h1 className="text-xl font-semibold">설정</h1>
        <p className="mt-1 text-[13px] text-muted-foreground">
          운영 정책을 숫자로 조절해요. 데모 초기화를 하면 기본값으로 돌아가요.
        </p>
      </div>

      {!saved ? (
        <>
          <Skeleton className="h-96 rounded-xl" />
          <Skeleton className="h-56 rounded-xl" />
        </>
      ) : (
        <>
          <WeightsForm
            key={`w-${saved.version}`}
            initial={saved.weights}
            onSave={async (weights) => {
              const next = { ...saved, weights };
              const res = await saveSettings({ ...saved, weights });
              if (res.ok) {
                setSaved(next);
                toast.success("가중치를 저장했어요");
              } else toast.error(res.error);
            }}
          />
          <GradeForm
            key={`g-${saved.version}`}
            initial={saved.gradeRatios}
            onSave={async (gradeRatios) => {
              const next = { ...saved, gradeRatios };
              const res = await saveSettings(next);
              if (res.ok) {
                setSaved(next);
                toast.success("등급 비율을 저장했어요");
              } else toast.error(res.error);
            }}
          />
          <CompensationForm
            key={`c-${saved.version}`}
            initial={saved.compensationRatios}
            onSave={async (compensationRatios) => {
              const next = { ...saved, compensationRatios };
              const res = await saveSettings(next);
              if (res.ok) {
                setSaved(next);
                toast.success("보전 비율을 저장했어요");
              } else toast.error(res.error);
            }}
          />
          <AlertsForm
            key={`a-${saved.version}`}
            initial={saved}
            onSave={async (unassignedHours, checkinMinutes) => {
              const next = { ...saved, unassignedHours, checkinMinutes };
              const res = await saveSettings({ ...saved, unassignedHours, checkinMinutes });
              if (res.ok) {
                setSaved(next);
                toast.success("알림 기준을 저장했어요");
              } else toast.error(res.error);
            }}
          />
        </>
      )}
    </div>
  );
}

function WeightsForm({ initial, onSave }: { initial: MatchingWeights; onSave: (w: MatchingWeights) => Promise<void> }) {
  const [w, setW] = React.useState(initial);
  const [saving, setSaving] = React.useState(false);
  const sum = weightSum(w);
  const problem = validateWeights(w);
  const dirty = WEIGHT_ITEMS.some(({ key }) => w[key] !== initial[key]);
  const isDefault = WEIGHT_ITEMS.every(({ key }) => w[key] === DEFAULT_SETTINGS.weights[key]);

  return (
    <section aria-label="매칭 가중치" className="rounded-xl border p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">매칭 가중치</h2>
          <p className="text-xs text-muted-foreground">합계 100점. 저장하면 후보 추천에 바로 반영돼요.</p>
        </div>
        <p className={cn("rounded-md px-2 py-1 text-[13px] font-semibold tabular-nums", sum === 100 ? "bg-primary-soft text-primary-hover" : "bg-urgent-soft text-urgent")}>
          합계 {sum}
          {sum !== 100 && ` (${sum > 100 ? `${sum - 100} 줄여 주세요` : `${100 - sum} 더 넣어 주세요`})`}
        </p>
      </div>

      <ul className="mt-4 space-y-4">
        {WEIGHT_ITEMS.map(({ key, label, hint }) => (
          <li key={key} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1">
            <div>
              <p className="text-[13px] font-semibold">{label}</p>
              <p className="text-xs text-muted-foreground">{hint}</p>
            </div>
            <Input
              type="number"
              min={0}
              max={100}
              aria-label={`${label} 가중치`}
              value={w[key]}
              onChange={(e) => setW((prev) => ({ ...prev, [key]: e.target.value === "" ? 0 : Math.round(Number(e.target.value)) }))}
              className="w-16 text-right tabular-nums"
            />
            <Slider
              className="col-span-2"
              aria-label={`${label} 가중치 슬라이더`}
              min={0}
              max={50}
              step={1}
              value={[Math.min(50, w[key])]}
              onValueChange={([v]) => setW((prev) => ({ ...prev, [key]: v }))}
            />
          </li>
        ))}
      </ul>

      <div className="mt-5 flex items-center justify-end gap-2">
        <Button variant="ghost" disabled={isDefault || saving} onClick={() => setW(DEFAULT_SETTINGS.weights)}>
          기본값으로
        </Button>
        <Button
          disabled={!dirty || !!problem || saving}
          onClick={async () => {
            setSaving(true);
            await onSave(w);
            setSaving(false);
          }}
        >
          {saving && <Loader2Icon className="animate-spin" />}
          가중치 저장
        </Button>
      </div>
    </section>
  );
}

/** 숙련도 점수 = 숙련도 가중치 × 등급 비율. 등급 기준(가정)은 운영자 매뉴얼에 */
function GradeForm({ initial, onSave }: { initial: Record<Grade, number>; onSave: (g: Record<Grade, number>) => Promise<void> }) {
  const [g, setG] = React.useState(initial);
  const [saving, setSaving] = React.useState(false);
  const problem = validateGradeRatios(g);
  const grades = GRADE_CRITERIA.map((c) => c.grade);
  const dirty = grades.some((k) => g[k] !== initial[k]);
  const isDefault = grades.every((k) => g[k] === DEFAULT_SETTINGS.gradeRatios[k]);

  return (
    <section aria-label="등급별 숙련도 비율" className="rounded-xl border p-5">
      <h2 className="font-semibold">등급별 숙련도 비율</h2>
      <p className="text-xs text-muted-foreground">
        숙련도 점수 = 숙련도 가중치 × 등급 비율. 예: 가중치 15, A 75% → 11.3점. 등급 기준(가정)은 운영자 매뉴얼에 있어요.
      </p>
      <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {GRADE_CRITERIA.map((c) => (
          <li key={c.grade} className="rounded-lg bg-surface p-3">
            <label className="flex items-center justify-between gap-2 text-[13px] font-semibold">
              {c.grade}등급
              <span className="flex items-center gap-1">
                <Input
                  type="number"
                  min={0}
                  max={100}
                  aria-label={`${c.grade}등급 비율`}
                  value={g[c.grade]}
                  onChange={(e) => setG((prev) => ({ ...prev, [c.grade]: e.target.value === "" ? 0 : Math.round(Number(e.target.value)) }))}
                  className="h-8 w-16 bg-background text-right tabular-nums"
                />
                %
              </span>
            </label>
            <p className="mt-1.5 text-[11px] leading-4 text-muted-foreground">{c.scope.ko}</p>
          </li>
        ))}
      </ul>
      {problem && <p className="mt-2 text-xs text-urgent">{problem}</p>}
      <div className="mt-5 flex items-center justify-end gap-2">
        <Button variant="ghost" disabled={isDefault || saving} onClick={() => setG(DEFAULT_SETTINGS.gradeRatios)}>
          기본값으로
        </Button>
        <Button
          disabled={!dirty || !!problem || saving}
          onClick={async () => {
            setSaving(true);
            await onSave(g);
            setSaving(false);
          }}
        >
          {saving && <Loader2Icon className="animate-spin" />}
          등급 비율 저장
        </Button>
      </div>
    </section>
  );
}

/** 병원 취소·환자 노쇼 통역비 보전 비율. 원칙(요청한 병원이 책임, 가까울수록 많이)은 고정이고 비율만 조절해요 */
function CompensationForm({ initial, onSave }: { initial: CompensationRatios; onSave: (c: CompensationRatios) => Promise<void> }) {
  const [c, setC] = React.useState(initial);
  const [saving, setSaving] = React.useState(false);
  const problem = validateCompensationRatios(c);
  const dirty = COMPENSATION_ITEMS.some(({ key }) => c[key] !== initial[key]);
  const isDefault = COMPENSATION_ITEMS.every(({ key }) => c[key] === DEFAULT_SETTINGS.compensationRatios[key]);

  return (
    <section aria-label="통역비 보전 비율" className="rounded-xl border p-5">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-semibold">통역비 보전 비율</h2>
        <span className="rounded-md bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">기본값은 가정</span>
      </div>
      <p className="text-xs text-muted-foreground">
        요청한 병원이 취소·노쇼 비용을 책임지고, 시작이 가까울수록 많이 보전해요. 확정된 통역사가 없으면 0%예요. 저장하면 다음 처리부터 적용돼요.
      </p>
      <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {COMPENSATION_ITEMS.map(({ key, label, hint }) => (
          <li key={key} className="rounded-lg bg-surface p-3">
            <label className="block text-[13px] font-semibold">
              {label}
              <span className="mt-1.5 flex items-center gap-1">
                <Input
                  type="number"
                  min={0}
                  max={100}
                  aria-label={`${label} 보전 비율`}
                  value={c[key]}
                  onChange={(e) => setC((prev) => ({ ...prev, [key]: e.target.value === "" ? 0 : Math.round(Number(e.target.value)) }))}
                  className="h-8 w-16 bg-background text-right tabular-nums"
                />
                %
              </span>
            </label>
            <p className="mt-1.5 text-[11px] leading-4 text-muted-foreground">{hint}</p>
          </li>
        ))}
      </ul>
      {problem && <p className="mt-2 text-xs text-urgent">{problem}</p>}
      <div className="mt-5 flex items-center justify-end gap-2">
        <Button variant="ghost" disabled={isDefault || saving} onClick={() => setC(DEFAULT_SETTINGS.compensationRatios)}>
          기본값으로
        </Button>
        <Button
          disabled={!dirty || !!problem || saving}
          onClick={async () => {
            setSaving(true);
            await onSave(c);
            setSaving(false);
          }}
        >
          {saving && <Loader2Icon className="animate-spin" />}
          보전 비율 저장
        </Button>
      </div>
    </section>
  );
}

function AlertsForm({
  initial,
  onSave,
}: {
  initial: AppSettings;
  onSave: (hours: AppSettings["unassignedHours"], minutes: number) => Promise<void>;
}) {
  const [hours, setHours] = React.useState(initial.unassignedHours);
  const [minutes, setMinutes] = React.useState(initial.checkinMinutes);
  const [saving, setSaving] = React.useState(false);
  const problem = validateAlerts(hours, minutes);
  const dirty = hours.some((h, i) => h !== initial.unassignedHours[i]) || minutes !== initial.checkinMinutes;
  const isDefault = hours.every((h, i) => h === DEFAULT_SETTINGS.unassignedHours[i]) && minutes === DEFAULT_SETTINGS.checkinMinutes;

  const stages = [
    { label: "1단계", hint: "경고 알림" },
    { label: "2단계", hint: "오류 알림" },
    { label: "3단계", hint: "오류 알림" },
  ];

  return (
    <section aria-label="알림 기준" className="rounded-xl border p-5">
      <h2 className="font-semibold">알림 기준</h2>
      <p className="text-xs text-muted-foreground">
        다음 빨리감기부터 새 기준으로 알림이 만들어져요. 이미 보낸 알림은 그대로예요. 칸반의 긴급도 색(24·72시간)은 바뀌지 않아요.
      </p>

      <div className="mt-4">
        <p className="text-[13px] font-semibold">미배정 알림</p>
        <p className="text-xs text-muted-foreground">시술까지 이 시간이 남았는데 미배정이면 단계별로 한 번씩 알려요.</p>
        <div className="mt-2 grid gap-3 sm:grid-cols-3">
          {stages.map((s, i) => (
            <label key={s.label} className="rounded-lg border p-3">
              <span className="text-[13px]">{s.label}</span>
              <span className="ml-1.5 text-xs text-muted-foreground">{s.hint}</span>
              <span className="mt-1.5 flex items-center gap-2">
                <Input
                  type="number"
                  min={1}
                  max={336}
                  aria-label={`미배정 알림 ${s.label} 시간`}
                  value={hours[i]}
                  onChange={(e) => {
                    const next = [...hours] as AppSettings["unassignedHours"];
                    next[i] = e.target.value === "" ? 0 : Math.round(Number(e.target.value));
                    setHours(next);
                  }}
                  className="w-20 text-right tabular-nums"
                />
                <span className="text-[13px] text-muted-foreground">시간 전</span>
              </span>
            </label>
          ))}
        </div>
      </div>

      <div className="mt-4">
        <label>
          <span className="block text-[13px] font-semibold">체크인 누락 알림</span>
          <span className="block text-xs text-muted-foreground">확정된 통역인데 시작 전 이 시간까지 체크인이 없으면 오류 알림과 이슈를 만들어요.</span>
          <span className="mt-2 flex items-center gap-2">
            <Input
              type="number"
              min={5}
              max={180}
              aria-label="체크인 누락 기준 분"
              value={minutes}
              onChange={(e) => setMinutes(e.target.value === "" ? 0 : Math.round(Number(e.target.value)))}
              className="w-20 text-right tabular-nums"
            />
            <span className="text-[13px] text-muted-foreground">분 전</span>
          </span>
        </label>
      </div>

      {problem && dirty && <p className="mt-3 text-[13px] text-urgent">{problem}</p>}

      <div className="mt-5 flex items-center justify-end gap-2">
        <Button
          variant="ghost"
          disabled={isDefault || saving}
          onClick={() => {
            setHours(DEFAULT_SETTINGS.unassignedHours);
            setMinutes(DEFAULT_SETTINGS.checkinMinutes);
          }}
        >
          기본값으로
        </Button>
        <Button
          disabled={!dirty || !!problem || saving}
          onClick={async () => {
            setSaving(true);
            await onSave(hours, minutes);
            setSaving(false);
          }}
        >
          {saving && <Loader2Icon className="animate-spin" />}
          알림 기준 저장
        </Button>
      </div>
    </section>
  );
}

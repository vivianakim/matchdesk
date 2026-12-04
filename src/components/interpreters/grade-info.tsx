"use client";

import { InfoIcon } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { Grade } from "@/lib/db/types";
import { GRADE_CRITERIA_BY_GRADE } from "@/lib/interpreters/grades";

/** "영어 S등급" 옆 ⓘ: 그 등급 기준(가정)과 숙련도 점수 계산 */
export function GradeInfo({
  grade,
  points,
  weight,
  locale = "ko",
}: {
  grade: Grade;
  /** 숙련도 점수 (있으면 계산식을 보여 줘요) */
  points?: number;
  weight?: number;
  locale?: "ko" | "en";
}) {
  const c = GRADE_CRITERIA_BY_GRADE[grade];
  const en = locale === "en";
  const rows = [
    { label: en ? "Language" : "언어 실력", value: c.language[locale] },
    { label: en ? "Training" : "자격·교육", value: c.training[locale] },
    { label: en ? "Experience" : "현장 경험", value: c.experience[locale] },
    { label: en ? "Can take" : "맡을 수 있는 일", value: c.scope[locale] },
  ];
  return (
    <Popover>
      <PopoverTrigger
        className="inline-flex size-5 items-center justify-center rounded-full align-middle text-muted-foreground hover:text-foreground"
        aria-label={en ? `What grade ${grade} means` : `${grade}등급 기준`}
        onClick={(e) => e.stopPropagation()}
      >
        <InfoIcon className="size-3.5" />
      </PopoverTrigger>
      <PopoverContent className="w-72 text-[13px]" align="start">
        <p className="font-semibold">
          {en ? `Grade ${grade} (assumed)` : `${grade}등급 기준 (가정)`}
        </p>
        <dl className="mt-2 space-y-1.5">
          {rows.map((r) => (
            <div key={r.label}>
              <dt className="text-[11px] text-muted-foreground">{r.label}</dt>
              <dd className="leading-5">{r.value}</dd>
            </div>
          ))}
        </dl>
        {points !== undefined && weight !== undefined && (
          <p className="mt-2 rounded-md bg-surface px-2 py-1 text-xs">
            숙련도 {points}/{weight} = 가중치 {weight}점 × {grade}등급 비율
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
}

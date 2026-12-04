"use client";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useInterpreter } from "./interpreter-context";

const LANG_SHORT = { en: "EN", ja: "JA", zh: "ZH", th: "TH" } as const;

/** 데모 바: 어떤 통역사의 화면을 볼지 (로그인 대신) */
export function InterpreterPicker() {
  const { options, current, setCurrent } = useInterpreter();

  return (
    <div className="flex items-center gap-2">
      <span className="hidden text-[13px] text-muted-foreground sm:inline">통역사 보기</span>
      <Select value={current?.id ?? ""} onValueChange={setCurrent} disabled={!options}>
        <SelectTrigger size="sm" className="w-44" aria-label="통역사 선택">
          <SelectValue placeholder="통역사 선택" />
        </SelectTrigger>
        <SelectContent position="popper" className="max-h-80">
          {options?.map((o) => (
            <SelectItem key={o.id} value={o.id}>
              {o.name}
              <span className="text-xs text-muted-foreground">
                {o.languages.map((l) => `${LANG_SHORT[l.language]} ${l.grade}`).join(" · ")}
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

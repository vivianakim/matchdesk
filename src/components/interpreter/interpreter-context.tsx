"use client";

import * as React from "react";
import { useInterpreterPersona } from "@/lib/interpreter-persona";
import {
  useInterpreterOptions,
  useMyAssignments,
  type InterpreterOption,
  type MyAssignment,
} from "@/lib/interpreter/use-interpreter-data";

type InterpreterContextValue = {
  options: InterpreterOption[] | null;
  /** 현재 통역사 (선택 안 했거나 목록에 없으면 null) */
  current: InterpreterOption | null;
  setCurrent: (id: string) => void;
  assignments: MyAssignment[] | null;
  loading: boolean;
};

const InterpreterContext = React.createContext<InterpreterContextValue | null>(null);

/** 통역사 화면 공통 상태: 현재 통역사와 그 사람의 배정 (탭을 옮겨도 다시 불러오지 않음) */
export function InterpreterProvider({ children }: { children: React.ReactNode }) {
  const { interpreterId, setInterpreterId } = useInterpreterPersona();
  const options = useInterpreterOptions();
  const current = options?.find((o) => o.id === interpreterId) ?? null;
  const { items, loading } = useMyAssignments(current?.id ?? null);

  const value = React.useMemo<InterpreterContextValue>(
    () => ({ options, current, setCurrent: setInterpreterId, assignments: items, loading: !options || loading }),
    [options, current, setInterpreterId, items, loading]
  );
  return <InterpreterContext.Provider value={value}>{children}</InterpreterContext.Provider>;
}

export function useInterpreter() {
  const ctx = React.useContext(InterpreterContext);
  if (!ctx) throw new Error("useInterpreter must be used within InterpreterProvider");
  return ctx;
}

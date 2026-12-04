"use client";

import * as React from "react";

/**
 * 통역사 화면의 "현재 통역사" (로그인 대신).
 * - 운영자가 배정하면 방금 배정한 통역사로 바뀌어요.
 * - 통역사 화면 위쪽에서 다른 사람으로 바꿀 수 있어요.
 * - 이 브라우저에만 기억해요.
 */
const STORAGE_KEY = "matchdesk.interpreterId";
const listeners = new Set<() => void>();
let memory: string | null | undefined;

function read(): string | null {
  if (memory !== undefined) return memory;
  try {
    memory = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    memory = null;
  }
  return memory;
}

export function setInterpreterPersona(id: string | null) {
  memory = id;
  try {
    if (id) window.localStorage.setItem(STORAGE_KEY, id);
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // 저장이 막힌 환경이면 이번 화면에서만 유지
  }
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  // 다른 탭에서 바꾸면(운영자 탭에서 배정) 이 탭도 따라감
  const onStorage = (e: StorageEvent) => {
    if (e.key !== STORAGE_KEY) return;
    memory = e.newValue;
    cb();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

export function useInterpreterPersona() {
  const interpreterId = React.useSyncExternalStore(subscribe, read, () => null);
  return { interpreterId, setInterpreterId: setInterpreterPersona };
}

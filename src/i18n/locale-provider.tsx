"use client";

import * as React from "react";
import { ko, type Dictionary } from "./dictionaries/ko";
import { en } from "./dictionaries/en";

export type Locale = "ko" | "en";

const dictionaries: Record<Locale, Dictionary> = { ko, en };
const STORAGE_KEY = "matchdesk.locale";

// 선택한 언어는 이 브라우저에만 기억해요(다른 사람·기기와 공유하지 않음).
const listeners = new Set<() => void>();

function readLocale(): Locale {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "en" ? "en" : "ko";
  } catch {
    return "ko";
  }
}

function writeLocale(locale: Locale) {
  try {
    window.localStorage.setItem(STORAGE_KEY, locale);
  } catch {
    // 저장이 막힌 환경이면 이번 화면에서만 바뀜
  }
  memoryLocale = locale;
  listeners.forEach((l) => l());
}

let memoryLocale: Locale | null = null;

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function useLocale() {
  const locale = React.useSyncExternalStore<Locale>(
    subscribe,
    () => memoryLocale ?? readLocale(),
    () => "ko"
  );
  return { locale, setLocale: writeLocale, t: dictionaries[locale] };
}

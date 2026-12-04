"use client";

import { createSelectionStore } from "@/lib/selection-store";

/** 칸반에서 옆 패널로 열 요청 */
const store = createSelectionStore();
export const selectRequest = store.select;
export const useSelectedRequest = store.useSelected;
export const useClearRequestOnLeave = store.useClearOnLeave;

"use client";

import { createSelectionStore } from "@/lib/selection-store";

/** 문의·이슈함에서 열 이슈 */
const store = createSelectionStore();
export const selectTicket = store.select;
export const useSelectedTicket = store.useSelected;
export const useClearTicketOnLeave = store.useClearOnLeave;

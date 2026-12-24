"use client";

import { createContext, useContext, type ReactNode } from "react";
import { dayKey } from "./store";

const SessionDateContext = createContext<string | null>(null);

export function SessionDateProvider({ date, children }: { date: string; children: ReactNode }) {
  return <SessionDateContext.Provider value={date}>{children}</SessionDateContext.Provider>;
}

export function useSessionDate() {
  return useContext(SessionDateContext) ?? dayKey();
}

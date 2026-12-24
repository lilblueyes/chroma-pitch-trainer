"use client";

import { useSyncExternalStore } from "react";
import type { Sound } from "./audio";
import type { Step } from "./daily";
import type { Naming } from "./music";

/** Everything the app remembers, kept on this device. */

export type GameId =
  | "ladder"
  | "cold"
  | "recall"
  | "spotlight"
  | "notes"
  | "intervals"
  | "chords"
  | "keys"
  | "sing";

export type Settings = {
  naming: Naming;
  sound: Sound;
  remind: boolean;
  /** "HH:MM", local time. */
  remindAt: string;
  /** Skip gradual unlocking in the ear games. */
  everything: boolean;
  /** Short recall check-ins between sessions, alongside the daily reminder. */
  checkins: boolean;
};

export type LevelRun = { s: number; l: number; acc: number; rt: number; pass: boolean; at: number };
/** One memory check: the day, the pitches in training, the score. */
export type ColdRun = { day: string; s: number; c: number; n: number };

export type Ladder = {
  /** How many pitches are in training, 1–12. */
  stage: number;
  level: number;
  /** Failed attempts in a row at this level. */
  fails: number;
  /** Levels attempted since the last spotlight drill, and that drill's pitch. */
  sinceSpot: number;
  spot?: number;
  /** Consecutive passes of the very last level, and when the third one landed. */
  finalPasses: number;
  /** Progression state survives eviction of old attempts from the bounded log. */
  awaitingMemory?: boolean;
  finalAt?: number;
  mastered?: number;
  log: LevelRun[];
  cold: ColdRun[];
};

export type PitchStat = { n: number; c: number; recent: number[]; rt: number };
export type GameStat = { unlocked: number; recent: number[]; n: number; c: number };

export type Day = {
  /** The daily plan, saved when it starts so it can't shift under you. */
  plan?: Step[];
  /** Steps of the daily plan finished so far. */
  step: number;
  done: boolean;
  secs: number;
  n: number;
  c: number;
  /** A note was played, even if its question was interrupted before an answer. */
  heard?: boolean;
  /** Tally of completed steps in the pinned daily session. */
  sessionN?: number;
  sessionC?: number;
};

export type State = {
  v: 1;
  settings: Settings;
  ladder: Ladder;
  pitch: PitchStat[];
  games: Partial<Record<GameId, GameStat>>;
  days: Record<string, Day>;
};

const KEY = "chroma:v1";
const REMOVED: string[] = ["progressions", "scales"];

const fresh = (): State => ({
  v: 1,
  settings: { naming: "sharp", sound: "piano", remind: false, remindAt: "19:00", everything: false, checkins: true },
  ladder: { stage: 1, level: 0, fails: 0, sinceSpot: 0, finalPasses: 0, log: [], cold: [] },
  pitch: Array.from({ length: 12 }, () => ({ n: 0, c: 0, recent: [], rt: 0 })),
  games: {},
  days: {},
});

let state: State = fresh();
let loaded = false;
let persistenceFailed = false;
const listeners = new Set<() => void>();

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const saved = JSON.parse(raw) as State;
      const base = fresh();
      state = {
        ...base,
        ...saved,
        settings: { ...base.settings, ...saved.settings },
        ladder: { ...base.ladder, ...saved.ladder },
      };
      // A plan pinned before Progressions and Scales went away: swap in place so the step count holds.
      for (const day of Object.values(state.days)) {
        day.plan = day.plan?.map((step) =>
          REMOVED.includes(step.game) ? { game: "notes", count: step.count, name: "Notes" } : step,
        );
      }
    }
  } catch {}
}

export function get(): State {
  load();
  return state;
}

export function update(fn: (s: State) => void): boolean {
  load();
  const next = structuredClone(state);
  fn(next);
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      persistenceFailed = true;
      for (const l of listeners) l();
      return false;
    }
  }
  persistenceFailed = false;
  state = next;
  for (const l of listeners) l();
  return true;
}

export const usePersistenceFailure = () =>
  useSyncExternalStore(subscribe, () => persistenceFailed, () => false);

export const hasPersistenceFailure = () => persistenceFailed;

export function dismissPersistenceFailure() {
  persistenceFailed = false;
  for (const l of listeners) l();
}

export function reset() {
  const settings = get().settings;
  update((s) => Object.assign(s, fresh(), { settings }));
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

const serverState = fresh();

export function useStore<T>(select: (s: State) => T): T {
  return useSyncExternalStore(
    subscribe,
    () => select(get()),
    () => select(serverState),
  );
}

export const useHydrated = () =>
  useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );

/** Local calendar date, "2026-10-27". */
export function dayKey(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function streak(days: Record<string, Day>): number {
  const d = new Date();
  // Today not done yet doesn't break the streak.
  if (!days[dayKey(d)]?.done) d.setDate(d.getDate() - 1);
  let n = 0;
  while (days[dayKey(d)]?.done) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

export function bestStreak(days: Record<string, Day>): number {
  const keys = Object.keys(days)
    .filter((k) => days[k].done)
    .sort();
  let best = 0;
  let run = 0;
  let prev: Date | null = null;
  for (const k of keys) {
    const d = new Date(`${k}T12:00:00`);
    run = prev && Math.round((d.getTime() - prev.getTime()) / 864e5) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  return best;
}

/** Logs one answer: per-pitch stats plus the day's tally. */
export function record(s: State, correct: boolean, pc?: number, rt?: number, date = dayKey()) {
  const day = (s.days[date] ??= { step: 0, done: false, secs: 0, n: 0, c: 0 });
  day.n++;
  if (correct) day.c++;
  if (pc === undefined) return;
  const p = s.pitch[pc];
  p.n++;
  if (correct) p.c++;
  p.recent = [...p.recent, correct ? 1 : 0].slice(-40);
  if (rt && correct) p.rt = p.rt ? p.rt * 0.85 + rt * 0.15 : rt;
}

/** Record listening activity immediately, so an interrupted drill cannot pass as a cold start. */
export function markHeard(date = dayKey()) {
  update((s) => {
    const day = (s.days[date] ??= { step: 0, done: false, secs: 0, n: 0, c: 0 });
    day.heard = true;
  });
}

/** Commit a completed daily step before its result screen can be dismissed. */
export function completeDailyStep(s: State, key: string, position: number, last: boolean, result: { n: number; c: number }, secs: number): boolean {
  const day = (s.days[key] ??= { step: 0, done: false, secs: 0, n: 0, c: 0 });
  if (day.step > position) return false;
  day.step = position + 1;
  day.done ||= last;
  day.secs += secs;
  day.sessionN = (day.sessionN ?? 0) + result.n;
  day.sessionC = (day.sessionC ?? 0) + result.c;
  return true;
}

export const accuracy = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

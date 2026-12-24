"use client";

import clsx from "clsx";
import { BarChart3, Dumbbell, Settings as Gear, Mic, Sun } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { preload, unlock } from "@/lib/audio";
import { checkIn, plan, type Step } from "@/lib/daily";
import { useReloadOnDeploy } from "@/lib/freshness";
import { registerServiceWorker } from "@/lib/push";
import { syncReminder } from "@/lib/reminder";
import { dayKey, dismissPersistenceFailure, get, useHydrated, usePersistenceFailure, useStore } from "@/lib/store";
import { Progress } from "./Progress";
import { Runner } from "./Runner";
import { Settings } from "./Settings";
import { Today } from "./Today";
import { Train } from "./Train";
import { Tuner } from "./Tuner";

type Tab = "today" | "train" | "progress";

const TABS: { id: Tab; name: string; icon: typeof Sun }[] = [
  { id: "today", name: "Today", icon: Sun },
  { id: "train", name: "Train", icon: Dumbbell },
  { id: "progress", name: "Progress", icon: BarChart3 },
];

export function App() {
  const hydrated = useHydrated();
  const sound = useStore((s) => s.settings.sound);
  const persistenceFailed = usePersistenceFailure();
  const [tab, setTab] = useState<Tab>("today");
  const [session, setSession] = useState<{ steps: Step[]; daily: boolean; id: number } | null>(null);
  const [settings, setSettings] = useState(false);
  const [tuner, setTuner] = useState(false);
  const busy = session !== null || tuner;

  useReloadOnDeploy(busy);

  const start = useCallback((steps: Step[], daily: boolean) => setSession({ steps, daily, id: Date.now() }), []);
  const close = useCallback(() => {
    setSession(null);
    void syncReminder().catch(() => {});
  }, []);

  // Open today's session when launched from the reminder.
  const openToday = useCallback(() => {
    if (get().days[dayKey()]?.done) return setTab("today");
    setTab("today");
    setSession((cur) => cur ?? { steps: plan(get()), daily: true, id: Date.now() });
  }, []);

  // A check-in from a notification: a few notes, unless a session is already open.
  const openCheck = useCallback(() => {
    setTab("today");
    setSession((cur) => cur ?? { steps: [checkIn(get())], daily: false, id: Date.now() });
  }, []);

  useEffect(() => {
    void registerServiceWorker()?.catch(() => {});
    void syncReminder().catch(() => {});
    const url = new URL(location.href);
    if (url.searchParams.has("start") || url.searchParams.has("check")) {
      history.replaceState(null, "", "/");
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (url.searchParams.has("check")) openCheck();
      else openToday();
    }
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type !== "open") return;
      const target = String(e.data.url);
      if (target.includes("check=1")) openCheck();
      else if (target.includes("start=1")) openToday();
    };
    navigator.serviceWorker?.addEventListener("message", onMessage);
    // iOS keeps audio suspended until a tap, and re-suspends it after backgrounding.
    // Touch pointerdown isn't a user gesture to WebKit; touchend and click are.
    const GESTURES = ["pointerdown", "touchend", "click", "keydown"] as const;
    for (const g of GESTURES) window.addEventListener(g, unlock, { passive: true });
    return () => {
      navigator.serviceWorker?.removeEventListener("message", onMessage);
      for (const g of GESTURES) window.removeEventListener(g, unlock);
    };
  }, [openToday, openCheck]);

  useEffect(() => {
    void preload(sound);
  }, [sound]);

  // A day rolls over while the app stays open: re-schedule tomorrow's reminder.
  useEffect(() => {
    const onShow = () => document.visibilityState === "visible" && void syncReminder().catch(() => {});
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, []);

  return (
    <div className="mx-auto flex min-h-dvh max-w-[520px] flex-col pt-[env(safe-area-inset-top)]">
      <header className="flex h-14 items-center justify-between px-5">
        <h1 className="text-[28px] font-bold tracking-tight">{TABS.find((t) => t.id === tab)!.name}</h1>
        <div className="-mr-2 flex">
          <button
            type="button"
            aria-label="Tuner"
            onClick={() => setTuner(true)}
            className="grid size-10 place-items-center rounded-full text-muted active:bg-fill"
          >
            <Mic size={22} strokeWidth={2} />
          </button>
          <button
            type="button"
            aria-label="Settings"
            onClick={() => setSettings(true)}
            className="grid size-10 place-items-center rounded-full text-muted active:bg-fill"
          >
            <Gear size={22} strokeWidth={2} />
          </button>
        </div>
      </header>

      <main className={clsx("flex-1 pb-[calc(76px+env(safe-area-inset-bottom))]", !hydrated && "opacity-0")}>
        {tab === "today" && <Today onStart={start} />}
        {tab === "train" && <Train onStart={start} />}
        {tab === "progress" && <Progress />}
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-30 border-t-[0.5px] border-line bg-bg/85 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl">
        <div className="mx-auto flex h-[60px] max-w-[520px]">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={clsx(
                "flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors",
                tab === t.id ? "text-accent" : "text-muted",
              )}
            >
              <t.icon size={24} strokeWidth={tab === t.id ? 2.3 : 1.9} />
              {t.name}
            </button>
          ))}
        </div>
      </nav>

      {session && <Runner key={session.id} steps={session.steps} daily={session.daily} onClose={close} />}
      {settings && <Settings onClose={() => setSettings(false)} />}
      {tuner && <Tuner onClose={() => setTuner(false)} />}
      {persistenceFailed && (
        <div role="alert" className="fixed inset-x-4 bottom-[calc(76px+env(safe-area-inset-bottom))] z-50 mx-auto flex max-w-[488px] items-center gap-3 rounded-[14px] bg-fg px-4 py-3 text-bg shadow-lg">
          <p className="flex-1 text-[14px]">Chroma couldn&apos;t save your progress. Check this device&apos;s storage before continuing.</p>
          <button type="button" className="text-[14px] font-semibold" onClick={dismissPersistenceFailure}>Dismiss</button>
        </div>
      )}
    </div>
  );
}

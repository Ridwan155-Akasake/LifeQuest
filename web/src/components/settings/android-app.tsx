"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { cn } from "@/lib/cn";
import { native } from "@/lib/native";

type Status = { version: string; notifications: boolean; fullScreen: boolean; exactAlarms: boolean; focusLock: boolean; battery: boolean; blocked: number; syncedAt: number };
type App = { pkg: string; label: string; blocked: boolean };

const CHECKS: { key: keyof Status; label: string; why: string }[] = [
  { key: "notifications", label: "Notifications", why: "So alarms can show at all." },
  { key: "fullScreen", label: "Full-screen alarms", why: "Lets reminders ring over the lock screen like an alarm clock." },
  { key: "exactAlarms", label: "Alarms & reminders", why: "Rings at the exact minute, not “around then”." },
  { key: "battery", label: "No battery limits", why: "Stops Android from delaying alarms to save power." },
  { key: "focusLock", label: "Focus lock (Accessibility)", why: "Settings → Accessibility → HQ focus lock → On. Only sees which app opens, never what’s on screen." },
];

/** Settings → Android app. Website: how to install. Inside the app: permissions, blocked apps, test. */
export function AndroidApp() {
  const [inApp, setInApp] = useState<boolean | null>(null);
  const [st, setSt] = useState<Status | null>(null);
  const [apps, setApps] = useState<App[]>([]);
  const [showApps, setShowApps] = useState(false);
  const [filter, setFilter] = useState("");

  const refresh = useCallback(() => {
    const n = native();
    if (!n) return;
    try {
      setSt(JSON.parse(n.status()) as Status);
    } catch {
      /* old app version */
    }
  }, []);

  useEffect(() => {
    setInApp(!!native());
    refresh();
    // Coming back from Android's settings screens → re-check.
    const onVis = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [refresh]);

  const loadApps = () => {
    const n = native();
    if (!n) return;
    setApps(JSON.parse(n.apps()) as App[]);
    setShowApps(true);
  };
  const toggleApp = (pkg: string) => {
    const next = apps.map((a) => (a.pkg === pkg ? { ...a, blocked: !a.blocked } : a));
    setApps(next);
    native()?.setBlocked(JSON.stringify(next.filter((a) => a.blocked).map((a) => a.pkg)));
    refresh();
  };
  const shown = useMemo(() => apps.filter((a) => a.label.toLowerCase().includes(filter.toLowerCase())).sort((a, b) => Number(b.blocked) - Number(a.blocked)), [apps, filter]);

  if (inApp === null) return null;

  if (!inApp) {
    return (
      <div className="flex flex-col gap-3 text-sm text-fg-muted">
        <p>The Android app adds what a website can’t: reminders that ring full-screen over the lock screen until you answer, a focus lock that blocks the apps you pick, and a home-screen widget.</p>
        <ol className="list-decimal pl-5">
          <li>
            On your Android phone, open{" "}
            <a href="/api/app/android" className="text-accent underline">
              this download link
            </a>{" "}
            (you need to be signed in to HQ on that phone).
          </li>
          <li>Open the downloaded hq.apk. Android asks to allow installs from Chrome once: allow it, then Install.</li>
          <li>Open HQ from its new icon, sign in, then come back to Settings → Android app to switch on its permissions.</li>
        </ol>
        <p className="text-xs text-fg-faint">Long-press your home screen → Widgets → HQ to add the Now widget.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm text-fg-muted">
        HQ app {st?.version ?? ""} · alarms synced {st?.syncedAt ? new Date(st.syncedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "not yet"}
      </p>
      <ul className="flex flex-col gap-2">
        {CHECKS.map((c) => {
          const on = !!st?.[c.key];
          return (
            <li key={c.key} className="flex items-center gap-3 rounded-btn border border-line bg-base-2 px-3 py-2.5">
              <span className={cn("grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs", on ? "bg-live text-ink" : "bg-stop/20 text-stop")}>{on ? "✓" : "!"}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">{c.label}</span>
                <span className="block text-xs text-fg-faint">{c.why}</span>
              </span>
              {!on && (
                <button type="button" onClick={() => native()?.openSetting(c.key)} className="shrink-0 rounded-btn bg-accent px-3 py-1.5 text-xs font-semibold text-ink">
                  Turn on
                </button>
              )}
            </li>
          );
        })}
      </ul>

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => native()?.testAlarm()} className="rounded-btn border border-line-strong px-4 py-2 text-sm hover:border-accent">
          Test alarm (rings in 5 s)
        </button>
        <button
          type="button"
          onClick={() => {
            native()?.syncNow();
            setTimeout(refresh, 2500);
          }}
          className="rounded-btn border border-line-strong px-4 py-2 text-sm hover:border-accent"
        >
          Sync alarms now
        </button>
      </div>

      <section>
        <h3 className="font-semibold">Apps to lock during focus · {st?.blocked ?? 0}</h3>
        <p className="mb-2 text-xs text-fg-faint">While a focus timer runs, these show a lock screen instead of opening.</p>
        {!showApps ? (
          <button type="button" onClick={loadApps} className="rounded-btn border border-line-strong px-4 py-2 text-sm hover:border-accent">
            Choose apps…
          </button>
        ) : (
          <div className="flex flex-col gap-2">
            <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Search apps" aria-label="Search apps" className="h-9 rounded-btn border border-line-strong bg-base-2 px-3 text-sm outline-none focus:border-accent" />
            <ul className="max-h-80 overflow-y-auto rounded-btn border border-line">
              {shown.map((a) => (
                <li key={a.pkg}>
                  <label className="flex items-center gap-3 border-b border-line px-3 py-2 text-sm">
                    <input type="checkbox" checked={a.blocked} onChange={() => toggleApp(a.pkg)} className="h-4 w-4 accent-[var(--color-accent)]" />
                    <span className="truncate">{a.label}</span>
                  </label>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}

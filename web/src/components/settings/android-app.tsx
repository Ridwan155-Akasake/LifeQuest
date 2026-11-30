"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { Toggle } from "@/components/settings/adhd-settings";
import { cn } from "@/lib/cn";
import { native } from "@/lib/native";

type Status = { version: string; notifications: boolean; fullScreen: boolean; exactAlarms: boolean; focusLock: boolean; battery: boolean; blocked: number; syncedAt: number };
type App = { pkg: string; label: string; blocked: boolean };
type AllowApp = { pkg: string; label: string; allowed: boolean; locked?: boolean };

const CHECKS: { key: keyof Status; label: string; why: string }[] = [
  { key: "notifications", label: "Notifications", why: "So alarms can show at all." },
  { key: "fullScreen", label: "Full-screen alarms", why: "Lets reminders ring over the lock screen like an alarm clock." },
  { key: "exactAlarms", label: "Alarms & reminders", why: "Rings at the exact minute, not “around then”." },
  { key: "battery", label: "No battery limits", why: "Stops Android from delaying alarms to save power." },
  { key: "focusLock", label: "Focus lock (Accessibility)", why: "Settings → Accessibility → HQ focus lock → On. Only sees which app opens, never what’s on screen." },
];

/** Settings → Android app. Website: how to install. Inside the app: permissions, blocked apps, test. */
export function AndroidApp({ lockdown = false }: { lockdown?: boolean }) {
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
    // Keep the phone's lockdown switch in step with the setting saved in HQ.
    native()?.setLockdown?.(lockdown);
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
        <h3 className="font-semibold">Home-screen widgets</h3>
        <p className="mb-2 text-xs text-fg-faint">Tap one, then confirm “Add to home screen”.</p>
        <div className="flex flex-wrap gap-2">
          {[
            { k: "now", label: "▶ Now + START" },
            { k: "today", label: "☑ Today list" },
            { k: "quick", label: "🔍 Quick add bar" },
            { k: "clip", label: "📋 Clipboard" },
            { k: "feed", label: "📰 Feed" },
          ].map((w) => (
            <button
              key={w.k}
              type="button"
              onClick={() => {
                const ok = native()?.pinWidget?.(w.k);
                if (ok === false) alert("Your home screen app can’t add widgets this way — long-press the home screen → Widgets → HQ.");
                if (ok === undefined) alert("Update the HQ app first (download it again from this page).");
              }}
              className="rounded-btn border border-line-strong px-4 py-2 text-sm hover:border-accent"
            >
              {w.label}
            </button>
          ))}
        </div>
      </section>

      <Lockdown initial={lockdown} />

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

/**
 * Full-phone lockdown (experimental, off by default): during focus EVERY app is blocked
 * except an allow list. The lock screen has a red EMERGENCY button that ends it instantly.
 * Android's own emergency call and power-button SOS keep working no matter what.
 */
function Lockdown({ initial }: { initial: boolean }) {
  const [on, setOn] = useState(initial);
  const [apps, setApps] = useState<AllowApp[] | null>(null);
  const [filter, setFilter] = useState("");
  const supported = !!native()?.setLockdown;
  const load = () => {
    const raw = native()?.allowApps?.();
    if (raw) setApps(JSON.parse(raw) as AllowApp[]);
  };
  const toggle = (pkg: string) => {
    if (!apps) return;
    const next = apps.map((a) => (a.pkg === pkg && !a.locked ? { ...a, allowed: !a.allowed } : a));
    setApps(next);
    native()?.setAllowed?.(JSON.stringify(next.filter((a) => a.allowed && !a.locked).map((a) => a.pkg)));
  };
  const shown = (apps ?? []).filter((a) => a.label.toLowerCase().includes(filter.toLowerCase())).sort((a, b) => Number(b.allowed) - Number(a.allowed));
  return (
    <section className="rounded-btn border border-stop/30 bg-stop/5 p-4">
      <h3 className="font-semibold">Full-phone lockdown <span className="ml-1 rounded-full bg-stop/15 px-2 py-0.5 font-mono text-[10px] text-stop">EXPERIMENTAL</span></h3>
      {!supported ? (
        <p className="mt-1 text-sm text-fg-muted">Update the HQ app (download it again from this page) to use lockdown.</p>
      ) : (
        <div className="mt-2 flex flex-col gap-3">
          <Toggle
            k="lockdown"
            value={initial}
            onToggle={(v) => {
              setOn(v);
              native()?.setLockdown?.(v);
            }}
            title="Lock the whole phone while a focus timer runs"
            body="Every app shows the lock screen except the ones allowed below. Ends when the timer ends, when you tap Done, or instantly with the red EMERGENCY button."
          />
          <ul className="list-disc pl-5 text-xs text-fg-muted">
            <li>Always allowed, can’t be turned off: Phone/dialer, Messages, emergency & safety apps, your keyboard, Settings, and HQ itself.</li>
            <li>Android’s own emergency call (lock screen) and Emergency SOS (press power 5×) always work — no app can block them.</li>
            <li>Quitting early without an emergency takes a 30-second wait, on purpose.</li>
          </ul>
          {on && (
            <div>
              <p className="text-sm font-semibold">Also allow during lockdown</p>
              <p className="mb-2 text-xs text-fg-faint">Maps, medication / health apps, your 2FA app, music…</p>
              {!apps ? (
                <button type="button" onClick={load} className="rounded-btn border border-line-strong px-4 py-2 text-sm hover:border-accent">
                  Choose allowed apps…
                </button>
              ) : (
                <div className="flex flex-col gap-2">
                  <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Search apps" aria-label="Search apps" className="h-9 rounded-btn border border-line-strong bg-base-2 px-3 text-sm outline-none focus:border-accent" />
                  <ul className="max-h-80 overflow-y-auto rounded-btn border border-line">
                    {shown.map((a) => (
                      <li key={a.pkg}>
                        <label className={cn("flex items-center gap-3 border-b border-line px-3 py-2 text-sm", a.locked && "opacity-60")}>
                          <input type="checkbox" checked={a.allowed} disabled={a.locked} onChange={() => toggle(a.pkg)} className="h-4 w-4 accent-[var(--color-live)]" />
                          <span className="truncate">{a.label}</span>
                          {a.locked && <span className="ml-auto font-mono text-[10px] text-fg-faint">always</span>}
                        </label>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

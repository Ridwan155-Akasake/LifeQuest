"use client";

import { useState, useTransition } from "react";

import { saveSettingsAction } from "@/lib/actions";
import { cn } from "@/lib/cn";
import type { Settings } from "@/lib/domain";

/** Settings → Reminders: how hard HQ pushes. Saves on change. */
export function RemindersEditor({ value, telegram }: { value: Settings["reminders"]; telegram: boolean }) {
  const [r, setR] = useState(value);
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const save = (next: Settings["reminders"]) => {
    setR(next);
    start(async () => {
      const res = await saveSettingsAction({ reminders: next });
      setMsg(res.ok ? "Saved" : res.error);
    });
  };
  const field = "h-9 rounded-btn border border-line-strong bg-base-2 px-2.5 text-sm outline-none focus:border-accent";
  const num = (k: "everyMin" | "telegramAfter" | "maxSnoozes", opts: number[], label: (n: number) => string) => (
    <select value={r[k]} onChange={(e) => save({ ...r, [k]: Number(e.target.value) })} className={field}>
      {opts.map((n) => (
        <option key={n} value={n}>
          {label(n)}
        </option>
      ))}
    </select>
  );

  return (
    <div className="flex flex-col gap-5" aria-busy={pending}>
      <label className="flex items-start gap-3">
        <input type="checkbox" checked={r.nag} onChange={(e) => save({ ...r, nag: e.target.checked })} className="mt-1 h-4 w-4 accent-[var(--color-accent)]" />
        <span>
          <span className="font-semibold">Keep reminding me until I answer</span>
          <span className="block text-sm text-fg-muted">A reminder repeats until you tap Done, Start or Snooze on it. It gives up after about 2 hours.</span>
        </span>
      </label>
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Heads-up before timed tasks</span>
        <span className="text-sm text-fg-muted">“In 15 min: dentist — wrap up what you’re doing.” Time to switch over. Each task can change this in its Details.</span>
        <select value={r.headsUpMin} onChange={(e) => save({ ...r, headsUpMin: Number(e.target.value) })} className={cn(field, "mt-1 w-fit")}>
          {[0, 5, 10, 15, 30, 60].map((n) => (
            <option key={n} value={n}>
              {n === 0 ? "Off" : `${n} min before`}
            </option>
          ))}
        </select>
      </label>

      <div className={cn("grid grid-cols-1 gap-4 sm:grid-cols-3", !r.nag && "pointer-events-none opacity-40")}>
        <label className="flex flex-col gap-1">
          <span className="font-mono text-[10px] tracking-wider text-fg-faint uppercase">Repeat every</span>
          {num("everyMin", [2, 3, 5, 10, 15, 30], (n) => `${n} minutes`)}
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-mono text-[10px] tracking-wider text-fg-faint uppercase">Snoozes allowed</span>
          {num("maxSnoozes", [0, 1, 2, 3, 5], (n) => (n === 0 ? "None" : `${n} per reminder`))}
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-mono text-[10px] tracking-wider text-fg-faint uppercase">Telegram joins after</span>
          {num("telegramAfter", [1, 2, 3, 5, 8], (n) => `${n} ignored ping${n === 1 ? "" : "s"}`)}
        </label>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1">
          <span className="font-mono text-[10px] tracking-wider text-fg-faint uppercase">Quiet from</span>
          <input type="time" value={r.quietStart} onChange={(e) => setR({ ...r, quietStart: e.target.value })} onBlur={() => save(r)} className={field} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-mono text-[10px] tracking-wider text-fg-faint uppercase">Until</span>
          <input type="time" value={r.quietEnd} onChange={(e) => setR({ ...r, quietEnd: e.target.value })} onBlur={() => save(r)} className={field} />
        </label>
        <p className="pb-2 text-xs text-fg-faint">Reminders still arrive once in quiet hours; the repeats wait until morning.</p>
      </div>

      <div className="flex flex-col gap-1">
        <span className="font-semibold">🎲 Surprise nudges</span>
        <span className="text-sm text-fg-muted">A few times a day, at random moments, HQ picks something open (overdue, due today, inbox, or a habit not ticked yet) and nudges you about it. Skips quiet hours. A single task can also get its own random pings: “randomly 5 times over 7 days”.</span>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-sm">
          <select value={r.surprisePerDay} onChange={(e) => save({ ...r, surprisePerDay: Number(e.target.value) })} className={field} aria-label="Surprise nudges per day">
            {[0, 1, 2, 3, 4, 6, 8].map((n) => (
              <option key={n} value={n}>
                {n === 0 ? "Off" : `${n} a day`}
              </option>
            ))}
          </select>
          <span className={cn(!r.surprisePerDay && "opacity-40")}>between</span>
          <input type="time" value={r.surpriseFrom} disabled={!r.surprisePerDay} onChange={(e) => setR({ ...r, surpriseFrom: e.target.value })} onBlur={() => save(r)} className={cn(field, !r.surprisePerDay && "opacity-40")} aria-label="Surprise nudges from" />
          <span className={cn(!r.surprisePerDay && "opacity-40")}>and</span>
          <input type="time" value={r.surpriseTo} disabled={!r.surprisePerDay} onChange={(e) => setR({ ...r, surpriseTo: e.target.value })} onBlur={() => save(r)} className={cn(field, !r.surprisePerDay && "opacity-40")} aria-label="Surprise nudges until" />
        </div>
        <span className="text-xs text-fg-faint">New random times are picked each day (and right away when you change this).</span>
      </div>

      <label className="flex items-start gap-3">
        <input type="checkbox" checked={r.receipts} onChange={(e) => save({ ...r, receipts: e.target.checked })} className="mt-1 h-4 w-4 accent-[var(--color-accent)]" />
        <span>
          <span className="font-semibold">Send a ✅ to Telegram when I finish something</span>
          <span className="block text-sm text-fg-muted">{telegram ? "A running record in your Telegram chat of everything you get done." : "Set up Telegram below first."}</span>
        </span>
      </label>
      {msg && <p className={cn("font-mono text-[11px]", msg === "Saved" ? "text-live" : "text-stop")}>{msg}</p>}
    </div>
  );
}

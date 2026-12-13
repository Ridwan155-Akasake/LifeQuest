"use client";

import { useState, useTransition } from "react";

import { setRandomAction } from "@/lib/actions";
import { cn } from "@/lib/cn";

const when = (ms: number) =>
  new Date(ms).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" });

/** 🎲 Random reminders on one task: N pings at random moments over D days. */
export function RandomControl({ taskId, left, total, closed }: { taskId: string; left: number[]; total: number; closed: boolean }) {
  const [count, setCount] = useState(5);
  const [days, setDays] = useState(7);
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const field = "h-9 w-16 rounded-btn border border-line-strong bg-base-2 px-2 text-sm outline-none focus:border-accent";
  const run = (plan: { count: number; days: number } | null) =>
    start(async () => {
      const r = await setRandomAction(taskId, plan);
      setMsg(r.ok ? (plan ? "Random pings set" : "Stopped") : r.error);
    });

  return (
    <section className="mt-6 rounded-card border border-line p-4" aria-busy={pending}>
      <h2 className="font-semibold">🎲 Random reminders</h2>
      <p className="mt-1 text-sm text-fg-muted">Pings at times you can’t predict, so the nudge doesn’t fade into the background. Only between 9 AM and 9 PM. Tip: type “randomly 5 times over 7 days” when you capture.</p>
      {left.length > 0 && (
        <p className="mt-2 text-sm">
          {left.length} of {total} left · next <b>{when(left[0]!)}</b>
          {closed && <span className="text-fg-faint"> (paused — task is closed)</span>}
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        <input type="number" min={1} max={60} value={count} onChange={(e) => setCount(Math.max(1, Math.min(60, Number(e.target.value) || 1)))} className={field} aria-label="How many pings" />
        <span>times over</span>
        <input type="number" min={1} max={90} value={days} onChange={(e) => setDays(Math.max(1, Math.min(90, Number(e.target.value) || 1)))} className={field} aria-label="Over how many days" />
        <span>days</span>
        <button type="button" onClick={() => run({ count, days })} disabled={pending} className="h-9 rounded-btn bg-accent px-3 font-semibold text-ink disabled:opacity-50">
          {left.length ? "Restart" : "Start"}
        </button>
        {left.length > 0 && (
          <button type="button" onClick={() => run(null)} disabled={pending} className="h-9 rounded-btn border border-line-strong px-3 disabled:opacity-50">
            Stop
          </button>
        )}
      </div>
      {msg && <p className={cn("mt-2 font-mono text-[11px]", msg.startsWith("Could") ? "text-stop" : "text-live")}>{msg}</p>}
    </section>
  );
}

"use client";

import Link from "next/link";
import { useState, useTransition } from "react";

import { setEnergyAction } from "@/lib/actions";
import { cn } from "@/lib/cn";
import { formatClock } from "@/lib/dates";
import type { Home, NowItem } from "@/lib/play";
import { usePlay } from "@/components/play/play-provider";

const LEVELS = [
  { v: "low", label: "🪫 Low", hint: "easy things first" },
  { v: "medium", label: "🔋 OK", hint: "normal order" },
  { v: "high", label: "⚡ High", hint: "hard things first" },
] as const;

/** "How's your energy?" — re-orders the Now queue to fit. Good for today only. */
export function EnergyPicker({ energy }: { energy: string | null }) {
  const [value, setValue] = useState(energy);
  const [pending, start] = useTransition();
  const pick = (v: string) => {
    const next = value === v ? null : v;
    setValue(next);
    start(async () => void (await setEnergyAction(next)));
  };
  return (
    <div className="flex flex-wrap items-center gap-2" aria-busy={pending}>
      <span className="font-mono text-[11px] uppercase tracking-wider text-fg-muted">Energy right now</span>
      {LEVELS.map((l) => (
        <button
          key={l.v}
          type="button"
          onClick={() => pick(l.v)}
          aria-pressed={value === l.v}
          title={l.hint}
          className={cn("rounded-full border px-3 py-1 text-xs font-semibold transition", value === l.v ? "border-accent bg-accent/15 text-accent" : "border-line-strong text-fg-muted hover:text-fg")}
        >
          {l.label}
        </button>
      ))}
    </div>
  );
}

/** Waiting mode: "42 min until Dentist — these fit before it". */
export function WaitingCard({ waiting }: { waiting: NonNullable<Home["waiting"]> }) {
  const play = usePlay();
  const start = (q: NowItem) => play.start({ id: q.id, title: q.title, kind: q.kind, estimateMin: q.estimateMin, steps: q.steps });
  return (
    <section className="rounded-card border border-info/40 bg-info/5 p-4">
      <p className="font-mono text-[11px] uppercase tracking-wider text-info">⏳ Waiting mode</p>
      <p className="mt-1 text-sm">
        <b>{waiting.minutes} min</b> until <b>{waiting.title}</b> ({formatClock(waiting.at)}). Don’t just wait —{" "}
        {waiting.fits.length ? "these fit before it:" : "give quick tasks a time estimate and they’ll show up here."}
      </p>
      {waiting.fits.length > 0 && (
        <ul className="mt-2 flex flex-col gap-1">
          {waiting.fits.map((q) => (
            <li key={q.id} className="flex items-center gap-2 text-sm">
              <button type="button" onClick={() => start(q)} className="rounded-btn bg-info/15 px-2 py-0.5 text-xs font-semibold text-info hover:bg-info/25">
                ▶
              </button>
              <span className="min-w-0 flex-1 truncate">{q.title}</span>
              {q.estimateMin && <span className="font-mono text-[11px] text-fg-muted">~{q.estimateMin}m</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Routines not finished today, as one-tap progress pills. */
export function RoutineStrip({ routines }: { routines: Home["routines"] }) {
  if (!routines.length) return null;
  return (
    <section>
      <h2 className="mb-2 flex items-baseline justify-between font-display text-lg font-bold">
        Routines
        <Link href="/routines" className="font-mono text-[11px] font-normal text-fg-faint hover:text-fg">
          all →
        </Link>
      </h2>
      <div className="flex flex-wrap gap-2">
        {routines.map((r) => (
          <Link key={r.id} href="/routines" className="flex items-center gap-2 rounded-full border border-line-strong px-3 py-1.5 text-sm hover:border-accent">
            <span aria-hidden>{r.emoji ?? "☑"}</span>
            {r.name}
            <span className="font-mono text-[11px] font-semibold text-accent">
              {r.done}/{r.total}
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}

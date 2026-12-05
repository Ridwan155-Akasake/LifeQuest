"use client";

import Link from "next/link";
import { useState, useTransition } from "react";

import { finishTaskAction, setEnergyAction } from "@/lib/actions";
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
    <div data-tour="energy" className="flex flex-wrap items-center gap-2" aria-busy={pending}>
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
      <Link href="/track#checkin" className="ml-1 font-mono text-[11px] text-fg-muted underline underline-offset-4 hover:text-fg">
        How are you? →
      </Link>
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

/** "Not doing it": let go of the NOW task with a short reason (no guilt, no XP, it's closed). */
export function LetGo({ id, title }: { id: string; title: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="underline underline-offset-4 hover:text-stop">
        Not doing it
      </button>
    );
  return (
    <form
      className="mt-3 flex w-full flex-col gap-2 rounded-card border border-stop/40 bg-stop/5 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (reason.trim().length < 3) return setErr("A few words on why — future you will want to know.");
        start(async () => {
          const res = await finishTaskAction(id, { outcome: "abandoned", note: reason.trim() });
          if (!res.ok) return setErr(res.error);
          setOpen(false);
        });
      }}
    >
      <label className="text-sm">
        Let go of <b>{title}</b>? Why:
      </label>
      <input autoFocus value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="e.g. no longer needed / not worth it / someone else did it" className="h-10 rounded-btn border border-line-strong bg-base px-3 text-sm outline-none focus:border-accent" />
      {err && <p className="text-xs text-stop">{err}</p>}
      <div className="flex gap-2">
        <button disabled={pending} className="rounded-btn bg-stop/80 px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-50">
          {pending ? "…" : "Let it go"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="px-3 text-sm text-fg-muted hover:text-fg">
          Keep it
        </button>
      </div>
    </form>
  );
}

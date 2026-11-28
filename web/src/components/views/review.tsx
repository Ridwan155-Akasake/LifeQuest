"use client";

import Link from "next/link";
import { useState, useTransition } from "react";

import { archiveTaskAction, saveReviewAction, setWeeklyFocusAction, updateTaskAction } from "@/lib/actions";
import { cn } from "@/lib/cn";
import { addDays, relativeDue } from "@/lib/dates";
import type { Week } from "@/lib/review";
import { SpaceTag } from "./shared";

const fmt = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** Weekly review: look back (numbers, wins, slips, habits), then set up next week. */
export function WeeklyReview({ w }: { w: Week }) {
  const [wins, setWins] = useState(w.notes.wins);
  const [blockers, setBlockers] = useState(w.notes.blockers);
  const [focus, setFocus] = useState(() => new Set(w.candidates.filter((c) => c.focus).map((c) => c.id)));
  const [gone, setGone] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [pending, start] = useTransition();
  const nextMonday = addDays(w.end, 1);

  const resched = (id: string, dueOn: string | null, archive = false) => {
    setGone((g) => new Set(g).add(id));
    start(async () => {
      const r = archive ? await archiveTaskAction(id) : await updateTaskAction(id, { dueOn });
      if (!r.ok) {
        setMsg({ text: r.error, ok: false });
        setGone((g) => {
          const n = new Set(g);
          n.delete(id);
          return n;
        });
      }
    });
  };
  const toggleFocus = (id: string) => {
    const on = !focus.has(id);
    setFocus((f) => {
      const n = new Set(f);
      if (on) n.add(id);
      else n.delete(id);
      return n;
    });
    start(async () => void (await setWeeklyFocusAction(id, on)));
  };

  const stat = (v: string | number, l: string) => (
    <div className="rounded-card border border-line bg-surface p-4">
      <p className="font-display text-3xl font-extrabold tabular-nums">{v}</p>
      <p className="text-xs text-fg-muted">{l}</p>
    </div>
  );

  return (
    <div className="mx-auto mt-4 flex max-w-3xl flex-col gap-10">
      <header>
        <p className="font-mono text-[11px] tracking-widest text-fg-faint">
          WEEK OF {fmt(w.start).toUpperCase()} – {fmt(w.end).toUpperCase()}
        </p>
        <h1 className="mt-1 font-display text-4xl font-extrabold">Weekly review</h1>
        <p className="mt-1 text-fg-muted">{w.reviewed ? "Done for this week. You can still change things." : "Ten minutes. Look back, then set up next week. Worth +30 XP."}</p>
      </header>

      <section aria-label="This week in numbers" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stat(w.stats.finished, "tasks finished")}
        {stat(`+${w.stats.xp}`, "XP earned")}
        {stat(`${Math.floor(w.stats.focusMin / 60)}h ${w.stats.focusMin % 60}m`, "focused")}
        {stat(w.stats.bosses, "bosses beaten")}
      </section>

      <section>
        <h2 className="mb-3 font-display text-xl font-bold text-live">Wins · {w.wins.length}</h2>
        {w.wins.length === 0 ? (
          <p className="text-sm text-fg-faint">Nothing finished yet this week. One small thing still counts.</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {w.wins.map((t) => (
              <li key={t.id} className="flex items-center gap-2 text-sm">
                <span className="text-live">✓</span>
                <span className="min-w-0 flex-1 truncate">{t.title}</span>
                <SpaceTag space={t.space} />
              </li>
            ))}
          </ul>
        )}
        {w.stats.steps > 0 && <p className="mt-2 font-mono text-[11px] text-fg-faint">+ {w.stats.steps} small steps</p>}
      </section>

      <section>
        <h2 className="mb-1 font-display text-xl font-bold text-stop">Slipped · {w.slipped.filter((s) => !gone.has(s.id)).length}</h2>
        <p className="mb-3 text-sm text-fg-muted">No guilt. Give each one a new day, or drop it if it no longer matters.</p>
        {w.slipped.filter((s) => !gone.has(s.id)).length === 0 ? (
          <p className="text-sm text-fg-faint">Nothing overdue. Clean slate.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {w.slipped
              .filter((s) => !gone.has(s.id))
              .map((s) => (
                <li key={s.id} className="rounded-btn border border-line bg-base-2 px-3 py-2">
                  <div className="flex items-center gap-2">
                    <Link href={`/task/${s.id}`} className="min-w-0 flex-1 truncate hover:text-accent">
                      {s.title}
                    </Link>
                    <span className="font-mono text-[11px] text-stop">{relativeDue(s.due, w.today).label}</span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {([
                      ["Tomorrow", addDays(w.today, 1)],
                      ["Next Monday", nextMonday],
                      ["In 2 weeks", addDays(nextMonday, 7)],
                      ["No date", null],
                    ] as [string, string | null][]).map(([label, d]) => (
                      <button key={label} type="button" disabled={pending} onClick={() => resched(s.id, d)} className="rounded-full border border-line px-2.5 py-0.5 font-mono text-[11px] text-fg-muted hover:border-accent hover:text-fg">
                        {label}
                      </button>
                    ))}
                    <button type="button" disabled={pending} onClick={() => resched(s.id, null, true)} className="rounded-full px-2.5 py-0.5 font-mono text-[11px] text-stop hover:bg-stop/10">
                      Drop it
                    </button>
                  </div>
                </li>
              ))}
          </ul>
        )}
      </section>

      {w.habits.length > 0 && (
        <section>
          <h2 className="mb-3 font-display text-xl font-bold">Habits</h2>
          <ul className="flex flex-col gap-2">
            {w.habits.map((h) => {
              const pct = h.due ? Math.round((h.got / h.due) * 100) : 0;
              return (
                <li key={h.id} className="grid grid-cols-[minmax(0,1fr)_7rem_3.5rem] items-center gap-3 text-sm">
                  <span className="truncate">{h.title}</span>
                  <span className="h-2 overflow-hidden rounded-full bg-surface-2">
                    <span className={cn("block h-full rounded-full", pct >= 80 ? "bg-live" : pct >= 40 ? "bg-accent" : "bg-stop")} style={{ width: `${Math.min(100, pct)}%` }} />
                  </span>
                  <span className="text-right font-mono text-[11px] text-fg-muted">
                    {h.got}/{h.due}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section>
        <h2 className="mb-1 font-display text-xl font-bold text-accent">Next week’s focus</h2>
        <p className="mb-3 text-sm text-fg-muted">Star up to 3. They jump the line on your Now screen all week.</p>
        {focus.size > 3 && <p className="mb-2 text-xs text-warn">{focus.size} starred. Three is the sweet spot for a brain that wants to do everything.</p>}
        <ul className="flex flex-col gap-1.5">
          {w.candidates.slice(0, 15).map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => toggleFocus(c.id)} aria-pressed={focus.has(c.id)} className={cn("flex w-full items-center gap-3 rounded-btn border px-3 py-2 text-left text-sm transition", focus.has(c.id) ? "border-accent bg-accent/10" : "border-line hover:border-line-strong")}>
                <span className={focus.has(c.id) ? "text-accent" : "text-fg-faint"} aria-hidden>
                  {focus.has(c.id) ? "★" : "☆"}
                </span>
                <span className="min-w-0 flex-1 truncate">{c.title}</span>
                {c.due && <span className="font-mono text-[11px] text-fg-faint">{relativeDue(c.due, w.today).label}</span>}
                <SpaceTag space={c.space} />
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="font-display text-xl font-bold">Two questions</h2>
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold">What went well?</span>
          <textarea value={wins} onChange={(e) => setWins(e.target.value)} rows={3} maxLength={4000} className="rounded-btn border border-line-strong bg-base-2 p-3 text-sm outline-none focus:border-accent" placeholder="Even small things: “answered the client email the same day”" />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold">What got in the way?</span>
          <textarea value={blockers} onChange={(e) => setBlockers(e.target.value)} rows={3} maxLength={4000} className="rounded-btn border border-line-strong bg-base-2 p-3 text-sm outline-none focus:border-accent" placeholder="“Too many tabs open, started three things at once”" />
        </label>
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await saveReviewAction({ wins, blockers });
              setMsg(r.ok ? { text: r.data!.xp ? `Review saved · +${r.data!.xp} XP. Have a good week.` : "Review updated.", ok: true } : { text: r.error, ok: false });
            })
          }
          className="start-orb self-start rounded-full px-6 py-3 font-display text-lg font-extrabold"
        >
          {w.reviewed ? "Update review" : "Finish review · +30 XP"}
        </button>
        {msg && (
          <p role="status" className={cn("text-sm", msg.ok ? "text-live" : "text-stop")}>
            {msg.text}
          </p>
        )}
      </section>
    </div>
  );
}

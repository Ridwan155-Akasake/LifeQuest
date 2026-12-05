"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

import { archiveTrackerAction, checkInAction, createTrackerAction, logTrackerAction, setPresetAction, undoTrackerAction, updateTrackerAction } from "@/lib/actions";
import { cn } from "@/lib/cn";
import type { Remind, TrackerView } from "@/lib/trackers";

type Preset = { key: string; name: string; emoji: string; group: string; private: boolean };

const GROUPS: { key: string; title: string }[] = [
  { key: "body", title: "Body" },
  { key: "health", title: "Health" },
  { key: "custom", title: "Your own" },
];
const ago = (iso: string) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : new Date(iso).toLocaleDateString([], { month: "short", day: "numeric" });
};
const fmt = (n: number | null) => (n === null ? "—" : Number.isInteger(n) ? String(n) : n.toFixed(1));

/** Tiny 14-day chart: bars (counts/amounts, with the target as a line) or a 1–5 line (scales). */
function Spark({ values, kind, target }: { values: (number | null)[]; kind: string; target: number | null }) {
  const w = 140;
  const h = 30;
  const n = values.length;
  if (kind === "scale") {
    const pts = values.map((v, i) => (v === null ? null : `${(i / (n - 1)) * w},${h - ((v - 1) / 4) * (h - 4) - 2}`)).filter(Boolean);
    return (
      <svg width={w} height={h} aria-hidden className="overflow-visible">
        <line x1="0" x2={w} y1={h / 2} y2={h / 2} className="stroke-line" strokeDasharray="2 3" />
        {pts.length > 1 && <polyline points={pts.join(" ")} fill="none" className="stroke-accent" strokeWidth="2" strokeLinejoin="round" />}
        {pts.map((p, i) => {
          const [x, y] = p!.split(",");
          return <circle key={i} cx={x} cy={y} r="2" className="fill-accent" />;
        })}
      </svg>
    );
  }
  const max = Math.max(target ?? 0, ...values.map((v) => v ?? 0), 1);
  const bw = w / n - 2;
  return (
    <svg width={w} height={h} aria-hidden>
      {values.map((v, i) => {
        const bh = v ? Math.max(2, (v / max) * (h - 2)) : 1;
        return <rect key={i} x={i * (bw + 2)} y={h - bh} width={bw} height={bh} rx="1.5" className={cn(v && target && v >= target ? "fill-live" : v ? "fill-accent/80" : "fill-line")} />;
      })}
      {target ? <line x1="0" x2={w} y1={h - (target / max) * (h - 2)} y2={h - (target / max) * (h - 2)} className="stroke-live/60" strokeDasharray="3 2" /> : null}
    </svg>
  );
}

function Scale({ value, onPick, low, high }: { value: number | null; onPick: (v: number) => void; low: string | null; high: string | null }) {
  return (
    <div>
      <div className="flex gap-1.5">
        {[1, 2, 3, 4, 5].map((v) => (
          <button key={v} type="button" onClick={() => onPick(v)} aria-pressed={value === v} className={cn("h-10 flex-1 rounded-btn border text-sm font-bold transition", value === v ? "border-accent bg-accent text-ink" : "border-line-strong text-fg-muted hover:border-fg-faint hover:text-fg")}>
            {v}
          </button>
        ))}
      </div>
      {(low || high) && (
        <div className="mt-0.5 flex justify-between font-mono text-[10px] text-fg-faint">
          <span>{low}</span>
          <span>{high}</span>
        </div>
      )}
    </div>
  );
}

/** "How are you?" — every check-in metric at once. */
function CheckIn({ metrics }: { metrics: TrackerView[] }) {
  const router = useRouter();
  const [vals, setVals] = useState<Record<string, number>>({});
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  if (!metrics.length) return null;
  const lastAt = metrics.map((m) => m.last?.at).filter(Boolean).sort().at(-1);
  return (
    <section id="checkin" className="mt-6 rounded-card border border-accent/40 bg-accent/5 p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-2xl font-extrabold">How are you?</h2>
        <span className="font-mono text-[11px] text-fg-muted">{lastAt ? `last check-in ${ago(lastAt)}` : "first check-in"}</span>
      </div>
      <p className="text-sm text-fg-muted">Tap what fits right now — skip any you like. 1 = low, 5 = high.</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {metrics.map((m) => (
          <div key={m.id}>
            <p className="mb-1 flex items-center justify-between text-sm font-semibold">
              <span>
                {m.emoji} {m.name}
              </span>
              <span className="font-mono text-[10px] font-normal text-fg-faint">today {fmt(m.today)}</span>
            </p>
            <Scale value={vals[m.id] ?? null} onPick={(v) => setVals((x) => (x[m.id] === v ? (({ [m.id]: _, ...rest }) => rest)(x) : { ...x, [m.id]: v }))} low={m.lowLabel} high={m.highLabel} />
          </div>
        ))}
      </div>
      <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="Anything behind it? (optional) — e.g. slept badly, big meeting" className="mt-4 h-10 w-full rounded-btn border border-line-strong bg-base px-3 text-sm outline-none focus:border-accent" />
      <div className="mt-3 flex items-center gap-3">
        <button
          type="button"
          disabled={pending || !Object.keys(vals).length}
          onClick={() =>
            start(async () => {
              const res = await checkInAction(vals, note || null);
              if (!res.ok) return setMsg(res.error);
              setVals({});
              setNote("");
              setMsg(`✓ Logged ${Object.keys(vals).length}. Thanks for checking in.`);
              router.refresh();
            })
          }
          className="rounded-btn bg-accent px-5 py-2 text-sm font-semibold text-ink disabled:opacity-40"
        >
          {pending ? "Saving…" : "Save check-in"}
        </button>
        {msg && <span className="text-sm text-live">{msg}</span>}
      </div>
    </section>
  );
}

function ReminderEditor({ t, onDone }: { t: TrackerView; onDone: () => void }) {
  const r = t.remind ?? {};
  const [mode, setMode] = useState<"none" | "every" | "times">(r.every ? "every" : r.times?.length ? "times" : "none");
  const [every, setEvery] = useState(r.every ?? 120);
  const [from, setFrom] = useState(r.from ?? "09:00");
  const [to, setTo] = useState(r.to ?? "21:00");
  const [times, setTimes] = useState((r.times ?? ["08:00"]).join(", "));
  const [nag, setNag] = useState(!!r.nag);
  const [target, setTarget] = useState(t.target ?? "");
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const field = "h-9 rounded-btn border border-line-strong bg-base px-2 text-sm";
  const save = () =>
    start(async () => {
      let remind: Remind | null = null;
      if (mode === "every") remind = { every: Number(every), from, to };
      if (mode === "times") remind = { times: times.split(/[,\s]+/).map((x) => x.trim()).filter((x) => /^\d{2}:\d{2}$/.test(x)), nag };
      const res = await updateTrackerAction(t.id, { remind, ...(t.kind === "count" || t.kind === "amount" ? { target: target === "" ? null : Number(target) } : {}) });
      if (!res.ok) return setErr(res.error);
      onDone();
    });
  return (
    <div className="mt-3 flex flex-col gap-2 rounded-btn border border-line-strong p-3 text-sm">
      <div className="flex flex-wrap gap-2">
        {(["none", "every", "times"] as const).map((m) => (
          <button key={m} type="button" onClick={() => setMode(m)} className={cn("rounded-full border px-3 py-1 text-xs font-semibold", mode === m ? "border-accent text-accent" : "border-line-strong text-fg-muted")}>
            {m === "none" ? "No reminder" : m === "every" ? "Every few hours" : "At set times"}
          </button>
        ))}
      </div>
      {mode === "every" && (
        <div className="flex flex-wrap items-center gap-2">
          every
          <select value={every} onChange={(e) => setEvery(Number(e.target.value))} className={field}>
            {[30, 60, 90, 120, 180, 240].map((m) => (
              <option key={m} value={m}>
                {m < 60 ? `${m} min` : `${m / 60} h`}
              </option>
            ))}
          </select>
          from <input type="time" value={from} onChange={(e) => setFrom(e.target.value)} className={field} /> to <input type="time" value={to} onChange={(e) => setTo(e.target.value)} className={field} />
        </div>
      )}
      {mode === "times" && (
        <div className="flex flex-col gap-2">
          <input value={times} onChange={(e) => setTimes(e.target.value)} placeholder="08:00, 20:00" className={field} />
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={nag} onChange={(e) => setNag(e.target.checked)} className="h-4 w-4 accent-[var(--color-accent)]" />
            Keep reminding every 15 min (up to an hour) until I log it
          </label>
        </div>
      )}
      {(t.kind === "count" || t.kind === "amount") && (
        <label className="flex items-center gap-2">
          Daily goal <input type="number" min={0} value={target} onChange={(e) => setTarget(e.target.value)} className={cn(field, "w-20")} /> {t.unit ?? ""}
          <span className="text-xs text-fg-faint">(reminders stop once you reach it)</span>
        </label>
      )}
      {err && <p className="text-stop">{err}</p>}
      <div className="flex gap-2">
        <button type="button" disabled={pending} onClick={save} className="rounded-btn bg-accent px-4 py-1.5 font-semibold text-ink">
          Save
        </button>
        <button type="button" onClick={onDone} className="px-3 text-fg-muted">
          Cancel
        </button>
      </div>
    </div>
  );
}

function TrackerCard({ t }: { t: TrackerView }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [flash, setFlash] = useState("");
  const [pending, start] = useTransition();
  const logIt = (v: number) =>
    start(async () => {
      const res = await logTrackerAction(t.id, v);
      setFlash(res.ok ? "✓" : res.error);
      setTimeout(() => setFlash(""), 1500);
      router.refresh();
    });
  const pct = t.target && t.today ? Math.min(100, (t.today / t.target) * 100) : 0;
  const r = t.remind;
  return (
    <section id={t.id} className="rounded-card border border-line bg-base-2 p-4" aria-busy={pending}>
      <header className="flex items-start justify-between gap-2">
        <h3 className="font-semibold">
          <span className="mr-1 text-xl">{t.emoji ?? "•"}</span>
          {t.name}
          {t.private && <span className="ml-2 rounded-full bg-surface px-2 py-0.5 font-mono text-[10px] text-fg-muted">private</span>}
        </h3>
        <span className="text-right font-mono text-xs text-fg-muted">
          {t.kind === "scale" ? `avg ${fmt(t.today)}` : t.kind === "check" ? (t.todayCount ? "✓ today" : "not yet") : `${fmt(t.today ?? 0)}${t.target ? ` / ${t.target}` : ""} ${t.unit ?? ""}`}
          <span className="block text-[10px] text-fg-faint">{t.last ? ago(t.last.at) : "never"}</span>
        </span>
      </header>
      {t.target ? (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line-strong">
          <div className={cn("h-full rounded-full transition-[width]", pct >= 100 ? "bg-live" : "bg-accent")} style={{ width: `${pct}%` }} />
        </div>
      ) : null}
      <div className="mt-3">
        {t.kind === "scale" ? (
          <Scale value={null} onPick={logIt} low={t.lowLabel} high={t.highLabel} />
        ) : (
          <button type="button" onClick={() => logIt(t.kind === "amount" ? t.step : 1)} className={cn("h-12 w-full rounded-btn font-display text-lg font-extrabold transition active:scale-[.98]", t.kind === "check" && t.todayCount ? "border border-live/60 text-live" : "bg-accent text-ink")}>
            {t.kind === "check" ? (t.todayCount ? "✓ Logged — log again" : "✓ Taken") : t.kind === "amount" ? `+${fmt(t.step)} ${t.unit ?? ""}` : "+1"}
          </button>
        )}
      </div>
      <div className="mt-3 flex items-end justify-between gap-2">
        <Spark values={t.history} kind={t.kind} target={t.target} />
        <span className="flex gap-3 text-xs">
          {flash && <span className="text-live">{flash}</span>}
          {t.todayCount > 0 && (
            <button type="button" onClick={() => start(async () => void ((await undoTrackerAction(t.id)), router.refresh()))} className="text-fg-muted hover:text-fg">
              ↶ undo
            </button>
          )}
          <button type="button" onClick={() => setEditing((e) => !e)} className="text-fg-muted hover:text-fg" title="Reminders & goal">
            {r?.every ? `⏰ ${r.every / 60}h` : r?.times?.length ? `⏰ ${r.times.join(" ")}` : "⏰ off"}
          </button>
        </span>
      </div>
      {editing && (
        <ReminderEditor
          t={t}
          onDone={() => {
            setEditing(false);
            router.refresh();
          }}
        />
      )}
    </section>
  );
}

function NewTracker({ onDone }: { onDone: () => void }) {
  const [v, setV] = useState({ name: "", emoji: "", kind: "count" as "scale" | "count" | "amount" | "check", unit: "", target: "", step: "1", private: false });
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const field = "h-10 rounded-btn border border-line-strong bg-base px-3 text-sm outline-none focus:border-accent";
  return (
    <form
      className="flex flex-col gap-2 rounded-card border border-accent/40 bg-base-2 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const res = await createTrackerAction({
            name: v.name,
            emoji: v.emoji || null,
            kind: v.kind,
            unit: v.unit || null,
            target: v.target ? Number(v.target) : null,
            step: v.kind === "amount" ? Number(v.step) || 1 : 1,
            private: v.private,
            ...(v.kind === "scale" ? { lowLabel: "low", highLabel: "high" } : {}),
          });
          if (!res.ok) return setErr(res.error);
          onDone();
        });
      }}
    >
      <div className="flex gap-2">
        <input value={v.emoji} onChange={(e) => setV({ ...v, emoji: e.target.value })} maxLength={8} placeholder="🙂" aria-label="Emoji" className={cn(field, "w-14 text-center")} />
        <input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} maxLength={40} required placeholder="What do you want to count?" aria-label="Name" className={cn(field, "flex-1")} />
      </div>
      <div className="flex flex-wrap gap-2">
        {(
          [
            ["count", "+1 counter"],
            ["amount", "Amount + unit"],
            ["scale", "1–5 rating"],
            ["check", "Yes / done"],
          ] as const
        ).map(([k, label]) => (
          <button key={k} type="button" onClick={() => setV({ ...v, kind: k })} className={cn("rounded-full border px-3 py-1 text-xs font-semibold", v.kind === k ? "border-accent text-accent" : "border-line-strong text-fg-muted")}>
            {label}
          </button>
        ))}
      </div>
      {(v.kind === "amount" || v.kind === "count") && (
        <div className="flex flex-wrap gap-2">
          {v.kind === "amount" && <input value={v.unit} onChange={(e) => setV({ ...v, unit: e.target.value })} maxLength={12} placeholder="unit (ml, km, pages…)" className={cn(field, "w-40")} />}
          {v.kind === "amount" && <input value={v.step} onChange={(e) => setV({ ...v, step: e.target.value })} type="number" min={0} step="any" placeholder="per tap" className={cn(field, "w-28")} />}
          <input value={v.target} onChange={(e) => setV({ ...v, target: e.target.value })} type="number" min={0} step="any" placeholder="daily goal (optional)" className={cn(field, "w-44")} />
        </div>
      )}
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={v.private} onChange={(e) => setV({ ...v, private: e.target.checked })} className="h-4 w-4 accent-[var(--color-accent)]" />
        🔒 Private — only on this page, never in the Feed, widgets or notification text
      </label>
      {err && <p className="text-sm text-stop">{err}</p>}
      <div className="flex gap-2">
        <button disabled={pending} className="rounded-btn bg-accent px-4 py-2 text-sm font-semibold text-ink disabled:opacity-50">
          {pending ? "Adding…" : "Add tracker"}
        </button>
        <button type="button" onClick={onDone} className="px-3 text-sm text-fg-muted">
          Cancel
        </button>
      </div>
      <p className="text-xs text-fg-faint">Reminders and goals can be set on the card after adding.</p>
    </form>
  );
}

export function TrackView({ days, trackers, presets }: { days: string[]; trackers: TrackerView[]; presets: Preset[] }) {
  const router = useRouter();
  const [managing, setManaging] = useState(false);
  const [adding, setAdding] = useState(false);
  const [showPrivate, setShowPrivate] = useState(false);
  const [pending, start] = useTransition();
  useEffect(() => {
    try {
      setShowPrivate(localStorage.getItem("hq_track_private") === "1");
    } catch {
      /* storage blocked */
    }
  }, []);
  const togglePrivate = () => {
    setShowPrivate((s) => {
      try {
        localStorage.setItem("hq_track_private", s ? "0" : "1");
      } catch {
        /* storage blocked */
      }
      return !s;
    });
  };
  const checkin = trackers.filter((t) => t.group === "checkin" && t.kind === "scale");
  const others = trackers.filter((t) => !(t.group === "checkin" && t.kind === "scale"));
  const hiddenPrivate = others.filter((t) => t.private).length;
  const visible = others.filter((t) => showPrivate || !t.private);
  const enabledKeys = new Set(trackers.map((t) => t.key).filter(Boolean));

  return (
    <div className="flex flex-col gap-6" aria-busy={pending}>
      <CheckIn metrics={checkin} />

      {checkin.some((m) => m.history.some((v) => v !== null)) && (
        <section className="rounded-card border border-line p-4">
          <h2 className="mb-2 font-semibold">Last two weeks</h2>
          <ul className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
            {checkin.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-3 text-sm">
                <span className="w-32 truncate">
                  {m.emoji} {m.name}
                </span>
                <Spark values={m.history} kind="scale" target={null} />
              </li>
            ))}
          </ul>
          <p className="mt-2 font-mono text-[10px] text-fg-faint">
            {days[0]} → {days.at(-1)} · daily average, 1–5
          </p>
        </section>
      )}

      {GROUPS.map((g) => {
        const list = visible.filter((t) => (t.group === g.key || (g.key === "custom" && !["body", "health"].includes(t.group))) && !(t.group === "checkin" && t.kind === "scale"));
        if (!list.length) return null;
        return (
          <section key={g.key}>
            <h2 className="mb-2 font-display text-xl font-bold">{g.title}</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {list.map((t) => (
                <TrackerCard key={t.id} t={t} />
              ))}
            </div>
          </section>
        );
      })}

      {hiddenPrivate > 0 && (
        <button type="button" onClick={togglePrivate} className="self-start rounded-btn border border-line-strong px-4 py-2 text-sm text-fg-muted hover:text-fg">
          {showPrivate ? "🙈 Hide private trackers" : `🔒 Show ${hiddenPrivate} private tracker${hiddenPrivate > 1 ? "s" : ""}`}
        </button>
      )}

      <section className="rounded-card border border-line p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Trackers</h2>
          <div className="flex gap-2">
            <button type="button" onClick={() => setManaging((m) => !m)} className="rounded-btn border border-line-strong px-3 py-1.5 text-sm hover:border-accent">
              {managing ? "Done" : "Choose trackers"}
            </button>
            <button type="button" onClick={() => setAdding(true)} className="rounded-btn bg-accent px-3 py-1.5 text-sm font-semibold text-ink">
              ＋ Your own
            </button>
          </div>
        </div>
        {managing && (
          <div className="mt-3 flex flex-col gap-3">
            {["checkin", "body", "health", "custom"].map((g) => {
              const ps = presets.filter((p) => p.group === g);
              if (!ps.length) return null;
              return (
                <div key={g}>
                  <p className="mb-1 font-mono text-[10px] uppercase tracking-wider text-fg-muted">{g === "checkin" ? "Check-in" : g === "custom" ? "Private" : g}</p>
                  <div className="flex flex-wrap gap-2">
                    {ps.map((p) => {
                      const on = enabledKeys.has(p.key);
                      return (
                        <button key={p.key} type="button" onClick={() => start(async () => void ((await setPresetAction(p.key, !on)), router.refresh()))} aria-pressed={on} className={cn("rounded-full border px-3 py-1.5 text-sm transition", on ? "border-accent bg-accent/15 text-accent" : "border-line-strong text-fg-muted hover:text-fg")}>
                          {p.emoji} {p.name}
                          {p.private ? " 🔒" : ""}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
            <div>
              <p className="mb-1 font-mono text-[10px] uppercase tracking-wider text-fg-muted">Remove one of your own</p>
              <div className="flex flex-wrap gap-2">
                {trackers
                  .filter((t) => !t.key)
                  .map((t) => (
                    <button key={t.id} type="button" onClick={() => confirm(`Remove “${t.name}”? Its history is kept.`) && start(async () => void ((await archiveTrackerAction(t.id)), router.refresh()))} className="rounded-full border border-line-strong px-3 py-1.5 text-sm text-fg-muted hover:border-stop hover:text-stop">
                      {t.emoji} {t.name} ✕
                    </button>
                  ))}
              </div>
            </div>
          </div>
        )}
        {adding && (
          <div className="mt-3">
            <NewTracker
              onDone={() => {
                setAdding(false);
                router.refresh();
              }}
            />
          </div>
        )}
      </section>
    </div>
  );
}

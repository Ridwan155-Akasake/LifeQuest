"use client";

import { useState, useTransition } from "react";

import { addStarterRoutinesAction, archiveRoutineAction, createRoutineAction, resetRoutineAction, tickRoutineAction, updateRoutineAction } from "@/lib/actions";
import { cn } from "@/lib/cn";
import type { RoutineView } from "@/lib/routines";

/** Routine cards: tick items (optimistic), edit the list, reset, delete, add new. */
export function Routines({ routines }: { routines: RoutineView[] }) {
  const [adding, setAdding] = useState(false);
  const [pending, start] = useTransition();
  return (
    <div className="mt-6 flex flex-col gap-4">
      {routines.length === 0 && (
        <div className="rounded-card border border-dashed border-line-strong p-6 text-center">
          <p className="text-fg-muted">No routines yet.</p>
          <button type="button" disabled={pending} onClick={() => start(async () => void (await addStarterRoutinesAction()))} className="mt-3 rounded-btn bg-accent px-4 py-2 text-sm font-semibold text-ink disabled:opacity-50">
            {pending ? "…" : "Add starter routines (Morning, Leaving the house, Before bed, Shutdown)"}
          </button>
        </div>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        {routines.map((r) => (
          <RoutineCard key={r.id} r={r} />
        ))}
      </div>
      {adding ? (
        <RoutineForm onDone={() => setAdding(false)} />
      ) : (
        <button type="button" onClick={() => setAdding(true)} className="self-start rounded-btn border border-line-strong px-4 py-2 text-sm hover:border-accent">
          + New routine
        </button>
      )}
    </div>
  );
}

function RoutineCard({ r }: { r: RoutineView }) {
  const [ticked, setTicked] = useState<string[]>(r.ticked);
  const [editing, setEditing] = useState(false);
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const sig = r.ticked.join(",");
  const [lastSig, setLastSig] = useState(sig);
  if (sig !== lastSig) {
    setLastSig(sig);
    setTicked(r.ticked);
  }
  const done = r.items.length > 0 && ticked.length === r.items.length;

  const toggle = (itemId: string) => {
    const on = !ticked.includes(itemId);
    const next = on ? [...ticked, itemId] : ticked.filter((x) => x !== itemId);
    setTicked(next);
    start(async () => {
      const res = await tickRoutineAction(r.id, itemId, on);
      if (!res.ok) {
        setTicked(ticked);
        setMsg(res.error);
      } else if (res.data?.xp) setMsg(`🎉 ${r.name} done · +${res.data.xp} XP`);
    });
  };

  if (editing) return <RoutineForm r={r} onDone={() => setEditing(false)} />;

  return (
    <section className={cn("rounded-card border p-4 transition", done ? "border-live/50 bg-live/5" : "border-line bg-base-2")}>
      <header className="flex items-center gap-2">
        <span className="text-2xl" aria-hidden>
          {r.emoji ?? "☑"}
        </span>
        <h2 className="flex-1 text-lg font-semibold">{r.name}</h2>
        <span className={cn("font-mono text-xs font-semibold", done ? "text-live" : "text-fg-muted")}>
          {ticked.length}/{r.items.length}
        </span>
      </header>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line-strong">
        <div className={cn("h-full rounded-full transition-[width]", done ? "bg-live" : "bg-accent")} style={{ width: `${r.items.length ? (ticked.length / r.items.length) * 100 : 0}%` }} />
      </div>
      <ul className="mt-3 flex flex-col gap-1">
        {r.items.map((i) => {
          const on = ticked.includes(i.id);
          return (
            <li key={i.id}>
              <button type="button" onClick={() => toggle(i.id)} aria-pressed={on} className="flex w-full items-center gap-3 rounded-btn px-2 py-2 text-left hover:bg-surface">
                <span className={cn("grid h-6 w-6 shrink-0 place-items-center rounded-md border-2 text-xs font-bold", on ? "border-live bg-live text-ink" : "border-line-strong")}>{on ? "✓" : ""}</span>
                <span className={cn("text-sm", on && "text-fg-muted line-through decoration-fg-faint")}>{i.text}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {msg && (
        <p aria-live="polite" className="mt-2 text-sm text-live">
          {msg}
        </p>
      )}
      <footer className="mt-3 flex gap-3 border-t border-line pt-3 text-xs">
        <button type="button" disabled={pending} onClick={() => start(async () => void ((await resetRoutineAction(r.id)).ok && (setTicked([]), setMsg(""))))} className="text-fg-muted hover:text-fg">
          ↺ Start over
        </button>
        <button type="button" onClick={() => setEditing(true)} className="text-fg-muted hover:text-fg">
          ✎ Edit
        </button>
        <button
          type="button"
          onClick={() => confirm(`Delete the "${r.name}" routine?`) && start(async () => void (await archiveRoutineAction(r.id)))}
          className="ml-auto text-stop/80 hover:text-stop"
        >
          Delete
        </button>
      </footer>
    </section>
  );
}

function RoutineForm({ r, onDone }: { r?: RoutineView; onDone: () => void }) {
  const [name, setName] = useState(r?.name ?? "");
  const [emoji, setEmoji] = useState(r?.emoji ?? "");
  const [items, setItems] = useState(r ? r.items.map((i) => i.text).join("\n") : "");
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const field = "rounded-btn border border-line-strong bg-base px-3 text-sm outline-none focus:border-accent";
  return (
    <form
      className="flex flex-col gap-3 rounded-card border border-accent/40 bg-base-2 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        const list = items.split("\n").map((x) => x.trim()).filter(Boolean);
        start(async () => {
          const input = { name, emoji: emoji.trim() || null, items: list };
          const res = r ? await updateRoutineAction(r.id, input) : await createRoutineAction(input);
          if (!res.ok) return setErr(res.error);
          onDone();
        });
      }}
    >
      <div className="flex gap-2">
        <input value={emoji} onChange={(e) => setEmoji(e.target.value)} maxLength={8} placeholder="🌅" aria-label="Emoji" className={cn(field, "h-10 w-14 text-center")} />
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Routine name" aria-label="Routine name" required className={cn(field, "h-10 flex-1")} />
      </div>
      <textarea value={items} onChange={(e) => setItems(e.target.value)} rows={7} placeholder={"One item per line\nWater\nMeds\nKeys"} aria-label="Items, one per line" className={cn(field, "py-2")} />
      {err && <p className="text-sm text-stop">{err}</p>}
      <div className="flex gap-2">
        <button disabled={pending} className="rounded-btn bg-accent px-4 py-2 text-sm font-semibold text-ink disabled:opacity-50">
          {pending ? "Saving…" : "Save"}
        </button>
        <button type="button" onClick={onDone} className="rounded-btn px-4 py-2 text-sm text-fg-muted hover:text-fg">
          Cancel
        </button>
      </div>
    </form>
  );
}

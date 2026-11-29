"use client";

import { useState, useTransition } from "react";

import { addStepsAction, updateTaskAction } from "@/lib/actions";
import { breakDown } from "@/lib/breakdown";
import { cn } from "@/lib/cn";

type Props = {
  id: string;
  title: string;
  description: string | null;
  firstStep: string | null;
  why: string | null;
  needs: string | null;
  reward: string | null;
  energy: string | null;
  headsUpMin: number | null;
  hasTime: boolean;
  headsUpDefault: number;
};

const ENERGY = [
  { v: "low", label: "🪫 Low" },
  { v: "medium", label: "🔋 Some" },
  { v: "high", label: "⚡ High" },
];

/**
 * The ADHD helpers on a task: first tiny step, why, what to have ready, energy, reward,
 * notes and the heads-up before a timed task. Each field saves when you leave it.
 */
export function TaskDetails(p: Props) {
  const [err, setErr] = useState("");
  const [saved, setSaved] = useState("");
  const [pending, start] = useTransition();
  const [energy, setEnergy] = useState(p.energy);
  const [headsUp, setHeadsUp] = useState(p.headsUpMin);
  const save = (input: Record<string, unknown>, what: string) =>
    start(async () => {
      const res = await updateTaskAction(p.id, input);
      setErr(res.ok ? "" : res.error);
      if (res.ok) setSaved(what);
    });

  const label = "font-mono text-[10px] uppercase tracking-wider text-fg-muted";
  const input = "w-full rounded-btn border border-line-strong bg-base-2 px-3 py-2 text-sm outline-none placeholder:text-fg-faint focus:border-accent";
  const chip = (on: boolean) => cn("rounded-full border px-3 py-1.5 text-xs font-semibold transition", on ? "border-accent bg-accent/15 text-accent" : "border-line-strong text-fg-muted hover:text-fg");
  const text = (key: "firstStep" | "why" | "needs" | "reward" | "description", name: string, ph: string, value: string | null, rows = 1) => (
    <label className="flex flex-col gap-1">
      <span className={label}>{name}</span>
      {rows > 1 ? (
        <textarea defaultValue={value ?? ""} rows={rows} placeholder={ph} maxLength={20000} onBlur={(e) => e.target.value !== (value ?? "") && save({ [key]: e.target.value || null }, name)} className={input} />
      ) : (
        <input defaultValue={value ?? ""} placeholder={ph} maxLength={key === "firstStep" || key === "reward" ? 300 : 1000} onBlur={(e) => e.target.value !== (value ?? "") && save({ [key]: e.target.value || null }, name)} className={cn(input, "h-10 py-0")} />
      )}
    </label>
  );

  return (
    <section className="mt-6 rounded-card border border-line p-4" aria-busy={pending}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="font-semibold">Details</h2>
        <span aria-live="polite" className={cn("font-mono text-[11px]", err ? "text-stop" : "text-live")}>
          {err || (pending ? "Saving…" : saved ? `✓ ${saved.replace(/^\S+ /, "")} saved` : "")}
        </span>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="flex flex-col gap-3">
          {text("firstStep", "👣 First tiny step", "The 2-minute way in, e.g. open the doc", p.firstStep)}
          {text("why", "💡 Why it matters", "So that…", p.why)}
          {text("needs", "🎒 What I need ready", "Charger, ID, the invoice…", p.needs)}
          {text("reward", "🍬 Reward when done", "Boba, one episode…", p.reward)}
        </div>
        <div className="flex flex-col gap-3">
          <div>
            <p className={label}>Energy it needs</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {ENERGY.map((e) => (
                <button
                  key={e.v}
                  type="button"
                  aria-pressed={energy === e.v}
                  onClick={() => {
                    const next = energy === e.v ? null : e.v;
                    setEnergy(next);
                    save({ energy: next }, "Energy");
                  }}
                  className={chip(energy === e.v)}
                >
                  {e.label}
                </button>
              ))}
            </div>
          </div>
          {p.hasTime && (
            <div>
              <p className={label}>Heads-up before it</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {[0, 5, 15, 30, 60].map((m) => {
                  const on = (headsUp ?? p.headsUpDefault) === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      aria-pressed={on}
                      onClick={() => {
                        setHeadsUp(m);
                        save({ headsUpMin: m }, "Heads-up");
                      }}
                      className={chip(on)}
                    >
                      {m === 0 ? "None" : `${m} min`}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {text("description", "📝 Notes", "Links, addresses, what you tried…", p.description, 5)}
        </div>
      </div>
    </section>
  );
}

/** Add one or many tick-list items (paste a list: one per line), or ✨ Break it down. */
export function AddSteps({ taskId, title, quest }: { taskId: string; title: string; quest: boolean }) {
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const add = (titles: string[]) =>
    start(async () => {
      const res = await addStepsAction(taskId, titles);
      setErr(res.ok ? "" : res.error);
      if (res.ok) setText("");
    });
  const lines = text.split(/\n|;/).map((x) => x.trim()).filter(Boolean);
  return (
    <div className="mt-3">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (lines.length) add(lines);
        }}
      >
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              if (lines.length) add(lines);
            }
          }}
          rows={1}
          placeholder={quest ? "Add a step…" : "Add an item… (Shift+Enter for more lines, or paste a list)"}
          aria-label="New item"
          className="min-h-9 flex-1 resize-y rounded-btn border border-line-strong bg-base-2 px-3 py-1.5 text-sm outline-none focus:border-accent"
        />
        <button disabled={pending || !lines.length} className="rounded-btn border border-line-strong px-3 text-sm hover:border-accent disabled:opacity-50">
          {pending ? "…" : lines.length > 1 ? `Add ${lines.length}` : "Add"}
        </button>
      </form>
      <button type="button" disabled={pending} onClick={() => add(breakDown(title).steps)} className="mt-2 rounded-btn border border-accent/50 px-3 py-1.5 text-xs font-semibold text-accent hover:bg-accent/10 disabled:opacity-50">
        ✨ Break it down into small steps
      </button>
      {err && <p className="mt-1 text-sm text-stop">{err}</p>}
    </div>
  );
}

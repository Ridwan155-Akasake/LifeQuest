"use client";

import { useState, useTransition } from "react";

import { saveSettingsAction } from "@/lib/actions";
import { cn } from "@/lib/cn";
import type { Phrase } from "@/lib/domain";

const field = "h-9 rounded-btn border border-line-strong bg-base-2 px-2.5 text-sm outline-none focus:border-accent";

function useSave() {
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const save = (patch: Record<string, unknown>) =>
    start(async () => {
      const res = await saveSettingsAction(patch);
      setMsg(res.ok ? "Saved" : res.error);
    });
  return { msg, pending, save };
}

const describe = (p: Phrase) =>
  [
    p.set.energy && `${p.set.energy === "low" ? "🪫" : p.set.energy === "high" ? "⚡" : "🔋"} ${p.set.energy} energy`,
    p.set.estimateMin && `~${p.set.estimateMin} min`,
    p.set.priority && `${p.set.priority} priority`,
    p.set.space && `#${p.set.space}`,
    p.set.startNow && "▶ starts focus now",
    p.set.steps?.length && `☑ ${p.set.steps.length} steps`,
    p.remove && "(word removed from title)",
  ]
    .filter(Boolean)
    .join(" · ");

/** Key phrases: a word in a capture sets energy / time / priority / space / steps / starts focus. */
export function PhrasesEditor({ value, spaces }: { value: Phrase[]; spaces: { slug: string; name: string }[] }) {
  const [list, setList] = useState(value);
  const [draft, setDraft] = useState<Phrase>({ phrase: "", remove: false, set: {} });
  const [stepsText, setStepsText] = useState("");
  const { msg, pending, save } = useSave();
  const commit = (next: Phrase[]) => {
    setList(next);
    save({ phrases: next });
  };
  const add = () => {
    const phrase = draft.phrase.trim().toLowerCase();
    if (phrase.length < 2) return;
    const steps = stepsText.split(/\n|,/).map((x) => x.trim()).filter(Boolean);
    const set = { ...draft.set, ...(steps.length ? { steps } : {}) };
    commit([...list.filter((p) => p.phrase !== phrase), { phrase, remove: draft.remove, set }]);
    setDraft({ phrase: "", remove: false, set: {} });
    setStepsText("");
  };
  const upd = (k: keyof Phrase["set"], v: unknown) => setDraft((d) => ({ ...d, set: { ...d.set, [k]: v || undefined } }));

  return (
    <div className="flex flex-col gap-4" aria-busy={pending}>
      <p className="text-sm text-fg-muted">
        When a word or phrase shows up in what you type, HQ fills things in for you — like times already do. Built in: <code>~30m</code> <code>@low</code> <code>now!</code> <code>first:</code> <code>why:</code> <code>need:</code> <code>reward:</code> <code>list: a, b</code> <code>#work</code> <code>!</code>
      </p>
      <ul className="flex flex-col gap-1.5">
        {list.map((p) => (
          <li key={p.phrase} className="flex items-center gap-3 rounded-btn border border-line bg-base-2 px-3 py-2">
            <code className="rounded bg-surface px-1.5 py-0.5 text-sm text-accent">{p.phrase}</code>
            <span className="min-w-0 flex-1 truncate text-sm text-fg-muted">→ {describe(p) || "nothing yet"}</span>
            <button type="button" onClick={() => commit(list.filter((x) => x.phrase !== p.phrase))} className="text-xs text-stop/80 hover:text-stop">
              Remove
            </button>
          </li>
        ))}
      </ul>
      <div className="flex flex-col gap-2 rounded-btn border border-dashed border-line-strong p-3">
        <p className="text-sm font-semibold">Add a phrase</p>
        <div className="flex flex-wrap items-center gap-2">
          <input value={draft.phrase} onChange={(e) => setDraft({ ...draft, phrase: e.target.value })} maxLength={40} placeholder='e.g. "groceries"' aria-label="Phrase" className={cn(field, "w-40")} />
          <select value={draft.set.energy ?? ""} onChange={(e) => upd("energy", e.target.value)} aria-label="Energy" className={field}>
            <option value="">Energy —</option>
            <option value="low">🪫 Low</option>
            <option value="medium">🔋 Some</option>
            <option value="high">⚡ High</option>
          </select>
          <select value={draft.set.estimateMin ?? ""} onChange={(e) => upd("estimateMin", e.target.value ? Number(e.target.value) : undefined)} aria-label="Takes about" className={field}>
            <option value="">Time —</option>
            {[5, 10, 15, 30, 45, 60, 90, 120].map((m) => (
              <option key={m} value={m}>
                ~{m} min
              </option>
            ))}
          </select>
          <select value={draft.set.priority ?? ""} onChange={(e) => upd("priority", e.target.value)} aria-label="Priority" className={field}>
            <option value="">Priority —</option>
            <option value="high">High</option>
            <option value="urgent">Urgent</option>
          </select>
          <select value={draft.set.space ?? ""} onChange={(e) => upd("space", e.target.value)} aria-label="Space" className={field}>
            <option value="">Space —</option>
            {spaces.map((s) => (
              <option key={s.slug} value={s.slug}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={!!draft.set.startNow} onChange={(e) => upd("startNow", e.target.checked)} className="h-4 w-4 accent-[var(--color-accent)]" />
            Start focus right away
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={draft.remove} onChange={(e) => setDraft({ ...draft, remove: e.target.checked })} className="h-4 w-4 accent-[var(--color-accent)]" />
            Remove the phrase from the title
          </label>
        </div>
        <textarea value={stepsText} onChange={(e) => setStepsText(e.target.value)} rows={2} placeholder="Optional tick list it adds (comma or one per line): milk, eggs, bread" aria-label="Steps to add" className={cn(field, "h-auto py-2")} />
        <button type="button" onClick={add} disabled={draft.phrase.trim().length < 2} className="self-start rounded-btn bg-accent px-4 py-1.5 text-sm font-semibold text-ink disabled:opacity-40">
          Add phrase
        </button>
      </div>
      {msg && <p className="font-mono text-[11px] text-live">{msg}</p>}
    </div>
  );
}

/** Reward menu: shown after focus / a finished task. */
export function RewardsEditor({ value }: { value: string[] }) {
  const [list, setList] = useState(value);
  const [text, setText] = useState("");
  const { msg, pending, save } = useSave();
  const commit = (next: string[]) => {
    setList(next);
    save({ rewards: next });
  };
  return (
    <div className="flex flex-col gap-3" aria-busy={pending}>
      <p className="text-sm text-fg-muted">Small treats you actually like. After a task, HQ offers three at random (a little surprise keeps it fun). A task’s own reward always comes first.</p>
      <div className="flex flex-wrap gap-2">
        {list.map((r) => (
          <span key={r} className="flex items-center gap-1.5 rounded-full border border-line-strong py-1 pr-1.5 pl-3 text-sm">
            {r}
            <button type="button" onClick={() => commit(list.filter((x) => x !== r))} aria-label={`Remove ${r}`} className="grid h-5 w-5 place-items-center rounded-full text-fg-faint hover:bg-stop/15 hover:text-stop">
              ×
            </button>
          </span>
        ))}
      </div>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const t = text.trim();
          if (t && !list.includes(t)) commit([...list, t]);
          setText("");
        }}
      >
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={80} placeholder="Add a reward…" aria-label="New reward" className={cn(field, "flex-1")} />
        <button className="rounded-btn border border-line-strong px-3 text-sm hover:border-accent">Add</button>
      </form>
      {msg && <p className="font-mono text-[11px] text-live">{msg}</p>}
    </div>
  );
}

/** A plain on/off setting (streak freeze, lockdown). */
export function Toggle({ k, value, title, body, onToggle }: { k: "streakFreeze" | "lockdown"; value: boolean; title: string; body: React.ReactNode; onToggle?: (on: boolean) => void }) {
  const [on, setOn] = useState(value);
  const { msg, pending, save } = useSave();
  return (
    <label className="flex items-start gap-3" aria-busy={pending}>
      <input
        type="checkbox"
        checked={on}
        onChange={(e) => {
          setOn(e.target.checked);
          onToggle?.(e.target.checked);
          save({ [k]: e.target.checked });
        }}
        className="mt-1 h-4 w-4 accent-[var(--color-accent)]"
      />
      <span>
        <span className="font-semibold">{title}</span>
        <span className="block text-sm text-fg-muted">{body}</span>
        {msg && <span className="font-mono text-[11px] text-live">{msg}</span>}
      </span>
    </label>
  );
}

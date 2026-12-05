"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { CheckToggle, CopyButton } from "@/components/today/toggles";
import { archiveTaskAction, reorderStepsAction, updateTaskAction } from "@/lib/actions";
import { cn } from "@/lib/cn";
import { OUTCOME_LABEL } from "./outcome";

/** Click the title to rename it (tasks and quests). Enter saves, Esc cancels. */
export function TitleEdit({ id, title, closed }: { id: string; title: string; closed: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(title);
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const save = () => {
    const t = value.trim();
    if (!t || t === title) return setEditing(false);
    start(async () => {
      const res = await updateTaskAction(id, { title: t });
      if (!res.ok) return setErr(res.error);
      setEditing(false);
      router.refresh();
    });
  };
  if (editing) {
    return (
      <div className="mt-3">
        <input
          autoFocus
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => (e.key === "Enter" ? save() : e.key === "Escape" ? (setValue(title), setEditing(false)) : undefined)}
          onBlur={save}
          maxLength={200}
          disabled={pending}
          aria-label="Title"
          className="w-full rounded-btn border border-accent bg-base-2 px-3 py-2 font-display text-3xl font-extrabold outline-none"
        />
        {err && <p className="mt-1 text-sm text-stop">{err}</p>}
      </div>
    );
  }
  return (
    <h1 className={cn("group mt-3 font-display text-4xl font-extrabold", closed && "text-fg-muted line-through")}>
      <button type="button" onClick={() => setEditing(true)} title="Click to rename" className="text-left">
        {title}
        <span aria-hidden className="ml-2 align-middle text-base font-normal text-fg-faint opacity-0 transition group-hover:opacity-100">
          ✎
        </span>
      </button>
    </h1>
  );
}

type Step = { id: string; title: string; status: string; xp: number; claudePrompt: string | null; outcome: string | null };

/** Quest/task steps: tick them; ✎ Edit to rename, reorder (▲▼) or delete. */
export function StepsEditor({ parentId, steps }: { parentId: string; steps: Step[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [list, setList] = useState(steps);
  const [pending, start] = useTransition();
  const sig = steps.map((s) => `${s.id}:${s.status}:${s.title}`).join("|");
  const [lastSig, setLastSig] = useState(sig);
  if (sig !== lastSig) {
    setLastSig(sig);
    setList(steps);
  }

  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= list.length) return;
    const next = [...list];
    [next[i], next[j]] = [next[j]!, next[i]!];
    setList(next);
    start(async () => void (await reorderStepsAction(parentId, next.map((s) => s.id))));
  };
  const rename = (s: Step, title: string) => {
    const t = title.trim();
    if (!t || t === s.title) return;
    setList((l) => l.map((x) => (x.id === s.id ? { ...x, title: t } : x)));
    start(async () => void (await updateTaskAction(s.id, { title: t })));
  };
  const remove = (s: Step) => {
    if (!confirm(`Delete the step “${s.title}”?`)) return;
    setList((l) => l.filter((x) => x.id !== s.id));
    start(async () => {
      await archiveTaskAction(s.id);
      router.refresh();
    });
  };

  if (!list.length) return null;
  return (
    <div aria-busy={pending}>
      <div className="mb-2 flex justify-end">
        <button type="button" onClick={() => setEditing((e) => !e)} className={cn("rounded-btn px-3 py-1 text-xs font-semibold", editing ? "bg-accent text-ink" : "border border-line-strong text-fg-muted hover:text-fg")}>
          {editing ? "✓ Done editing" : "✎ Edit steps"}
        </button>
      </div>
      <ol className="flex flex-col gap-2">
        {list.map((s, i) => {
          const closed = s.status === "done" || s.status === "canceled";
          const o = s.outcome && s.outcome !== "done" ? OUTCOME_LABEL[s.outcome] : null;
          return (
            <li key={s.id} className="rounded-btn border border-line bg-base-2 p-3">
              {editing ? (
                <div className="flex items-center gap-2">
                  <span className="flex flex-col">
                    <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move up" className="px-1 text-xs text-fg-muted hover:text-fg disabled:opacity-30">
                      ▲
                    </button>
                    <button type="button" onClick={() => move(i, 1)} disabled={i === list.length - 1} aria-label="Move down" className="px-1 text-xs text-fg-muted hover:text-fg disabled:opacity-30">
                      ▼
                    </button>
                  </span>
                  <input defaultValue={s.title} onBlur={(e) => rename(s, e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} maxLength={200} aria-label="Step title" className="h-9 min-w-0 flex-1 rounded-btn border border-line-strong bg-base px-2 text-sm outline-none focus:border-accent" />
                  <button type="button" onClick={() => remove(s)} aria-label={`Delete ${s.title}`} className="rounded-btn px-2 py-1 text-sm text-stop/80 hover:bg-stop/10 hover:text-stop">
                    🗑
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex items-start gap-3">
                    <CheckToggle id={s.id} kind="step" checked={s.status === "done"} label={s.title} xp={s.xp} />
                    <span className={closed ? "text-fg-muted line-through decoration-fg-faint" : ""}>{s.title}</span>
                    {o && <span className={cn("ml-auto shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold", o.tone)}>{o.icon} {o.label}</span>}
                  </div>
                  {s.claudePrompt && (
                    <div className="mt-2 ml-8 flex items-start gap-2 rounded-btn border border-accent/20 bg-accent/5 px-3 py-2">
                      <p className="flex-1 text-sm text-fg-muted">
                        <span aria-hidden>💬 </span>
                        <span className="sr-only">Ask Claude: </span>
                        {s.claudePrompt}
                      </p>
                      <CopyButton text={s.claudePrompt} />
                    </div>
                  )}
                </>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

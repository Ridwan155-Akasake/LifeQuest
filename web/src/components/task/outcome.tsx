"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { usePlay, type PlayTask } from "@/components/play/play-provider";
import { finishTaskAction, reopenTaskAction } from "@/lib/actions";
import { cn } from "@/lib/cn";

type Outcome = "done" | "alternative" | "failed" | "abandoned";

const CHOICES: { v: Outcome; label: string; icon: string; tone: string; ask: string; placeholder: string; required?: boolean }[] = [
  { v: "done", label: "Done", icon: "✓", tone: "border-live/60 text-live", ask: "Anything worth remembering? (optional)", placeholder: "e.g. took longer than I thought" },
  { v: "alternative", label: "Done differently", icon: "↪", tone: "border-info/60 text-info", ask: "What happened instead?", placeholder: "e.g. called instead of emailing" },
  { v: "failed", label: "Didn’t work out", icon: "✗", tone: "border-warn/60 text-warn", ask: "What got in the way? (optional)", placeholder: "e.g. shop was closed" },
  { v: "abandoned", label: "Not doing it", icon: "🗑", tone: "border-stop/60 text-stop", ask: "Why let it go? (required)", placeholder: "e.g. no longer needed / someone else did it", required: true },
];

export const OUTCOME_LABEL: Record<string, { label: string; icon: string; tone: string }> = {
  done: { label: "Done", icon: "✓", tone: "bg-live/15 text-live" },
  alternative: { label: "Done differently", icon: "↪", tone: "bg-info/15 text-info" },
  failed: { label: "Didn’t work out", icon: "✗", tone: "bg-warn/15 text-warn" },
  abandoned: { label: "Let go", icon: "🗑", tone: "bg-stop/15 text-stop" },
};

/**
 * START / Done, plus "How did it go?": done · done differently · didn't work out · not doing it
 * (reason required), each with an optional next step. Works for tasks, steps and quests.
 */
export function OutcomeControl({ task, quest = false }: { task: PlayTask; quest?: boolean }) {
  const play = usePlay();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<Outcome>("alternative");
  const [note, setNote] = useState("");
  const [next, setNext] = useState("");
  const [msg, setMsg] = useState<{ text: string; tone: "ok" | "err" } | null>(null);
  const [pending, start] = useTransition();
  const c = CHOICES.find((x) => x.v === choice)!;

  const submit = () =>
    start(async () => {
      if (c.required && note.trim().length < 3) return setMsg({ text: "Say why in a few words — future you will want to know.", tone: "err" });
      const res = await finishTaskAction(task.id, { outcome: choice, note: note.trim() || null, nextStep: next.trim() || null });
      if (!res.ok || !res.data) return setMsg({ text: res.ok ? "Something went wrong" : res.error, tone: "err" });
      const d = res.data;
      setOpen(false);
      setNote("");
      setNext("");
      if (choice === "done" || choice === "alternative") play.celebrate({ title: task.title, xp: d.xp, boss: d.boss, player: d.player, treat: d.reward, nextDue: d.nextDue });
      else setMsg({ text: choice === "failed" ? `Trying counts: +${d.xp} XP.${d.nextDue ? " The next one is lined up." : ""}${d.next ? ` Next step added: “${d.next.title}”.` : ""}` : `Let go. One less thing on your plate.${d.next ? ` Next step added: “${d.next.title}”.` : ""}`, tone: "ok" });
      router.refresh();
    });

  return (
    <div className="mt-5">
      <div className="flex flex-wrap gap-2">
        {!quest && (
          <button type="button" onClick={() => play.start(task)} className="start-orb rounded-full px-6 py-2.5 font-display font-extrabold">
            ▶ START
          </button>
        )}
        <button type="button" onClick={() => play.complete(task)} className="rounded-full border border-live/50 px-5 py-2.5 font-semibold text-live hover:bg-live/10">
          Done ✓
        </button>
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className={cn("rounded-full border px-5 py-2.5 text-sm font-semibold transition", open ? "border-accent text-accent" : "border-line-strong text-fg-muted hover:text-fg")}>
          How did it go? ▾
        </button>
      </div>
      {open && (
        <div className="mt-3 flex flex-col gap-3 rounded-card border border-line-strong bg-base-2 p-4">
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Outcome">
            {CHOICES.map((x) => (
              <button key={x.v} type="button" role="radio" aria-checked={choice === x.v} onClick={() => setChoice(x.v)} className={cn("rounded-full border px-3 py-1.5 text-sm font-semibold transition", choice === x.v ? cn(x.tone, "bg-surface") : "border-line-strong text-fg-muted hover:text-fg")}>
                {x.icon} {x.label}
              </button>
            ))}
          </div>
          <label className="flex flex-col gap-1">
            <span className="font-mono text-[10px] uppercase tracking-wider text-fg-muted">{c.ask}</span>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={1000} placeholder={c.placeholder} className="rounded-btn border border-line-strong bg-base px-3 py-2 text-sm outline-none transition-all focus:border-accent focus:text-[15px]" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-mono text-[10px] uppercase tracking-wider text-fg-muted">➜ Next step (optional)</span>
            <input value={next} onChange={(e) => setNext(e.target.value)} maxLength={300} placeholder={quest ? "e.g. start the follow-up quest" : "e.g. call them back friday 3pm"} className="h-10 rounded-btn border border-line-strong bg-base px-3 text-sm outline-none focus:border-accent" />
          </label>
          <div className="flex gap-2">
            <button type="button" disabled={pending} onClick={submit} className="rounded-btn bg-accent px-5 py-2 text-sm font-semibold text-ink disabled:opacity-50">
              {pending ? "Saving…" : `Save · ${c.label}`}
            </button>
            <button type="button" onClick={() => setOpen(false)} className="rounded-btn px-3 py-2 text-sm text-fg-muted hover:text-fg">
              Cancel
            </button>
          </div>
        </div>
      )}
      {msg && (
        <p role="status" className={cn("mt-2 text-sm", msg.tone === "err" ? "text-stop" : "text-live")}>
          {msg.text}
        </p>
      )}
    </div>
  );
}

/** Shown on a closed task/quest: how it ended, the note, and Reopen. */
export function OutcomeBanner({ taskId, outcome, note }: { taskId: string; outcome: string | null; note: string | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const o = OUTCOME_LABEL[outcome ?? "done"] ?? OUTCOME_LABEL.done!;
  return (
    <div className="mt-4 flex flex-wrap items-start gap-3 rounded-card border border-line p-3">
      <span className={cn("rounded-full px-3 py-1 text-sm font-semibold", o.tone)}>
        {o.icon} {o.label}
      </span>
      <p className="min-w-0 flex-1 pt-1 text-sm text-fg-muted">{note || <span className="text-fg-faint">No note.</span>}</p>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            await reopenTaskAction(taskId);
            router.refresh();
          })
        }
        className="rounded-btn border border-line-strong px-3 py-1 text-sm hover:border-accent"
      >
        {pending ? "…" : "Reopen"}
      </button>
    </div>
  );
}

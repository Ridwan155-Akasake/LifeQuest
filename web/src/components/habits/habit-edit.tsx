"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { archiveTaskAction, updateTaskAction } from "@/lib/actions";
import { cn } from "@/lib/cn";

const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
const SHORT: Record<string, string> = { mon: "M", tue: "T", wed: "W", thu: "T", fri: "F", sat: "S", sun: "S" };
const LONG: Record<string, string> = { mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday" };

/** recurrence ("daily" | "weekdays" | "weekly:mon,wed") ⇄ the set of days it's due. */
export function daysOf(recurrence: string | null): Set<string> {
  if (!recurrence || recurrence === "daily") return new Set(DAYS);
  if (recurrence === "weekdays") return new Set(DAYS.slice(0, 5));
  if (recurrence.startsWith("weekly:")) return new Set(recurrence.slice(7).split(",").map((s) => s.trim()));
  return new Set(DAYS);
}
function recurrenceOf(days: Set<string>): string {
  if (days.size === 7) return "daily";
  if (days.size === 5 && DAYS.slice(0, 5).every((d) => days.has(d))) return "weekdays";
  return `weekly:${DAYS.filter((d) => days.has(d)).join(",")}`;
}

/** One habit: name, which days, space, delete. Saves as you change it. */
export function HabitEdit({
  habit,
  spaces,
  afterDelete,
}: {
  habit: { id: string; title: string; recurrence: string | null; spaceId: string | null };
  spaces: { id: string; name: string }[];
  afterDelete?: string;
}) {
  const router = useRouter();
  const [title, setTitle] = useState(habit.title);
  const [days, setDays] = useState(() => daysOf(habit.recurrence));
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const save = (input: Record<string, unknown>) =>
    start(async () => {
      const r = await updateTaskAction(habit.id, input);
      setError(r.ok ? "" : r.error);
      if (r.ok) router.refresh();
    });

  const toggle = (d: string) => {
    const next = new Set(days);
    if (next.has(d)) next.delete(d);
    else next.add(d);
    if (next.size === 0) return setError("Pick at least one day.");
    setDays(next);
    save({ recurrence: recurrenceOf(next) });
  };

  return (
    <div className="flex flex-col gap-2 rounded-card border border-line p-3" aria-busy={pending}>
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={() => title.trim() && title.trim() !== habit.title && save({ title: title.trim() })}
          onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
          maxLength={200}
          aria-label="Habit name"
          className="h-9 min-w-0 flex-1 rounded-btn border border-line-strong bg-base-2 px-3 text-sm font-semibold outline-none focus:border-accent"
        />
        <select defaultValue={habit.spaceId ?? ""} onChange={(e) => save({ spaceId: e.target.value || null })} aria-label="Space" className="h-9 rounded-btn border border-line-strong bg-base-2 px-2 text-sm outline-none focus:border-accent">
          {!habit.spaceId && <option value="">—</option>}
          {spaces.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() =>
            confirm(`Delete the habit “${habit.title}”? Its history stays in your XP.`) &&
            start(async () => {
              const r = await archiveTaskAction(habit.id);
              if (!r.ok) return setError(r.error);
              if (afterDelete) router.push(afterDelete);
              else router.refresh();
            })
          }
          className="h-9 rounded-btn px-2 text-sm text-stop hover:bg-stop/10"
        >
          Delete
        </button>
      </div>
      <div className="flex items-center gap-1.5" role="group" aria-label="Days">
        {DAYS.map((d) => (
          <button
            key={d}
            type="button"
            aria-pressed={days.has(d)}
            aria-label={LONG[d]}
            title={LONG[d]}
            onClick={() => toggle(d)}
            className={cn("h-8 w-8 rounded-full border text-xs font-semibold transition", days.has(d) ? "border-accent bg-accent text-ink" : "border-line-strong text-fg-muted hover:border-accent")}
          >
            {SHORT[d]}
          </button>
        ))}
        <span className="ml-2 font-mono text-[11px] text-fg-faint">{days.size === 7 ? "every day" : days.size === 5 && DAYS.slice(0, 5).every((d) => days.has(d)) ? "weekdays" : `${days.size}× a week`}</span>
      </div>
      {error && (
        <p role="alert" className="text-sm text-stop">
          {error}
        </p>
      )}
    </div>
  );
}

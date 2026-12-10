import { HabitEdit } from "@/components/habits/habit-edit";
import { AddHabit } from "@/components/today/add-habit";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";

export const metadata = { title: "Habits" };

/** Daily habits: rename, change which days, move to another space, delete, add new ones. */
export default async function HabitsPage() {
  await requireUser(); // redirect before any data is read
  const [habits, spaces] = await Promise.all([
    db.task.findMany({ where: { kind: "habit", archivedAt: null }, orderBy: [{ order: "asc" }, { createdAt: "asc" }], select: { id: true, title: true, recurrence: true, spaceId: true } }),
    db.space.findMany({ where: { archivedAt: null }, orderBy: [{ order: "asc" }, { createdAt: "asc" }], select: { id: true, name: true } }),
  ]);
  return (
    <div className="mx-auto mt-4 max-w-3xl">
      <p className="font-mono text-[11px] uppercase tracking-widest text-fg-faint">Small things, most days</p>
      <h1 className="mt-1 font-display text-4xl font-extrabold">Habits</h1>
      <p className="mt-1 text-sm text-fg-muted">Tick them on the home screen. Here you can rename them, pick which days they show up, or delete them. Changes save by themselves.</p>
      <div className="mt-6 flex flex-col gap-3">
        {habits.length === 0 && <p className="text-fg-faint">No habits yet. Add one below.</p>}
        {habits.map((h) => (
          <HabitEdit key={h.id} habit={h} spaces={spaces} />
        ))}
      </div>
      <section className="mt-8 rounded-card border border-line p-4">
        <h2 className="font-semibold">Add a habit</h2>
        <AddHabit />
      </section>
    </div>
  );
}

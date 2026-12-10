import Link from "next/link";

import { ArcnirImportButton } from "@/components/settings/arcnir";
import { TaskRow } from "@/components/today/task-row";
import { arcnirFor } from "@/lib/arcnir";
import { addDays } from "@/lib/dates";
import { getScope, inScope } from "@/lib/scope";
import { getAllOpen, type TodayItem } from "@/lib/work";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Plan" };

/** Everything open, grouped by when — so a task due in 3 weeks is never out of sight. */
export default async function AllTasksPage() {
  await requireUser(); // redirect before any data is read
  const { today, items } = await getAllOpen(inScope(await getScope()));
  const tomorrow = addDays(today, 1);
  const week = addDays(today, 7);
  const month = addDays(today, 30);

  const groups: [string, TodayItem[]][] = [
    ["Overdue", items.filter((t) => t.dueOn && t.dueOn < today)],
    ["Today", items.filter((t) => t.dueOn === today)],
    // Planning the next day: anything added with "tomorrow" lands here, apart from the week.
    ["Tomorrow", items.filter((t) => t.dueOn === tomorrow)],
    ["Next 7 days", items.filter((t) => t.dueOn && t.dueOn > tomorrow && t.dueOn <= week)],
    ["Next 30 days", items.filter((t) => t.dueOn && t.dueOn > week && t.dueOn <= month)],
    ["Later", items.filter((t) => t.dueOn && t.dueOn > month)],
    ["No date", items.filter((t) => !t.dueOn)],
  ];

  return (
    <div className="mx-auto mt-4 flex max-w-3xl flex-col gap-8">
      <header>
        <h1 className="font-display text-4xl font-extrabold">Plan</h1>
        <p className="mt-1 font-mono text-[11px] text-fg-faint">{items.length} open · repeating tasks show their next date</p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Link href="/calendar" className="rounded-btn border border-line-strong px-3 py-1.5 text-xs font-semibold text-fg-muted hover:border-accent hover:text-fg">
            Calendar view →
          </Link>
          {(await arcnirFor()) && <ArcnirImportButton compact />}
        </div>
      </header>
      {items.length === 0 && <p className="text-fg-faint">Nothing open. Add something in the box above.</p>}
      {groups
        .filter(([, list]) => list.length > 0)
        .map(([title, list]) => (
          <section key={title}>
            <h2 className={title === "Overdue" ? "mb-2 text-lg font-semibold text-stop" : "mb-2 text-lg font-semibold"}>
              {title} <span className="font-mono text-[11px] font-normal text-fg-faint">{list.length}</span>
            </h2>
            <ul className="flex flex-col gap-2">
              {list.map((t) => (
                <TaskRow key={t.id} item={t} today={today} showSchedule={!t.dueOn && !t.parent} />
              ))}
            </ul>
          </section>
        ))}
    </div>
  );
}

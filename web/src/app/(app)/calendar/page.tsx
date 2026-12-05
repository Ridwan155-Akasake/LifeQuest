import Link from "next/link";

import { SpaceTag } from "@/components/views/shared";
import { addDays, formatClock, fromDbDate, localNow, todayISO, toDbDate, zonedToUtc } from "@/lib/dates";
import { db } from "@/lib/db";
import { CLOSED } from "@/lib/domain";
import { eventsBetween, gcalFor } from "@/lib/gcal";
import { getScope, inScope } from "@/lib/scope";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Calendar" };

const DAYS = 14;
const hhmm = (d: Date) => {
  const m = localNow(undefined, d).minutes;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

type Item = { key: string; time: string | null; end?: string; title: string; kind: "event" | "task"; href?: string; external?: boolean; color?: string | null; note?: string; space?: { slug: string; name: string; color: string } | null; done?: boolean };

/** Next two weeks: Google events and HQ tasks together, day by day. */
export default async function CalendarPage() {
  await requireUser(); // redirect before any data is read
  const today = todayISO();
  const scope = inScope(await getScope());
  const from = zonedToUtc(today, "00:00");
  const to = zonedToUtc(addDays(today, DAYS), "00:00");
  const [events, tasks, accounts] = await Promise.all([
    eventsBetween(from, to),
    db.task.findMany({
      where: { AND: [scope], archivedAt: null, kind: { in: ["task", "step", "job", "quest"] }, dueOn: { gte: toDbDate(today), lt: toDbDate(addDays(today, DAYS)) } },
      orderBy: [{ dueOn: "asc" }, { dueTime: "asc" }],
      select: { id: true, title: true, dueOn: true, dueTime: true, status: true, space: { select: { slug: true, name: true, color: true } } },
    }),
    db.calendarAccount.count(),
  ]);

  const byDay = new Map<string, Item[]>();
  const put = (day: string, it: Item) => byDay.set(day, [...(byDay.get(day) ?? []), it]);
  for (const e of events) {
    const day = localNow(undefined, e.start).date;
    put(day < today ? today : day, { key: e.id, time: e.allDay ? null : hhmm(e.start), end: e.allDay ? undefined : hhmm(e.end), title: e.title, kind: "event", href: e.link ?? undefined, external: true, color: e.color, note: e.location ?? e.account.email });
  }
  for (const t of tasks) put(fromDbDate(t.dueOn!), { key: t.id, time: t.dueTime, title: t.title, kind: "task", href: `/task/${t.id}`, space: t.space, done: CLOSED.includes(t.status) });

  const days = Array.from({ length: DAYS }, (_, i) => addDays(today, i));
  const label = (d: string) => (d === today ? "Today" : d === addDays(today, 1) ? "Tomorrow" : new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" }));

  return (
    <div className="mx-auto mt-4 flex max-w-3xl flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-4xl font-extrabold">Calendar</h1>
          <p className="mt-1 text-sm text-fg-muted">Next two weeks: Google events and HQ tasks together.</p>
        </div>
        <Link href="/settings#calendar" className="text-sm text-fg-faint underline underline-offset-4 hover:text-fg">
          {(await gcalFor()) ? (accounts ? "Calendar settings" : "Connect Google Calendar") : "Set up Google Calendar"}
        </Link>
      </header>
      {days.map((d) => {
        const items = (byDay.get(d) ?? []).sort((a, b) => (a.time ?? "").localeCompare(b.time ?? ""));
        return (
          <section key={d}>
            <h2 className={d === today ? "mb-2 font-mono text-[11px] tracking-widest text-accent uppercase" : "mb-2 font-mono text-[11px] tracking-widest text-fg-faint uppercase"}>{label(d)}</h2>
            {items.length === 0 ? (
              <p className="border-b border-line pb-3 text-sm text-fg-faint">Free</p>
            ) : (
              <ul>
                {items.map((it) => (
                  <li key={it.key} className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-3 border-b border-line py-2">
                    <span className="pt-0.5 font-mono text-xs text-fg-faint tabular-nums">{it.time ? formatClock(it.time).replace(" ", "") : it.kind === "event" ? "all day" : "any time"}</span>
                    <div className="min-w-0">
                      <p className={it.done ? "truncate text-fg-faint line-through" : "truncate"}>
                        {it.kind === "event" ? (
                          <span className="mr-2 inline-block h-2 w-2 rounded-full align-middle" style={{ background: it.color ?? "var(--color-info)" }} aria-hidden />
                        ) : (
                          <span className="mr-2 font-mono text-[10px] text-accent">HQ</span>
                        )}
                        {it.href ? (
                          <a href={it.href} {...(it.external ? { target: "_blank", rel: "noreferrer" } : {})} className="hover:text-accent">
                            {it.title}
                          </a>
                        ) : (
                          it.title
                        )}
                      </p>
                      <p className="flex items-center gap-2 text-[11px] text-fg-faint">
                        {it.end && it.time && `until ${formatClock(it.end)}`}
                        {it.note && <span className="truncate">{it.note}</span>}
                        <SpaceTag space={it.space ?? null} />
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}

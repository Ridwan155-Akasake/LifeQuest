import "server-only";
import type { Prisma } from "@prisma/client";

import { db } from "./db";
import { addDays, formatClock, fromDbDate, localNow, recurrenceLabel, relativeDue, todayISO, toDbDate, zonedToUtc } from "./dates";
import { CLOSED } from "./domain";
import { getToday, type TodayItem } from "./work";
import { getEnergy } from "./energy";
import { listRoutines } from "./routines";
import { getSettings } from "./scope";
import { levelFor, streakFor } from "./xp";

/**
 * The game + focus layer (redesign R1/R3): player level/streak, bosses, focus sessions,
 * the "one thing now" queue, the day timeline and the activity feed. Read models only,
 * plus focus start/end — task status still changes only in work.ts.
 */

export type SpaceTag = { slug: string; name: string; color: string } | null;

// ── Player ───────────────────────────────────────────────────────────────────

const TITLES = ["Rookie", "Starter", "Task Knight", "Finisher", "Momentum Mage", "Deadline Slayer", "Quest Captain", "Legend of Done"];

export type Player = {
  totalXp: number;
  level: number;
  intoLevel: number;
  levelSpan: number;
  toNext: number;
  title: string;
  streak: number;
  aliveToday: boolean;
  /** Missed days the streak freeze covered (newest first). */
  frozen: string[];
  bossesDefeated: number;
  finished: number;
};

export async function getPlayer(): Promise<Player> {
  const today = todayISO();
  const [sum, days, bosses, finished, settings] = await Promise.all([
    db.activity.aggregate({ _sum: { xp: true } }),
    db.activity.groupBy({ by: ["on"], where: { xp: { gt: 0 }, on: { gte: toDbDate(addDays(today, -400)) } } }),
    db.activity.count({ where: { type: "boss.defeated" } }),
    db.activity.count({ where: { type: "task.completed" } }),
    getSettings(),
  ]);
  const totalXp = Math.max(0, sum._sum.xp ?? 0);
  const lv = levelFor(totalXp);
  const st = streakFor(new Set(days.map((d) => fromDbDate(d.on))), today, settings.streakFreeze);
  return { totalXp, ...lv, title: TITLES[Math.min(lv.level, TITLES.length) - 1]!, streak: st.current, aliveToday: st.aliveToday, frozen: st.frozen, bossesDefeated: bosses, finished };
}

// ── Focus sessions ───────────────────────────────────────────────────────────

/** Start a focus timer. Any timer still running is closed as "stopped" first. */
export async function startFocus(taskId: string | null, minutes: number) {
  await db.focusSession.updateMany({ where: { endedAt: null }, data: { endedAt: new Date(), outcome: "stopped" } });
  // Pressing Start answers the task's reminder: the nagging stops.
  if (taskId) await db.task.updateMany({ where: { id: taskId }, data: { nagCount: 0, nagNextAt: null } });
  const s = await db.focusSession.create({ data: { taskId, plannedMin: minutes }, select: { id: true, startedAt: true, plannedMin: true } });
  return { id: s.id, startedAt: s.startedAt.toISOString(), plannedMin: s.plannedMin };
}

/** End a focus timer. Real focus earns a little XP (1 per 5 min, max 12) even when you got stuck. */
export async function endFocus(id: string, outcome: "done" | "stopped" | "stuck") {
  const s = await db.focusSession.findUnique({ where: { id } });
  if (!s) throw new Error("That focus session is gone");
  if (s.endedAt) return { minutes: 0, xp: 0 };
  const endedAt = new Date();
  const minutes = Math.max(0, Math.round((endedAt.getTime() - s.startedAt.getTime()) / 60_000));
  const xp = outcome === "stopped" ? 0 : Math.min(12, Math.floor(minutes / 5));
  await db.$transaction(async (tx) => {
    await tx.focusSession.update({ where: { id }, data: { endedAt, outcome } });
    await tx.activity.create({ data: { taskId: s.taskId, type: "focus.ended", xp, on: toDbDate(todayISO()), data: { minutes, outcome, planned: s.plannedMin } } });
  });
  return { minutes, xp };
}

// ── Bosses (overdue tasks) ───────────────────────────────────────────────────

export type Boss = { id: string; title: string; daysOverdue: number; priority: string; space: SpaceTag; hits: { id: string; title: string; done: boolean }[] };

export async function getBosses(scope: Prisma.TaskWhereInput, take = 6): Promise<Boss[]> {
  const today = todayISO();
  const rows = await db.task.findMany({
    where: { AND: [scope], archivedAt: null, kind: { in: ["task", "quest", "job"] }, status: { notIn: [...CLOSED] }, dueOn: { lt: toDbDate(today) } },
    orderBy: { dueOn: "asc" },
    take,
    select: {
      id: true,
      title: true,
      priority: true,
      dueOn: true,
      space: { select: { slug: true, name: true, color: true } },
      steps: { where: { archivedAt: null }, orderBy: { order: "asc" }, select: { id: true, title: true, status: true } },
    },
  });
  return rows.map((t) => ({
    id: t.id,
    title: t.title,
    priority: t.priority,
    space: t.space,
    daysOverdue: Math.round((toDbDate(today).getTime() - t.dueOn!.getTime()) / 86_400_000),
    hits: t.steps.map((s) => ({ id: s.id, title: s.title, done: s.status === "done" })),
  }));
}

// ── "One thing now" queue ────────────────────────────────────────────────────

export type NowItem = {
  id: string;
  title: string;
  kind: "task" | "habit";
  reason: string;
  tone: "stop" | "warn" | "muted";
  context: string | null;
  priority: string;
  estimateMin: number | null;
  energy: string | null;
  firstStep: string | null;
  space: SpaceTag;
  steps: { id: string; title: string; done: boolean }[];
};

/** "You have 40 min before the dentist" — the ADHD waiting-mode trap, made useful. */
export type Waiting = { title: string; at: string; minutes: number; fits: NowItem[] };

const RANK: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3 };
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

// ── Feed ─────────────────────────────────────────────────────────────────────

export type FeedGroup = "done" | "reminders" | "telegram" | "other";
export type FeedEntry = {
  id: string;
  at: string;
  day: string;
  time: string;
  type: string;
  group: FeedGroup;
  text: string;
  body: string | null;
  channel: string | null;
  xp: number;
  taskId: string | null;
  space: SpaceTag;
};

// vault.imported is left out: one import writes a row per quest, which would flood the feed.
// digest.sent too: the digest itself is a FeedItem now (with what it said).
const FEED_TYPES = ["task.completed", "task.reopened", "task.created", "habit.checked", "boss.defeated", "focus.ended", "task.alternative", "task.failed", "task.abandoned"];

const ITEM_TEXT: Record<string, (title: string) => string> = {
  reminder: (t) => `Reminder: ${t}`,
  nag: (t) => `Nudged again: ${t}`,
  checkin: (t) => t,
  digest: (t) => t,
  receipt: (t) => `✅ Telegram receipt — ${t}`,
  "telegram.in": (t) => t,
  "telegram.out": (t) => t,
  alert: (t) => `Alert: ${t}`,
  import: (t) => t,
  test: (t) => t,
};
const ITEM_GROUP: Record<string, FeedGroup> = { reminder: "reminders", nag: "reminders", checkin: "reminders", digest: "reminders", receipt: "telegram", "telegram.in": "telegram", "telegram.out": "telegram" };

/**
 * The Feed: what you did (Activity) and what HQ said or heard (FeedItem: reminders, nags,
 * check-ins, digests, Telegram receipts and chat), newest first. In a space, rows tied to a
 * task outside it are hidden; rows tied to no task (Telegram chat, digests) always show.
 */
export async function getFeed(scope: Prisma.TaskWhereInput, take = 60, before?: Date, group?: FeedGroup): Promise<FeedEntry[]> {
  const scoped = Object.keys(scope).length > 0;
  const wantActivity = !group || group === "done" || group === "other";
  const wantItems = !group || group !== "done";
  const [rows, items] = await Promise.all([
    wantActivity
      ? db.activity.findMany({
          where: {
            type: { in: group === "done" ? ["task.completed", "habit.checked", "boss.defeated", "task.alternative"] : group === "other" ? ["task.created", "task.reopened", "focus.ended", "task.failed", "task.abandoned"] : FEED_TYPES },
            ...(before ? { createdAt: { lt: before } } : {}),
            ...(scoped ? { OR: [{ taskId: null }, { task: { AND: [scope] } }] } : {}),
          },
          orderBy: { createdAt: "desc" },
          take,
          select: { id: true, type: true, xp: true, on: true, createdAt: true, data: true, taskId: true, task: { select: { title: true, space: { select: { slug: true, name: true, color: true } } } } },
        })
      : [],
    wantItems
      ? db.feedItem.findMany({
          where: {
            ...(before ? { at: { lt: before } } : {}),
            ...(group === "reminders" ? { kind: { in: ["reminder", "nag", "checkin", "digest"] } } : group === "telegram" ? { kind: { in: ["receipt", "telegram.in", "telegram.out"] } } : group === "other" ? { kind: { in: ["alert", "test", "import"] } } : {}),
          },
          orderBy: { at: "desc" },
          take,
        })
      : [],
  ]);

  // Space info for feed items tied to a task (and drop those outside the chosen space).
  const ids = [...new Set(items.map((i) => i.taskId).filter((x): x is string => !!x))];
  const tasks = ids.length ? await db.task.findMany({ where: { id: { in: ids }, ...(scoped ? { AND: [scope] } : {}) }, select: { id: true, space: { select: { slug: true, name: true, color: true } } } }) : [];
  const spaceOf = new Map(tasks.map((t) => [t.id, t.space]));

  const fromActivity = rows.map((a): FeedEntry => {
    const d = (a.data ?? {}) as Record<string, unknown>;
    const title = a.task?.title ?? "a task";
    const text =
      a.type === "task.completed"
        ? d.repeat
          ? `Finished “${title}” — repeats, next ${typeof d.next === "string" ? relativeDue(d.next, fromDbDate(a.on)).label.toLowerCase() : "soon"}`
          : `Finished “${title}”`
        : a.type === "task.alternative"
          ? `Done differently: “${title}”`
          : a.type === "task.failed"
            ? d.repeat
              ? `Didn’t work out this time: “${title}” — next one is lined up`
              : `Didn’t work out: “${title}” (+${a.xp} XP for trying)`
            : a.type === "task.abandoned"
              ? `Let go of “${title}”`
              : a.type === "task.reopened"
          ? `Reopened “${title}”`
          : a.type === "task.created"
            ? `Added “${title}”`
            : a.type === "habit.checked"
              ? `Habit done: ${title}`
              : a.type === "boss.defeated"
                ? `Boss defeated: “${title}”`
                : d.outcome === "stuck"
                  ? `Focused ${d.minutes} min on “${title}”, then got stuck`
                  : Number(d.minutes) < 1
                    ? `Started a focus on “${title}”`
                    : `Focused ${d.minutes} min on “${title}”`;
    const group: FeedGroup = ["task.completed", "habit.checked", "boss.defeated", "task.alternative"].includes(a.type) ? "done" : "other";
    const body = ["task.alternative", "task.failed", "task.abandoned"].includes(a.type) && typeof d.note === "string" ? d.note : null;
    return { id: a.id, at: a.createdAt.toISOString(), day: fromDbDate(a.on), time: formatClock(clockOf(a.createdAt)), type: a.type, group, text, body, channel: null, xp: a.xp, taskId: a.taskId, space: a.task?.space ?? null };
  });
  const fromItems = items
    .filter((i) => !i.taskId || !scoped || spaceOf.has(i.taskId))
    .map((i): FeedEntry => ({
      id: i.id,
      at: i.at.toISOString(),
      day: localNow(undefined, i.at).date,
      time: formatClock(clockOf(i.at)),
      type: i.kind,
      group: ITEM_GROUP[i.kind] ?? "other",
      text: (ITEM_TEXT[i.kind] ?? ((t: string) => t))(i.title),
      body: i.body,
      channel: i.channel,
      xp: 0,
      taskId: i.taskId,
      space: (i.taskId && spaceOf.get(i.taskId)) || null,
    }));
  return [...fromActivity, ...fromItems].sort((a, b) => b.at.localeCompare(a.at)).slice(0, take);
}

// ── Day timeline (Cockpit) ───────────────────────────────────────────────────

export type TimelineEntry = { key: string; time: string | null; title: string; note: string; state: "done" | "open" | "focus" | "event"; taskId: string | null; space: SpaceTag; link?: string | null };

const clockOf = (d: Date) => {
  const m = localNow(undefined, d).minutes;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

// ── Everything the home screens need, in one call ────────────────────────────

export async function getHome(scope: Prisma.TaskWhereInput) {
  const today = todayISO();
  const now = localNow();
  const todayDb = toDbDate(today);
  const [d, player, bosses, focus, feed, checks, doneActs, starred, events, energy, routines] = await Promise.all([
    getToday(scope),
    getPlayer(),
    getBosses(scope),
    db.focusSession.findMany({
      where: { startedAt: { gte: new Date(Date.now() - 36 * 3_600_000) }, endedAt: { not: null }, task: { AND: [scope] } },
      orderBy: { startedAt: "asc" },
      select: { id: true, startedAt: true, endedAt: true, outcome: true, task: { select: { id: true, title: true, space: { select: { slug: true, name: true, color: true } } } } },
    }),
    getFeed(scope, 8),
    db.habitCheck.findMany({ where: { on: todayDb, task: { AND: [scope] } }, select: { taskId: true, createdAt: true } }),
    db.activity.findMany({ where: { on: todayDb, type: "task.completed", task: { AND: [scope] } }, select: { taskId: true, createdAt: true, task: { select: { title: true, space: { select: { slug: true, name: true, color: true } } } } } }),
    // ⭐ This week's focus (picked in the weekly review).
    db.task.findMany({
      where: { AND: [scope], weeklyFocus: true, archivedAt: null, kind: { in: ["task", "quest", "job"] }, status: { notIn: [...CLOSED] } },
      take: 6,
      select: { id: true, title: true, priority: true, estimateMin: true, energy: true, firstStep: true, area: { select: { name: true } }, space: { select: { slug: true, name: true, color: true } } },
    }),
    // Today's Google Calendar events (for the Cockpit timeline).
    db.calendarEvent.findMany({ where: { start: { lt: zonedToUtc(addDays(today, 1), "00:00") }, end: { gt: zonedToUtc(today, "00:00") } }, orderBy: { start: "asc" }, select: { id: true, title: true, start: true, end: true, allDay: true, link: true, location: true } }),
    getEnergy(),
    listRoutines(),
  ]);

  // Queue: what to do now, in ADHD order — one decision at a time.
  const fromItem = (t: TodayItem, reason: string, tone: NowItem["tone"]): NowItem => ({
    id: t.id,
    title: t.title,
    kind: "task",
    reason,
    tone,
    context: t.parent?.title ?? t.areaName,
    priority: t.priority,
    estimateMin: t.estimateMin,
    energy: t.energy,
    firstStep: t.firstStep,
    space: t.space,
    steps: [],
  });
  const timeLabel = (t: TodayItem) => (t.dueTime ? `${toMin(t.dueTime) <= now.minutes ? "Was due" : "Due"} ${formatClock(t.dueTime)}` : "Due today");
  const soon = d.dueToday.filter((t) => t.dueTime && toMin(t.dueTime) <= now.minutes + 60);
  const restToday = d.dueToday.filter((t) => !soon.includes(t));
  const hot = d.overdue.filter((t) => RANK[t.priority]! <= 1);
  const cold = d.overdue.filter((t) => !hot.includes(t));
  const queue: NowItem[] = [
    ...soon.map((t) => fromItem(t, timeLabel(t), "warn")),
    ...hot.map((t) => fromItem(t, relativeDue(t.dueOn!, today).label, "stop")),
    ...starred.map((t): NowItem => ({ id: t.id, title: t.title, kind: "task", reason: "★ This week’s focus", tone: "warn", context: t.area?.name ?? null, priority: t.priority, estimateMin: t.estimateMin, energy: t.energy, firstStep: t.firstStep, space: t.space, steps: [] })),
    ...restToday.map((t) => fromItem(t, timeLabel(t), "warn")),
    ...d.habits
      .filter((h) => h.dueToday && !h.doneToday)
      .map((h): NowItem => ({ id: h.id, title: h.title, kind: "habit", reason: `Habit · ${recurrenceLabel(h.recurrence ?? "daily").toLowerCase()}`, tone: "muted", context: null, priority: "medium", estimateMin: null, energy: null, firstStep: null, space: h.space, steps: [] })),
    ...cold.map((t) => fromItem(t, relativeDue(t.dueOn!, today).label, "stop")),
    ...d.upcoming.map((t) => fromItem(t, `Due ${relativeDue(t.dueOn!, today).label.toLowerCase()}`, "muted")),
    ...d.inbox.map((t) => fromItem(t, "Inbox · no date yet", "muted")),
  ].filter((x, i, all) => all.findIndex((y) => y.id === x.id) === i);

  // Energy matching: things due within the hour and hot bosses stay first; the rest is
  // re-ordered to fit how you feel (low → easy first, high → hard first). Stable sort.
  if (energy && energy !== "medium") {
    const fixed = new Set([...soon, ...hot].map((t) => t.id));
    const score = (q: NowItem) => {
      const e = q.energy ?? "medium";
      return energy === "low" ? (e === "low" ? 0 : e === "medium" ? 1 : 2) : e === "high" ? 0 : e === "medium" ? 1 : 2;
    };
    const head = queue.filter((q) => fixed.has(q.id));
    const rest = queue.filter((q) => !fixed.has(q.id)).map((q, i) => ({ q, i })).sort((a, b) => score(a.q) - score(b.q) || a.i - b.i).map((x) => x.q);
    queue.splice(0, queue.length, ...head, ...rest);
  }

  // Waiting mode: the next timed thing today is 15–150 min away → show what fits before it.
  let waiting: Waiting | null = null;
  const nextTimed = d.dueToday.filter((t) => t.dueTime && toMin(t.dueTime) > now.minutes).sort((a, b) => toMin(a.dueTime!) - toMin(b.dueTime!))[0];
  const nextEvent = events.find((e) => !e.allDay && e.start.getTime() > Date.now());
  const nextAt = [nextTimed && { title: nextTimed.title, mins: toMin(nextTimed.dueTime!) - now.minutes, at: nextTimed.dueTime! }, nextEvent && { title: nextEvent.title, mins: Math.round((nextEvent.start.getTime() - Date.now()) / 60_000), at: clockOf(nextEvent.start) }]
    .filter((x): x is { title: string; mins: number; at: string } => !!x)
    .sort((a, b) => a.mins - b.mins)[0];
  if (nextAt && nextAt.mins >= 15 && nextAt.mins <= 150) {
    const room = nextAt.mins - 10;
    const fits = queue.filter((q) => q.title !== nextAt.title && (q.kind === "habit" || (q.estimateMin !== null && q.estimateMin <= room))).slice(0, 4);
    waiting = { title: nextAt.title, at: nextAt.at, minutes: nextAt.mins, fits };
  }

  // Steps for "Too big? Split it" on the first few.
  const head = queue.filter((q) => q.kind === "task").slice(0, 12).map((q) => q.id);
  if (head.length) {
    const steps = await db.task.findMany({ where: { parentId: { in: head }, archivedAt: null }, orderBy: { order: "asc" }, select: { id: true, title: true, status: true, parentId: true } });
    for (const q of queue) q.steps = steps.filter((s) => s.parentId === q.id).map((s) => ({ id: s.id, title: s.title, done: s.status === "done" }));
  }

  // Timeline for today.
  const habitById = new Map(d.habits.map((h) => [h.id, h]));
  const focusToday = focus.filter((f) => localNow(undefined, f.startedAt).date === today);
  const timeline: TimelineEntry[] = [
    ...d.dueToday.map((t): TimelineEntry => ({ key: `t${t.id}`, time: t.dueTime, title: t.title, note: t.parent?.title ?? t.areaName ?? (t.dueTime ? "reminder" : "due today"), state: "open", taskId: t.id, space: t.space })),
    ...doneActs.map((a): TimelineEntry => ({ key: `d${a.taskId}${a.createdAt.getTime()}`, time: clockOf(a.createdAt), title: a.task?.title ?? "Task", note: "done", state: "done", taskId: a.taskId, space: a.task?.space ?? null })),
    ...checks.map((c): TimelineEntry => ({ key: `h${c.taskId}`, time: clockOf(c.createdAt), title: habitById.get(c.taskId)?.title ?? "Habit", note: "habit · done", state: "done", taskId: c.taskId, space: habitById.get(c.taskId)?.space ?? null })),
    ...focusToday.map((f): TimelineEntry => ({
      key: `f${f.id}`,
      time: clockOf(f.startedAt),
      title: `Focus: ${f.task?.title ?? "free focus"}`,
      note: `${Math.max(1, Math.round((f.endedAt!.getTime() - f.startedAt.getTime()) / 60_000))} min${f.outcome === "stuck" ? " · got stuck" : ""}`,
      state: "focus",
      taskId: f.task?.id ?? null,
      space: f.task?.space ?? null,
    })),
    ...d.habits.filter((h) => h.dueToday && !h.doneToday).map((h): TimelineEntry => ({ key: `ho${h.id}`, time: null, title: h.title, note: "habit", state: "open", taskId: h.id, space: h.space })),
    ...events.map((e): TimelineEntry => ({ key: `e${e.id}`, time: e.allDay ? null : clockOf(e.start), title: e.title, note: e.allDay ? "all day · calendar" : `until ${formatClock(clockOf(e.end))}${e.location ? ` · ${e.location}` : ""}`, state: "event", taskId: null, space: null, link: e.link })),
  ].sort((a, b) => (a.time ?? "99").localeCompare(b.time ?? "99"));

  const nowClock = `${String(Math.floor(now.minutes / 60)).padStart(2, "0")}:${String(now.minutes % 60).padStart(2, "0")}`;
  return {
    today,
    nowClock,
    player,
    queue,
    bosses,
    habits: d.habits,
    done: d.done,
    counts: { overdue: d.overdue.length, today: d.dueToday.length, inbox: d.inbox.length, upcoming: d.upcoming.length, done: d.done.length },
    timeline,
    feed,
    energy,
    waiting,
    routines: routines.filter((r) => !r.done && r.items.length > 0).map((r) => ({ id: r.id, name: r.name, emoji: r.emoji, done: r.ticked.length, total: r.items.length })),
  };
}

export type Home = Awaited<ReturnType<typeof getHome>>;

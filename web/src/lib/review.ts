import "server-only";
import type { Prisma } from "@prisma/client";

import { db } from "./db";
import { addDays, fromDbDate, habitDueOn, todayISO, toDbDate, weekdayOf } from "./dates";
import { CLOSED } from "./domain";
import type { SpaceTag } from "./play";
import { me } from "./db";

/**
 * Weekly review (Mon–Sun, in APP_TIMEZONE). Pure read model + save. Saving writes the
 * reflection to that Sunday's DailyLog (wins / blockers) and earns REVIEW_XP once a week.
 */

export const REVIEW_XP = 30;
const DOW = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

/** Monday of the week containing `iso`. */
export function weekStart(iso: string) {
  const d = DOW.indexOf(weekdayOf(iso));
  return addDays(iso, -((d + 6) % 7));
}

export async function reviewDoneThisWeek(today = todayISO()) {
  const from = toDbDate(weekStart(today));
  return !!(await db.activity.findFirst({ where: { type: "review.done", on: { gte: from } }, select: { id: true } }));
}

const space = { select: { slug: true, name: true, color: true } } as const;

export async function getWeek(scope: Prisma.TaskWhereInput) {
  const today = todayISO();
  const start = weekStart(today);
  const end = addDays(start, 6);
  const from = toDbDate(start);
  const to = toDbDate(end);
  const inWeek = { on: { gte: from, lte: to } };
  const scoped = { task: { AND: [scope] } };

  const [acts, focus, slipped, habits, candidates, log, done] = await Promise.all([
    db.activity.findMany({ where: { ...inWeek, xp: { not: 0 }, OR: [{ taskId: null }, scoped] }, select: { type: true, xp: true } }),
    db.focusSession.findMany({ where: { startedAt: { gte: new Date(`${start}T00:00:00Z`) }, endedAt: { not: null } }, select: { startedAt: true, endedAt: true } }),
    db.task.findMany({
      where: { AND: [scope], archivedAt: null, kind: { in: ["task", "quest", "job", "step"] }, status: { notIn: [...CLOSED] }, dueOn: { lt: toDbDate(today) } },
      orderBy: { dueOn: "asc" },
      take: 30,
      select: { id: true, title: true, dueOn: true, kind: true, space, parent: { select: { title: true } } },
    }),
    db.task.findMany({ where: { AND: [scope], kind: "habit", archivedAt: null }, orderBy: { order: "asc" }, select: { id: true, title: true, recurrence: true, habitChecks: { where: inWeek, select: { on: true } } } }),
    db.task.findMany({
      where: { AND: [scope], archivedAt: null, kind: { in: ["task", "quest", "job"] }, status: { notIn: [...CLOSED] } },
      orderBy: [{ weeklyFocus: "desc" }, { dueOn: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }],
      take: 40,
      select: { id: true, title: true, kind: true, dueOn: true, weeklyFocus: true, space },
    }),
    db.dailyLog.findFirst({ where: { on: to }, select: { wins: true, blockers: true } }),
    db.activity.findMany({
      where: { ...inWeek, type: { in: ["task.completed", "boss.defeated"] }, ...scoped },
      orderBy: { createdAt: "asc" },
      select: { type: true, taskId: true, task: { select: { title: true, kind: true, space } } },
    }),
  ]);

  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i)).filter((d) => d <= today);
  const finished = done.filter((a) => a.type === "task.completed" && a.task && a.task.kind !== "step");
  const wins = [...new Map(finished.map((a) => [a.taskId, { id: a.taskId!, title: a.task!.title, space: a.task!.space as SpaceTag }])).values()];

  return {
    today,
    start,
    end,
    reviewed: await reviewDoneThisWeek(today),
    stats: {
      xp: acts.reduce((n, a) => n + a.xp, 0),
      finished: wins.length,
      steps: done.filter((a) => a.type === "task.completed" && a.task?.kind === "step").length,
      bosses: done.filter((a) => a.type === "boss.defeated").length,
      focusMin: focus.reduce((m, f) => m + Math.round((f.endedAt!.getTime() - f.startedAt.getTime()) / 60_000), 0),
    },
    wins,
    slipped: slipped.map((t) => ({ id: t.id, title: t.title, due: fromDbDate(t.dueOn!), context: t.parent?.title ?? null, space: t.space as SpaceTag })),
    habits: habits.map((h) => {
      const due = days.filter((d) => habitDueOn(h.recurrence, d)).length;
      const got = h.habitChecks.length;
      return { id: h.id, title: h.title, got, due };
    }),
    candidates: candidates.map((t) => ({ id: t.id, title: t.title, kind: t.kind, due: t.dueOn ? fromDbDate(t.dueOn) : null, focus: t.weeklyFocus, space: t.space as SpaceTag })),
    notes: { wins: log?.wins ?? "", blockers: log?.blockers ?? "" },
  };
}

export type Week = Awaited<ReturnType<typeof getWeek>>;

/** Save the reflection; first save of the week earns REVIEW_XP. */
export async function saveReview(notes: { wins: string; blockers: string }) {
  const today = todayISO();
  const sunday = toDbDate(addDays(weekStart(today), 6));
  const first = !(await reviewDoneThisWeek(today));
  await db.$transaction(async (tx) => {
    await tx.dailyLog.upsert({ where: { userId_on: { userId: await me(), on: sunday } }, update: { wins: notes.wins || null, blockers: notes.blockers || null }, create: { on: sunday, wins: notes.wins || null, blockers: notes.blockers || null } });
    if (first) await tx.activity.create({ data: { type: "review.done", xp: REVIEW_XP, on: toDbDate(today), data: { week: weekStart(today) } } });
  });
  return { xp: first ? REVIEW_XP : 0 };
}

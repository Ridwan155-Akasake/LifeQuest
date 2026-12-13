import "server-only";

import type { Prisma } from "@prisma/client";

import { db } from "./db";
import { localNow } from "./dates";
import { CLOSED } from "./domain";
import { notify } from "./push";
import { randomTimes, randomTimesToday, type RandomMeta, type RandomPlan } from "./random";
import { getSettings } from "./scope";
import { getSetting, setSetting } from "./settings-store";
import { getToday } from "./work";
import { inQuiet } from "./nag";

/**
 * Two kinds of random reminders:
 *  1. Per task — "randomly 5 times over 7 days: stretch" (capture) or the 🎲 control on a
 *     task. Pings stored in Task.meta.random; meta.randomNext (ms) is what the tick queries.
 *  2. Surprise nudges — Settings → Reminders: N times a day at random moments, HQ picks
 *     something open (overdue / today / inbox task or an unticked habit) and nudges you.
 */

const open = { archivedAt: null, status: { notIn: [...CLOSED] } };
type Meta = Record<string, unknown> & { random?: RandomMeta; randomNext?: number };
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

function withRandom(meta: unknown, r: RandomMeta | null): Prisma.InputJsonObject {
  const m = { ...((meta && typeof meta === "object" ? meta : {}) as Meta) };
  delete m.random;
  delete m.randomNext;
  if (r && r.left.length) {
    m.random = r;
    m.randomNext = r.left[0];
  }
  return m as Prisma.InputJsonObject;
}

/** Start (or replace / stop with null) random pings on a task. */
export async function setRandom(taskId: string, plan: RandomPlan | null, now = Date.now()) {
  const t = await db.task.findUnique({ where: { id: taskId }, select: { meta: true } });
  if (!t) throw new Error("Task not found");
  const r = plan ? { left: randomTimes(plan, now), total: plan.count, windowMin: plan.windowMin } : null;
  await db.task.update({ where: { id: taskId }, data: { meta: withRandom(t.meta, r) } });
  return r;
}

export function randomOf(meta: unknown): RandomMeta | null {
  const r = (meta as Meta | null)?.random;
  return r && Array.isArray(r.left) && r.left.length ? r : null;
}

/** Send the per-task random pings that are due. Missed ones (server down) collapse into one. */
export async function runRandomPings(now = new Date()) {
  const due = await db.task.findMany({
    where: { ...open, meta: { path: ["randomNext"], lte: now.getTime() } },
    take: 50,
    select: { id: true, title: true, meta: true, firstStep: true },
  });
  let sent = 0;
  for (const t of due) {
    const r = randomOf(t.meta);
    if (!r) {
      await db.task.update({ where: { id: t.id }, data: { meta: withRandom(t.meta, null) } });
      continue;
    }
    const left = r.left.filter((x) => x > now.getTime());
    await db.task.update({ where: { id: t.id }, data: { meta: withRandom(t.meta, { ...r, left }) } });
    const n = r.total - left.length;
    await notify(
      {
        title: `🎲 ${t.title}`,
        body: [`Random reminder ${n} of ${r.total}${left.length ? "" : " (last one)"}.`, t.firstStep && `👣 First: ${t.firstStep}`].filter(Boolean).join("\n"),
        url: `/task/${t.id}`,
        tag: `random-${t.id}`,
        taskId: t.id,
        snoozesLeft: 0,
      },
      { kind: "reminder", telegramPrefix: "🎲" },
    );
    sent++;
  }
  return sent;
}

type SurpriseState = { on: string; plan?: string; left: number[] };

/** Surprise nudges: plan today's random moments once a day, send one when its moment passes. */
export async function runSurprise(now = new Date()) {
  const s = await getSettings();
  const per = s.reminders.surprisePerDay;
  if (!per) return "off";
  const { date } = localNow(undefined, now);
  const plan = `${per}|${s.reminders.surpriseFrom}|${s.reminders.surpriseTo}`;
  let st = await getSetting<SurpriseState>("surprise");
  // New day, or the setting changed → pick fresh random moments for the rest of today.
  if (!st || st.on !== date || st.plan !== plan) {
    st = { on: date, plan, left: randomTimesToday(per, toMin(s.reminders.surpriseFrom), toMin(s.reminders.surpriseTo), now.getTime()) };
    await setSetting("surprise", st);
  }
  if (!st.left.length || st.left[0]! > now.getTime()) return "waiting";
  await setSetting("surprise", { ...st, left: st.left.filter((x) => x > now.getTime()) });
  if (inQuiet(s, now)) return "quiet";

  const d = await getToday();
  const pool: { id: string; title: string; url: string; why: string }[] = [
    ...d.overdue.map((t) => ({ id: t.id, title: t.title, url: `/task/${t.id}`, why: "Overdue — a 5-minute start counts." })),
    ...d.dueToday.map((t) => ({ id: t.id, title: t.title, url: `/task/${t.id}`, why: "Due today." })),
    ...d.inbox.slice(0, 20).map((t) => ({ id: t.id, title: t.title, url: `/task/${t.id}`, why: "Sitting in your inbox — do it, date it, or drop it." })),
    ...d.habits.filter((h) => h.dueToday && !h.doneToday).map((h) => ({ id: h.id, title: h.title, url: "/habits", why: "Habit not ticked yet today." })),
  ];
  if (!pool.length) return "nothing open";
  const pick = pool[Math.floor(Math.random() * pool.length)]!;
  await notify({ title: `🎲 Surprise: ${pick.title}`, body: pick.why, url: pick.url, tag: "surprise", taskId: pick.id, snoozesLeft: 0 }, { kind: "reminder", telegramPrefix: "🎲" });
  return "sent";
}

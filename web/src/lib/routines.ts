import "server-only";
import type { Prisma } from "@prisma/client";

import { db } from "./db";
import { fromDbDate, todayISO, toDbDate } from "./dates";

/**
 * Routines: reusable tick lists (Morning, Leaving the house…). Ticks belong to one day —
 * opening a routine on a new day shows it fresh. Finishing all items = +5 XP once a day.
 */

export type RoutineItem = { id: string; text: string };
export type RoutineView = { id: string; name: string; emoji: string | null; items: RoutineItem[]; ticked: string[]; done: boolean };

export const ROUTINE_XP = 5;

const newId = () => Math.random().toString(36).slice(2, 10);
const items = (v: Prisma.JsonValue): RoutineItem[] => (Array.isArray(v) ? (v as RoutineItem[]).filter((x) => x && typeof x.text === "string") : []);

function view(r: { id: string; name: string; emoji: string | null; items: Prisma.JsonValue; ticks: Prisma.JsonValue; runOn: Date | null }, today: string): RoutineView {
  const list = items(r.items);
  const fresh = !r.runOn || fromDbDate(r.runOn) !== today;
  const ticks = fresh ? {} : ((r.ticks as Record<string, boolean> | null) ?? {});
  const ticked = list.filter((i) => ticks[i.id]).map((i) => i.id);
  return { id: r.id, name: r.name, emoji: r.emoji, items: list, ticked, done: list.length > 0 && ticked.length === list.length };
}

export async function listRoutines(): Promise<RoutineView[]> {
  const today = todayISO();
  const rows = await db.routine.findMany({ where: { archivedAt: null }, orderBy: [{ order: "asc" }, { createdAt: "asc" }] });
  return rows.map((r) => view(r, today));
}

export async function createRoutine(name: string, emoji: string | null, texts: string[]) {
  const last = await db.routine.findFirst({ where: { archivedAt: null }, orderBy: { order: "desc" }, select: { order: true } });
  return db.routine.create({ data: { name, emoji, items: texts.map((text) => ({ id: newId(), text })), order: (last?.order ?? -1) + 1 } });
}

/** Rename / re-list. Items keep their ids (and ticks) when the text is unchanged. */
export async function updateRoutine(id: string, data: { name?: string; emoji?: string | null; texts?: string[] }) {
  const r = await db.routine.findUnique({ where: { id } });
  if (!r) throw new Error("Routine not found");
  let next: RoutineItem[] | undefined;
  if (data.texts) {
    const old = items(r.items);
    next = data.texts.map((text) => old.find((o) => o.text === text) ?? { id: newId(), text });
  }
  return db.routine.update({ where: { id }, data: { name: data.name, emoji: data.emoji, items: next } });
}

export async function archiveRoutine(id: string) {
  return db.routine.update({ where: { id }, data: { archivedAt: new Date() } });
}

/** Tick / untick one item for today. Returns XP gained (5 when the last item gets ticked). */
export async function tickRoutine(id: string, itemId: string, on: boolean): Promise<{ xp: number; done: boolean }> {
  const today = todayISO();
  return db.$transaction(async (tx) => {
    const r = await tx.routine.findUnique({ where: { id } });
    if (!r) throw new Error("Routine not found");
    const v = view(r, today);
    const ticks: Record<string, boolean> = Object.fromEntries(v.ticked.map((t) => [t, true]));
    if (on) ticks[itemId] = true;
    else delete ticks[itemId];
    await tx.routine.update({ where: { id }, data: { ticks, runOn: toDbDate(today) } });
    const done = v.items.length > 0 && v.items.every((i) => ticks[i.id]);
    if (!done) return { xp: 0, done };
    // Once a day per routine.
    const already = await tx.activity.findFirst({ where: { type: "routine.done", on: toDbDate(today), data: { path: ["routineId"], equals: id } }, select: { id: true } });
    if (already) return { xp: 0, done };
    await tx.activity.create({ data: { type: "routine.done", xp: ROUTINE_XP, on: toDbDate(today), data: { routineId: id, name: r.name } } });
    return { xp: ROUTINE_XP, done };
  });
}

export async function resetRoutine(id: string) {
  return db.routine.update({ where: { id }, data: { ticks: {}, runOn: null } });
}

/** Starter set, so the page isn't empty. Edit or delete freely. */
export const STARTERS: { name: string; emoji: string; items: string[] }[] = [
  { name: "Morning", emoji: "🌅", items: ["Water", "Meds", "Brush teeth", "Shower", "Get dressed", "Check today in HQ"] },
  { name: "Leaving the house", emoji: "🚪", items: ["Phone", "Wallet", "Keys", "Charger", "Earbuds", "Stove / lights off", "Door locked"] },
  { name: "Before bed", emoji: "🌙", items: ["Phone on charger", "Tomorrow's first task picked", "Clothes out", "Meds", "Alarm set"] },
  { name: "Shutdown (end of work)", emoji: "💻", items: ["Inbox to zero-ish", "Write where I stopped", "Pick tomorrow's first task", "Close all tabs"] },
];

export async function addStarters() {
  const have = new Set((await db.routine.findMany({ where: { archivedAt: null }, select: { name: true } })).map((r) => r.name));
  for (const s of STARTERS) if (!have.has(s.name)) await createRoutine(s.name, s.emoji, s.items);
}

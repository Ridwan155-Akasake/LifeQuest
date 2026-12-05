import "server-only";
import { Prisma } from "@prisma/client";

import { addDays, localNow, todayISO, zonedToUtc } from "./dates";
import { currentUserId, db } from "./db";
import { notify } from "./push";

/**
 * Trackers: things you log. Four kinds —
 *   scale  (1–5, e.g. mood, anxiety)       count (+1, e.g. pee, meals)
 *   amount (+step with a unit + daily target, e.g. water)   check (yes/no, e.g. meds)
 * Optional reminders: every N minutes inside a window (water), or at set times (meds; with
 * `nag`, repeats every 15 min, up to 3 more times, until something is logged).
 * Private trackers only ever appear on the Track page — never in the Feed, widgets, or the
 * text of a notification.
 */

export const KINDS = ["scale", "count", "amount", "check"] as const;
export type TrackerKind = (typeof KINDS)[number];
export type Remind = { every?: number; from?: string; to?: string; times?: string[]; nag?: boolean };

type Preset = { key: string; name: string; emoji: string; kind: TrackerKind; group: string; unit?: string; target?: number; step?: number; lowLabel?: string; highLabel?: string; remind?: Remind; private?: boolean; ownerOnly?: boolean; on?: boolean };

/** Offered on the Track page. `on` = switched on for new accounts. */
export const PRESETS: Preset[] = [
  // Check-in: one sheet, all at once.
  { key: "mood", name: "Mood", emoji: "🙂", kind: "scale", group: "checkin", lowLabel: "awful", highLabel: "great", on: true },
  { key: "energy", name: "Energy", emoji: "⚡", kind: "scale", group: "checkin", lowLabel: "empty", highLabel: "buzzing", on: true },
  { key: "anxiety", name: "Anxious", emoji: "😰", kind: "scale", group: "checkin", lowLabel: "calm", highLabel: "very", on: true },
  { key: "anger", name: "Angry", emoji: "😠", kind: "scale", group: "checkin", lowLabel: "not at all", highLabel: "very", on: true },
  { key: "sad", name: "Sad", emoji: "😢", kind: "scale", group: "checkin", lowLabel: "not at all", highLabel: "very", on: true },
  { key: "low", name: "Low / depressed", emoji: "🌧️", kind: "scale", group: "checkin", lowLabel: "not at all", highLabel: "very", on: true },
  { key: "irritable", name: "Irritable", emoji: "😤", kind: "scale", group: "checkin", lowLabel: "not at all", highLabel: "very", on: true },
  { key: "productive", name: "Productive", emoji: "🚀", kind: "scale", group: "checkin", lowLabel: "stuck", highLabel: "on fire", on: true },
  { key: "focus", name: "Focus", emoji: "🎯", kind: "scale", group: "checkin", lowLabel: "scattered", highLabel: "locked in" },
  { key: "stress", name: "Stressed", emoji: "🫨", kind: "scale", group: "checkin", lowLabel: "not at all", highLabel: "very" },
  // Body.
  { key: "water", name: "Water", emoji: "💧", kind: "amount", group: "body", unit: "glass", target: 8, step: 1, remind: { every: 120, from: "09:00", to: "21:00" }, on: true },
  { key: "meals", name: "Meals", emoji: "🍽️", kind: "count", group: "body", target: 3, remind: { times: ["09:00", "13:00", "19:00"] }, on: true },
  { key: "snacks", name: "Snacks", emoji: "🍪", kind: "count", group: "body" },
  { key: "pee", name: "Pee", emoji: "🚽", kind: "count", group: "body" },
  { key: "poop", name: "Poop", emoji: "💩", kind: "count", group: "body" },
  { key: "caffeine", name: "Caffeine", emoji: "☕", kind: "count", group: "body" },
  // Health.
  { key: "meds", name: "Meds", emoji: "💊", kind: "check", group: "health", remind: { times: ["08:00"], nag: true } },
  { key: "sleep", name: "Sleep", emoji: "😴", kind: "amount", group: "health", unit: "h", step: 0.5, target: 8 },
  // Only on the owner's account, private.
  { key: "private_m", name: "Masturbation", emoji: "🔒", kind: "count", group: "custom", private: true, ownerOnly: true },
];

const presetFor = (key: string | null) => PRESETS.find((p) => p.key === key);

export async function availablePresets() {
  const owner = (await currentUserId()) === "owner";
  return PRESETS.filter((p) => !p.ownerOnly || owner);
}

const fromPreset = (p: Preset, order: number) => ({
  key: p.key,
  name: p.name,
  emoji: p.emoji,
  kind: p.kind,
  group: p.group,
  unit: p.unit ?? null,
  target: p.target ?? null,
  step: p.step ?? 1,
  lowLabel: p.lowLabel ?? null,
  highLabel: p.highLabel ?? null,
  private: p.private ?? false,
  remind: p.remind ? (p.remind as Prisma.InputJsonValue) : Prisma.DbNull,
  order,
});

/** Switch a preset on (creates it the first time) or off (archived; history kept). */
export async function setPreset(key: string, on: boolean) {
  const p = (await availablePresets()).find((x) => x.key === key);
  if (!p) throw new Error("Unknown tracker");
  const existing = await db.tracker.findFirst({ where: { key } });
  if (existing) return db.tracker.update({ where: { id: existing.id }, data: { archivedAt: on ? null : new Date() } });
  if (!on) return null;
  const last = await db.tracker.findFirst({ orderBy: { order: "desc" }, select: { order: true } });
  return db.tracker.create({ data: fromPreset(p, (last?.order ?? -1) + 1) as never });
}

/** First visit: switch on the default presets. */
export async function ensureDefaults() {
  if ((await db.tracker.count()) > 0) return;
  let order = 0;
  for (const p of PRESETS) if (p.on) await db.tracker.create({ data: fromPreset(p, order++) as never });
}

export type TrackerInput = { name: string; emoji?: string | null; kind: TrackerKind; unit?: string | null; target?: number | null; step?: number; lowLabel?: string | null; highLabel?: string | null; private?: boolean; remind?: Remind | null; group?: string };

export async function createTracker(t: TrackerInput) {
  const last = await db.tracker.findFirst({ orderBy: { order: "desc" }, select: { order: true } });
  return db.tracker.create({ data: { ...t, group: t.group ?? "custom", remind: t.remind ? (t.remind as Prisma.InputJsonValue) : Prisma.DbNull, order: (last?.order ?? -1) + 1 } as never });
}

export async function updateTracker(id: string, t: Partial<TrackerInput>) {
  return db.tracker.update({ where: { id }, data: { ...t, ...(t.remind !== undefined ? { remind: t.remind ? (t.remind as Prisma.InputJsonValue) : Prisma.DbNull, remindedAt: null, remindCount: 0 } : {}) } as never });
}

export const archiveTracker = (id: string) => db.tracker.update({ where: { id }, data: { archivedAt: new Date() } });

/** Log a value (+1, +step, a 1–5 rating, or "taken"). Resets that tracker's reminder nag. */
export async function log(trackerId: string, value: number, note?: string | null) {
  const t = await db.tracker.findFirst({ where: { id: trackerId, archivedAt: null } });
  if (!t) throw new Error("Tracker not found");
  if (t.kind === "scale" && (value < 1 || value > 5)) throw new Error("Pick 1–5");
  const entry = await db.trackerEntry.create({ data: { trackerId, value, note: note?.trim() || null } });
  await db.tracker.update({ where: { id: trackerId }, data: { remindCount: 0 } });
  return entry;
}

/** "How are you?": several ratings in one go. */
export async function checkIn(values: Record<string, number>, note?: string | null) {
  const ids = Object.keys(values);
  const mine = await db.tracker.findMany({ where: { id: { in: ids }, kind: "scale", archivedAt: null }, select: { id: true } });
  const at = new Date();
  for (const t of mine) await db.trackerEntry.create({ data: { trackerId: t.id, value: Math.min(5, Math.max(1, Math.round(values[t.id]!))), note: note?.trim() || null, at } });
  return mine.length;
}

/** Take back today's last entry (a mis-tap). */
export async function undoLast(trackerId: string) {
  const start = zonedToUtc(todayISO(), "00:00");
  const last = await db.trackerEntry.findFirst({ where: { trackerId, at: { gte: start } }, orderBy: { at: "desc" } });
  if (last) await db.trackerEntry.delete({ where: { id: last.id } });
  return !!last;
}

/** The energy picker on Now logs here every time it changes (low 2 · ok 3 · high 4). */
export async function logEnergyLevel(level: "low" | "medium" | "high") {
  let t = await db.tracker.findFirst({ where: { key: "energy" } });
  if (!t) {
    const p = presetFor("energy")!;
    t = await db.tracker.create({ data: fromPreset(p, 0) as never });
  } else if (t.archivedAt) return;
  await db.trackerEntry.create({ data: { trackerId: t.id, value: level === "low" ? 2 : level === "high" ? 4 : 3, note: "from the Now screen" } });
}

export type TrackerView = Awaited<ReturnType<typeof getTrackPage>>["trackers"][number];

/** Everything the Track page needs: today's totals, last entry, 14-day history. */
export async function getTrackPage() {
  await ensureDefaults();
  const today = todayISO();
  const from14 = zonedToUtc(addDays(today, -13), "00:00");
  const startToday = zonedToUtc(today, "00:00");
  const trackers = await db.tracker.findMany({ where: { archivedAt: null }, orderBy: [{ order: "asc" }, { createdAt: "asc" }] });
  const entries = await db.trackerEntry.findMany({ where: { at: { gte: from14 }, trackerId: { in: trackers.map((t) => t.id) } }, orderBy: { at: "asc" }, select: { trackerId: true, value: true, at: true, note: true } });
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13));
  const dayOf = (d: Date) => localNow(undefined, d).date;
  return {
    days,
    trackers: trackers.map((t) => {
      const mine = entries.filter((e) => e.trackerId === t.id);
      const todays = mine.filter((e) => e.at >= startToday);
      const per = days.map((d) => mine.filter((e) => dayOf(e.at) === d).map((e) => e.value));
      const agg = (vals: number[]) => (vals.length ? (t.kind === "scale" ? vals.reduce((a, b) => a + b, 0) / vals.length : vals.reduce((a, b) => a + b, 0)) : null);
      const last = mine.at(-1);
      return {
        id: t.id,
        key: t.key,
        name: t.name,
        emoji: t.emoji,
        kind: t.kind as TrackerKind,
        unit: t.unit,
        target: t.target,
        step: t.step,
        group: t.group,
        lowLabel: t.lowLabel,
        highLabel: t.highLabel,
        private: t.private,
        remind: (t.remind ?? null) as Remind | null,
        today: agg(todays.map((e) => e.value)),
        todayCount: todays.length,
        last: last ? { at: last.at.toISOString(), value: last.value } : null,
        history: per.map(agg),
      };
    }),
  };
}

// ── Reminders (called every minute by the ticker, per person) ───────────────

const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

export async function runTrackerReminders(now = new Date()) {
  const trackers = (await db.tracker.findMany({ where: { archivedAt: null } })).filter((t) => t.remind && typeof t.remind === "object");
  const { date, minutes } = localNow(undefined, now);
  const startToday = zonedToUtc(date, "00:00");
  let sent = 0;
  for (const t of trackers) {
    const r = (t.remind ?? {}) as Remind;
    const lastEntry = await db.trackerEntry.findFirst({ where: { trackerId: t.id }, orderBy: { at: "desc" }, select: { at: true } });
    const todayTotal = t.target ? (await db.trackerEntry.aggregate({ where: { trackerId: t.id, at: { gte: startToday } }, _sum: { value: true } }))._sum.value ?? 0 : 0;
    if (t.target && todayTotal >= t.target) continue; // goal met today: leave them alone
    let due = false;
    let nag = false;
    if (r.every && r.every >= 15) {
      const inWindow = (!r.from || minutes >= toMin(r.from)) && (!r.to || minutes <= toMin(r.to));
      const since = Math.max(lastEntry?.at.getTime() ?? 0, t.remindedAt?.getTime() ?? 0);
      due = inWindow && now.getTime() - since >= r.every * 60_000;
    }
    for (const time of r.times ?? []) {
      const at = zonedToUtc(date, time);
      if (now < at || now.getTime() - at.getTime() > 3 * 3600_000) continue;
      const logged = !!lastEntry && lastEntry.at >= at;
      if (logged) continue;
      const remindedForThis = !!t.remindedAt && t.remindedAt >= at;
      if (!remindedForThis) due = true;
      else if (r.nag && t.remindCount < 4 && now.getTime() - t.remindedAt!.getTime() >= 15 * 60_000) {
        due = true;
        nag = true;
      }
    }
    if (!due) continue;
    await db.tracker.update({ where: { id: t.id }, data: { remindedAt: now, remindCount: nag ? { increment: 1 } : 1 } });
    const progress = t.target ? ` (${todayTotal}/${t.target}${t.unit ? ` ${t.unit}` : ""} today)` : "";
    await notify(
      t.private
        ? { title: "🔒 Reminder", body: "Something you track privately.", url: "/track", tag: `trk-${t.id}` }
        : { title: `${t.emoji ?? "•"} ${t.name}${nag ? " — still not logged" : ""}`, body: t.kind === "check" ? "Tap to log it." : `Log it?${progress}`, url: `/track#${t.id}`, tag: `trk-${t.id}` },
      { kind: "reminder", noFeed: t.private },
    );
    sent++;
  }
  return sent;
}

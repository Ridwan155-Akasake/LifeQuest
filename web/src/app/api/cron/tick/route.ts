import crypto from "node:crypto";

import { runRandomPings, runSurprise } from "@/lib/random-nudges";
import { db, rawDb, runAs } from "@/lib/db";
import { formatClock, localNow, toDbDate, weekdayOf } from "@/lib/dates";
import { reviewDoneThisWeek } from "@/lib/review";
import { maybeAutoImport } from "@/lib/arcnir";
import { syncCalendars } from "@/lib/gcal";
import { runFocusCheckins, runHeadsUps, runReminders } from "@/lib/nag";
import { runTrackerReminders } from "@/lib/trackers";
import { pruneDeviceSessions } from "@/lib/devices";
import { notify } from "@/lib/push";
import { getToday } from "@/lib/work";

/**
 * POST /api/cron/tick — called every minute by the `ticker` container (docker-compose.yml).
 * Reminders + nags (lib/nag.ts), focus check-ins, then the morning digest once a day.
 * Protected by CRON_SECRET; the ticker reaches it over the internal Docker network only.
 */
export const dynamic = "force-dynamic";

function authorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  const got = req.headers.get("x-cron-secret") ?? "";
  if (!secret || secret.length < 16) return false;
  const a = Buffer.from(got);
  const b = Buffer.from(secret);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function POST(req: Request) {
  if (!authorized(req)) return new Response("Forbidden", { status: 403 });

  // Accounts: everything below runs once per person, limited to their own data (runAs).
  const users = await rawDb.user.findMany({ where: { disabledAt: null }, select: { id: true }, orderBy: { createdAt: "asc" } });
  const results: Record<string, unknown> = {};
  await pruneDeviceSessions().catch(() => {}); // expired sign-ins leave the device list
  for (const u of users) {
    try {
      results[u.id] = await runAs(u.id, () => tickFor(u.id));
    } catch (e) {
      results[u.id] = { error: e instanceof Error ? e.message : String(e) };
    }
  }
  return Response.json(users.length === 1 ? results[users[0]!.id] : results);
}

/** One person's tick: reminders, nags, heads-ups, check-ins, calendar, digest, review nudge. */
async function tickFor(userId: string) {

  const headsUps = await runHeadsUps();
  const r = await runReminders();
  const checkins = await runFocusCheckins();
  const trackers = await runTrackerReminders();
  const random = await runRandomPings();
  const surprise = await runSurprise();
  // ARCNIR import is the owner's only.
  const arcnir = userId === "owner" ? await maybeAutoImport() : "n/a";
  const calendar = await syncCalendars();

  // Morning digest, once per day at DIGEST_TIME (default 08:00) or the first tick after.
  const now = localNow();
  const [h, m] = (process.env.DIGEST_TIME || "08:00").split(":").map(Number);
  let digest = "skipped";
  if (now.minutes >= (h ?? 8) * 60 + (m ?? 0)) {
    const on = toDbDate(now.date);
    const already = await db.activity.findFirst({ where: { type: "digest.sent", on }, select: { id: true } });
    if (!already) {
      await db.activity.create({ data: { type: "digest.sent", on } });
      const d = await getToday();
      const timed = d.dueToday.filter((t) => t.dueTime).map((t) => `${formatClock(t.dueTime!)} ${t.title}`);
      const untimed = d.dueToday.filter((t) => !t.dueTime).map((t) => t.title);
      const lines = [
        d.overdue.length ? `⚔️ ${d.overdue.length} boss${d.overdue.length === 1 ? "" : "es"} (overdue): ${d.overdue.slice(0, 3).map((t) => t.title).join(", ")}${d.overdue.length > 3 ? "…" : ""}` : "",
        ...timed.slice(0, 5),
        untimed.length ? `Also today: ${untimed.slice(0, 4).join(", ")}${untimed.length > 4 ? "…" : ""}` : "",
        d.inbox.length ? `📥 ${d.inbox.length} in inbox need a date` : "",
      ].filter(Boolean);
      const total = d.overdue.length + d.dueToday.length;
      digest = await notify(
        {
          title: total ? `Good morning, ${total} thing${total === 1 ? "" : "s"} today` : "Good morning, nothing due today",
          body: lines.join("\n") || "Clear day. Capture anything new in HQ.",
          url: "/",
          tag: "digest",
        },
        { kind: "digest", telegramPrefix: "☀️" },
      );
    }
  }

  // Sunday 6 PM: weekly review nudge, once, if not done yet.
  let review = "skipped";
  if (weekdayOf(now.date) === "sun" && now.minutes >= 18 * 60) {
    const on = toDbDate(now.date);
    const nudged = await db.activity.findFirst({ where: { type: "review.nudged", on }, select: { id: true } });
    if (!nudged && !(await reviewDoneThisWeek(now.date))) {
      await db.activity.create({ data: { type: "review.nudged", on } });
      review = await notify({ title: "Weekly review time", body: "Ten minutes: look back at the week and pick 3 focus tasks. +30 XP.", url: "/review", tag: "review" }, { kind: "reminder", telegramPrefix: "🗓" });
    }
  }

  return { ...r, headsUps, checkins, trackers, random, surprise, arcnir, calendar, digest, review };
}

import "server-only";
import crypto from "node:crypto";
import type { Prisma } from "@prisma/client";

import { db } from "./db";
import { fromDbDate, zonedToUtc } from "./dates";
import { CLOSED } from "./domain";
import { currentUserId, me } from "./db";

/**
 * Google Calendar, both ways (no Google SDK — plain REST).
 *   Pull: events from each connected account's chosen calendars → CalendarEvent (every 15 min).
 *   Push: HQ tasks with a date + time → events on ONE chosen calendar; updated on change,
 *         "✓ " when finished, removed when deleted. Tagged hqTaskId so they aren't pulled back.
 *
 * Env: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET (Google Cloud → OAuth client, Web application,
 * redirect URI = APP_URL + /api/calendar/callback). Setup: deploy/google-calendar.md.
 */

const SCOPES = ["openid", "email", "https://www.googleapis.com/auth/calendar"];
const API = "https://www.googleapis.com/calendar/v3";

/** Google Calendar: owner only for now (beta members later, once the Google app is published). */
export const gcalFor = async () => gcalConfigured() && (await currentUserId()) === "owner";

export const gcalConfigured = () => Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.APP_URL);
const redirectUri = () => `${process.env.APP_URL!.replace(/\/$/, "")}/api/calendar/callback`;

export type CalInfo = { id: string; summary: string; color: string | null; selected: boolean; primary?: boolean; canWrite?: boolean };

// ── OAuth ────────────────────────────────────────────────────────────────────

export function authUrl(state: string) {
  const q = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: redirectUri(),
    response_type: "code",
    scope: SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent select_account",
    include_granted_scopes: "true",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

export const newState = () => crypto.randomBytes(18).toString("base64url");

async function tokenRequest(body: Record<string, string>) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, ...body }),
    signal: AbortSignal.timeout(15_000),
  });
  const j = (await res.json()) as { access_token?: string; refresh_token?: string; expires_in?: number; id_token?: string; error?: string; error_description?: string };
  if (!res.ok || !j.access_token) throw new Error(j.error_description || j.error || "Google refused the sign-in");
  return j;
}

/** Finish "Connect Google account": store the account, read its calendar list. */
export async function connect(code: string) {
  const t = await tokenRequest({ code, grant_type: "authorization_code", redirect_uri: redirectUri() });
  const payload = JSON.parse(Buffer.from(t.id_token!.split(".")[1]!, "base64url").toString()) as { email?: string };
  if (!payload.email) throw new Error("Google didn't say which account this is");
  const existing = await db.calendarAccount.findFirst({ where: { email: payload.email } });
  const refresh = t.refresh_token ?? existing?.refreshToken;
  if (!refresh) throw new Error("Google didn't give a long-term token. Remove HQ at myaccount.google.com → Security → Third-party access, then connect again.");
  const anyWriter = await db.calendarAccount.findFirst({ where: { writeCalendarId: { not: null } }, select: { id: true } });
  const acc = await db.calendarAccount.upsert({
    where: { userId_email: { userId: await me(), email: payload.email } },
    update: { refreshToken: refresh, accessToken: t.access_token, expiresAt: new Date(Date.now() + (t.expires_in ?? 3600) * 1000), lastError: null },
    create: { email: payload.email, refreshToken: refresh, accessToken: t.access_token, expiresAt: new Date(Date.now() + (t.expires_in ?? 3600) * 1000) },
  });
  const cals = await listCalendars(acc.id);
  // First account connected becomes the one HQ writes to (its primary calendar).
  if (!anyWriter || anyWriter.id === acc.id) {
    const primary = cals.find((c) => c.primary) ?? cals[0];
    if (primary && !acc.writeCalendarId) await db.calendarAccount.update({ where: { id: acc.id }, data: { writeCalendarId: primary.id } });
  }
  await pullAccount(acc.id).catch(() => {});
  return acc.email;
}

async function token(accountId: string): Promise<string> {
  const a = await db.calendarAccount.findUniqueOrThrow({ where: { id: accountId } });
  if (a.accessToken && a.expiresAt && a.expiresAt.getTime() > Date.now() + 60_000) return a.accessToken;
  const t = await tokenRequest({ refresh_token: a.refreshToken, grant_type: "refresh_token" });
  await db.calendarAccount.update({ where: { id: accountId }, data: { accessToken: t.access_token, expiresAt: new Date(Date.now() + (t.expires_in ?? 3600) * 1000) } });
  return t.access_token!;
}

async function gapi<T>(accountId: string, path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${await token(accountId)}`, "content-type": "application/json", ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(20_000),
  });
  if (res.status === 204) return undefined as T;
  const j = (await res.json().catch(() => ({}))) as T & { error?: { message?: string; code?: number } };
  if (!res.ok) throw Object.assign(new Error(j.error?.message ?? `Google Calendar error ${res.status}`), { status: res.status });
  return j;
}

export async function listCalendars(accountId: string): Promise<CalInfo[]> {
  const prev = ((await db.calendarAccount.findUnique({ where: { id: accountId }, select: { calendars: true } }))?.calendars ?? []) as CalInfo[];
  const r = await gapi<{ items: { id: string; summary: string; backgroundColor?: string; primary?: boolean; accessRole: string; selected?: boolean }[] }>(accountId, "/users/me/calendarList?maxResults=100");
  const cals: CalInfo[] = r.items.map((c) => ({
    id: c.id,
    summary: c.summary,
    color: c.backgroundColor ?? null,
    primary: !!c.primary,
    canWrite: c.accessRole === "owner" || c.accessRole === "writer",
    // Keep the user's earlier picks; first time, show primary + calendars shown in Google.
    selected: prev.find((p) => p.id === c.id)?.selected ?? (!!c.primary || !!c.selected),
  }));
  await db.calendarAccount.update({ where: { id: accountId }, data: { calendars: cals as unknown as Prisma.InputJsonArray } });
  return cals;
}

export async function disconnect(accountId: string) {
  const a = await db.calendarAccount.findUnique({ where: { id: accountId } });
  if (!a) return;
  await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(a.refreshToken)}`, { method: "POST", signal: AbortSignal.timeout(10_000) }).catch(() => {});
  const uid = await me();
  await db.$executeRaw`UPDATE "Task" SET "gcalEventId" = NULL, "gcalAccountId" = NULL, "gcalSyncedAt" = NULL WHERE "gcalAccountId" = ${accountId} AND "userId" = ${uid}`;
  await db.calendarAccount.delete({ where: { id: accountId } });
}

// ── Pull ─────────────────────────────────────────────────────────────────────

type GEvent = {
  id: string;
  status?: string;
  summary?: string;
  location?: string;
  htmlLink?: string;
  start?: { date?: string; dateTime?: string };
  end?: { date?: string; dateTime?: string };
  extendedProperties?: { private?: Record<string, string> };
};

export async function pullAccount(accountId: string) {
  const a = await db.calendarAccount.findUniqueOrThrow({ where: { id: accountId } });
  const cals = (a.calendars as unknown as CalInfo[]).filter((c) => c.selected);
  const from = new Date(Date.now() - 7 * 86_400_000);
  const to = new Date(Date.now() + 60 * 86_400_000);
  let n = 0;
  for (const c of cals) {
    const q = new URLSearchParams({ timeMin: from.toISOString(), timeMax: to.toISOString(), singleEvents: "true", orderBy: "startTime", maxResults: "500" });
    const r = await gapi<{ items: GEvent[] }>(accountId, `/calendars/${encodeURIComponent(c.id)}/events?${q}`);
    const rows = r.items
      .filter((e) => e.status !== "cancelled" && !e.extendedProperties?.private?.hqTaskId && (e.start?.dateTime || e.start?.date))
      .map((e) => {
        const allDay = !e.start!.dateTime;
        const start = allDay ? zonedToUtc(e.start!.date!, "00:00") : new Date(e.start!.dateTime!);
        const end = allDay ? zonedToUtc(e.end?.date ?? e.start!.date!, "00:00") : new Date(e.end?.dateTime ?? e.start!.dateTime!);
        return { accountId, calendarId: c.id, googleId: e.id, title: (e.summary || "(no title)").slice(0, 300), start, end, allDay, location: e.location?.slice(0, 300) ?? null, link: e.htmlLink ?? null, color: c.color };
      });
    await db.$transaction(async (tx) => {
      await tx.calendarEvent.deleteMany({ where: { accountId, calendarId: c.id, start: { gte: from, lte: to } } });
      await tx.calendarEvent.createMany({ data: rows, skipDuplicates: true });
    });
    n += rows.length;
  }
  // Calendars that were unticked: forget their events.
  await db.calendarEvent.deleteMany({ where: { accountId, calendarId: { notIn: cals.map((c) => c.id) } } });
  await db.calendarAccount.update({ where: { id: accountId }, data: { syncedAt: new Date(), lastError: null } });
  return n;
}

// ── Push (HQ task → Google event) ────────────────────────────────────────────

const appUrl = () => (process.env.APP_URL ?? "").replace(/\/$/, "");

async function pushTask(writer: { id: string; writeCalendarId: string }, t: { id: string; title: string; status: string; archivedAt: Date | null; dueOn: Date | null; dueTime: string | null; estimateMin: number | null; gcalEventId: string | null; gcalAccountId: string | null }) {
  const cal = encodeURIComponent(writer.writeCalendarId);
  const gone = !!t.archivedAt || !t.dueOn || !t.dueTime;
  // Event lives on another (old) account/calendar → remove it there first.
  if (t.gcalEventId && t.gcalAccountId && t.gcalAccountId !== writer.id) {
    const old = await db.calendarAccount.findUnique({ where: { id: t.gcalAccountId }, select: { id: true, writeCalendarId: true } });
    if (old?.writeCalendarId) await gapi(old.id, `/calendars/${encodeURIComponent(old.writeCalendarId)}/events/${t.gcalEventId}`, { method: "DELETE" }).catch(() => {});
    t.gcalEventId = null;
  }
  if (gone) {
    if (t.gcalEventId) await gapi(writer.id, `/calendars/${cal}/events/${t.gcalEventId}`, { method: "DELETE" }).catch((e: { status?: number }) => { if (e.status !== 404 && e.status !== 410) throw e; });
    await db.$executeRaw`UPDATE "Task" SET "gcalEventId" = NULL, "gcalAccountId" = NULL, "gcalSyncedAt" = now() WHERE id = ${t.id} AND "userId" = ${await me()}`;
    return;
  }
  const start = zonedToUtc(fromDbDate(t.dueOn!), t.dueTime!);
  const end = new Date(start.getTime() + (t.estimateMin ?? 30) * 60_000);
  const body = JSON.stringify({
    summary: `${CLOSED.includes(t.status) ? "✓ " : ""}${t.title}`,
    description: `From HQ: ${appUrl()}/task/${t.id}`,
    start: { dateTime: start.toISOString() },
    end: { dateTime: end.toISOString() },
    extendedProperties: { private: { hqTaskId: t.id } },
    reminders: { useDefault: false, overrides: [] }, // HQ does the reminding (no double pings)
  });
  let eventId = t.gcalEventId;
  if (eventId) {
    try {
      await gapi(writer.id, `/calendars/${cal}/events/${eventId}`, { method: "PATCH", body });
    } catch (e) {
      if ((e as { status?: number }).status !== 404 && (e as { status?: number }).status !== 410) throw e;
      eventId = null; // deleted in Google → make a new one
    }
  }
  if (!eventId) eventId = (await gapi<{ id: string }>(writer.id, `/calendars/${cal}/events`, { method: "POST", body })).id;
  // Raw update so updatedAt doesn't move (it's how we spot tasks that changed since).
  await db.$executeRaw`UPDATE "Task" SET "gcalEventId" = ${eventId}, "gcalAccountId" = ${writer.id}, "gcalSyncedAt" = now() WHERE id = ${t.id} AND "userId" = ${await me()}`;
}

/** Push changed timed tasks (and remove events for tasks that lost their time). */
export async function pushChanged(limit = 25) {
  const writer = await db.calendarAccount.findFirst({ where: { writeCalendarId: { not: null } }, select: { id: true, writeCalendarId: true } });
  if (!writer) return 0;
  const rows = await db.$queryRaw<{ id: string }[]>`
    SELECT id FROM "Task"
     WHERE "userId" = ${await me()}
       AND kind IN ('task', 'step', 'job', 'quest')
       AND ("gcalEventId" IS NOT NULL OR ("dueTime" IS NOT NULL AND "dueOn" IS NOT NULL AND "archivedAt" IS NULL AND "dueOn" >= CURRENT_DATE - 7))
       AND ("gcalSyncedAt" IS NULL OR "updatedAt" > "gcalSyncedAt")
     ORDER BY "updatedAt" DESC
     LIMIT ${limit}`;
  let n = 0;
  for (const { id } of rows) {
    const t = await db.task.findUnique({ where: { id }, select: { id: true, title: true, status: true, archivedAt: true, dueOn: true, dueTime: true, estimateMin: true, gcalEventId: true, gcalAccountId: true } });
    if (!t) continue;
    await pushTask(writer as { id: string; writeCalendarId: string }, t);
    n++;
  }
  return n;
}

/** Ticker: push every minute; pull every 15 minutes. Errors are kept on the account for Settings. */
export async function syncCalendars() {
  if (!gcalConfigured()) return "off";
  const accounts = await db.calendarAccount.findMany({ select: { id: true, syncedAt: true } });
  if (!accounts.length) return "none";
  let pushed = 0;
  try {
    pushed = await pushChanged();
  } catch (e) {
    const w = await db.calendarAccount.findFirst({ where: { writeCalendarId: { not: null } }, select: { id: true } });
    if (w) await db.calendarAccount.update({ where: { id: w.id }, data: { lastError: `push: ${e instanceof Error ? e.message : "error"}` } });
  }
  let pulled = 0;
  for (const a of accounts) {
    if (a.syncedAt && Date.now() - a.syncedAt.getTime() < 15 * 60_000) continue;
    try {
      pulled += await pullAccount(a.id);
    } catch (e) {
      await db.calendarAccount.update({ where: { id: a.id }, data: { syncedAt: new Date(), lastError: `pull: ${e instanceof Error ? e.message : "error"}` } });
    }
  }
  return `pushed ${pushed}, pulled ${pulled}`;
}

/** Events in [from, to) for the Calendar page and the Cockpit timeline. */
export async function eventsBetween(from: Date, to: Date) {
  return db.calendarEvent.findMany({
    where: { start: { lt: to }, end: { gt: from } },
    orderBy: { start: "asc" },
    select: { id: true, title: true, start: true, end: true, allDay: true, location: true, link: true, color: true, account: { select: { email: true } } },
  });
}

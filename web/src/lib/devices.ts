import crypto from "node:crypto";

import { rawDb } from "./db";

/**
 * Signed-in devices. Every sign-in creates a DeviceSession row; its id rides in the session
 * cookie (lib/session.ts). Settings → Account lists them ("Pixel · HQ app", "Chrome on Windows")
 * and can sign out any one of them: deleting the row is enough, the cookie then stops working.
 * No server-only import, so scripts/tests can use it.
 */

export const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 14; // 14 days — a daily-use app
const TOUCH_MS = 5 * 60_000; // update "last active" at most every 5 min

export type DeviceInfo = { userAgent?: string | null; country?: string | null };

export const newSessionId = () => crypto.randomBytes(16).toString("hex");

export async function startDeviceSession(userId: string, info: DeviceInfo, id = newSessionId()) {
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  const country = info.country && /^[A-Z]{2}$/.test(info.country) && info.country !== "XX" && info.country !== "T1" ? info.country : null;
  await rawDb.deviceSession.create({ data: { id, userId, userAgent: (info.userAgent ?? "").slice(0, 300), country, expiresAt } });
  return { id, expiresAt };
}

/** The row behind a cookie, if it is still signed in. Touches lastSeenAt (throttled). */
export async function checkDeviceSession(id: string, userId: string) {
  const row = await rawDb.deviceSession.findUnique({ where: { id } });
  if (!row || row.userId !== userId || row.expiresAt.getTime() < Date.now()) return null;
  if (Date.now() - row.lastSeenAt.getTime() > TOUCH_MS) {
    await rawDb.deviceSession.update({ where: { id }, data: { lastSeenAt: new Date() } }).catch(() => {});
  }
  return row;
}

export const listDevices = (userId: string) =>
  rawDb.deviceSession.findMany({ where: { userId, expiresAt: { gt: new Date() } }, orderBy: { lastSeenAt: "desc" } });

export const endDeviceSession = (userId: string, id: string) => rawDb.deviceSession.deleteMany({ where: { id, userId } });

/** Sign out every device of this user, optionally keeping one (the one asking). */
export const endAllDevices = (userId: string, keep?: string | null) =>
  rawDb.deviceSession.deleteMany({ where: { userId, ...(keep ? { id: { not: keep } } : {}) } });

export const renameDevice = (userId: string, id: string, label: string | null) =>
  rawDb.deviceSession.updateMany({ where: { id, userId }, data: { label } });

/** Ticker: drop rows whose cookie has expired anyway. */
export const pruneDeviceSessions = () => rawDb.deviceSession.deleteMany({ where: { expiresAt: { lt: new Date() } } });

/**
 * "Pixel 7 · HQ app", "Chrome on Windows", "Safari on iPhone". Pure; good enough to recognise
 * your own devices, not a full UA parser.
 */
export function deviceName(ua: string): { name: string; kind: "phone" | "tablet" | "computer" | "app" } {
  const s = ua || "";
  const androidApp = /\bHQAndroid\//.test(s) || /; wv\)/.test(s);
  const model = s.match(/Android [\d.]+; (?:[a-z]{2}[-_][a-z]{2}; )?([^;)]+?)(?: Build\/[^;)]*)?[;)]/i)?.[1]?.trim();
  const goodModel = model && !/^(K|Mobile|wv|Linux)$/i.test(model) ? model : null;
  if (androidApp) return { name: `${goodModel ?? "Android phone"} · app`, kind: "app" };

  const browser = /Edg\//.test(s)
    ? "Edge"
    : /OPR\/|Opera/.test(s)
      ? "Opera"
      : /SamsungBrowser/.test(s)
        ? "Samsung Internet"
        : /Firefox\/|FxiOS/.test(s)
          ? "Firefox"
          : /Chrome\/|CriOS/.test(s)
            ? "Chrome"
            : /Safari\//.test(s)
              ? "Safari"
              : "Browser";
  if (/iPad/.test(s)) return { name: `${browser} on iPad`, kind: "tablet" };
  if (/iPhone/.test(s)) return { name: `${browser} on iPhone`, kind: "phone" };
  if (/Android/.test(s)) {
    const tablet = !/Mobile/.test(s);
    return { name: `${browser} on ${goodModel ?? (tablet ? "Android tablet" : "Android phone")}`, kind: tablet ? "tablet" : "phone" };
  }
  const os = /Windows/.test(s) ? "Windows" : /Mac OS X|Macintosh/.test(s) ? "Mac" : /CrOS/.test(s) ? "Chromebook" : /Linux/.test(s) ? "Linux" : null;
  return { name: os ? `${browser} on ${os}` : browser, kind: "computer" };
}

/** "just now", "12 min ago", "3 h ago", "yesterday", "4 days ago", "Nov 21". */
export function timeAgo(d: Date, now = new Date()): string {
  const min = Math.round((now.getTime() - d.getTime()) / 60_000);
  if (min < 2) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h ago`;
  const days = Math.round(h / 24);
  if (days === 1) return "yesterday";
  if (days < 7) return `${days} days ago`;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: process.env.APP_TIMEZONE || "America/Chicago" });
}

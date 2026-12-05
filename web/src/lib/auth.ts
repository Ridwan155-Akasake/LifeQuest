import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";

import { rawDb } from "./db";
import { checkDeviceSession } from "./devices";
import { sessionFromCookie } from "./session";

export { SESSION_COOKIE, cookieOptions } from "./session";
export { checkLogin, hashPassword, normalizeUsername, OWNER_ID, USERNAME_RE, verifyPassword } from "./passwords";
import { OWNER_ID } from "./passwords";

/**
 * Accounts.
 *  - The owner (user id "owner") logs in with the password in .env (OWNER_PASSWORD_HASH/SALT),
 *    username optional — exactly as before accounts existed. Only the owner is admin.
 *  - Members join through a one-time invite link and choose their own password; we store a
 *    PBKDF2-SHA512 hash + salt, never the password.
 */
export type SessionUser = { id: string; username: string; name: string; role: string };

/**
 * The signed-in user, checked against the database (exists, not disabled, password not
 * changed since this cookie, this device not signed out from the device list). Cached for the
 * request.
 */
export const getUser = cache(async (): Promise<SessionUser | null> => {
  const s = await sessionFromCookie();
  if (!s) return null;
  if (s.sid && !(await checkDeviceSession(s.sid, s.userId))) return null;
  const user = await rawDb.user.findUnique({ where: { id: s.userId }, select: { id: true, username: true, name: true, role: true, disabledAt: true, sessionVersion: true, lastSeenAt: true } });
  if (!user || user.disabledAt || user.sessionVersion !== s.sessionVersion) {
    // Legacy owner cookie before the owner row exists (first run after the upgrade).
    if (!user && s.userId === OWNER_ID && s.sessionVersion === 0) {
      const o = await rawDb.user.upsert({ where: { id: OWNER_ID }, update: {}, create: { id: OWNER_ID, username: OWNER_ID, name: "Owner", role: "owner" } });
      return { id: o.id, username: o.username, name: o.name, role: o.role };
    }
    return null;
  }
  if (!user.lastSeenAt || Date.now() - user.lastSeenAt.getTime() > 10 * 60_000) {
    await rawDb.user.update({ where: { id: user.id }, data: { lastSeenAt: new Date() } }).catch(() => {});
  }
  return { id: user.id, username: user.username, name: user.name, role: user.role };
});

export const isSignedIn = async () => !!(await getUser());

/** This device's session id (null for an older cookie that predates the device list). */
export const currentSessionId = cache(async () => (await sessionFromCookie())?.sid ?? null);

/** Gate for every page and server action. Pages redirect; actions get a thrown redirect. */
export async function requireUser(): Promise<SessionUser> {
  const u = await getUser();
  if (!u) redirect("/login");
  return u;
}

export const isAdmin = async () => (await getUser())?.role === "owner";

export async function requireAdmin(): Promise<SessionUser> {
  const u = await requireUser();
  if (u.role !== "owner") redirect("/");
  return u;
}

/** True when the signed-in user is the owner (Ridwan): unlocks his private integrations. */
export const isOwnerUser = async () => (await getUser())?.id === OWNER_ID;

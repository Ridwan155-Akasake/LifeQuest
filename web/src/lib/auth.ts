import "server-only";
import crypto from "node:crypto";
import { redirect } from "next/navigation";
import { cache } from "react";

import { rawDb } from "./db";
import { sessionFromCookie } from "./session";

export { SESSION_COOKIE, createSessionToken, cookieOptions } from "./session";

/**
 * Accounts.
 *  - The owner (user id "owner") logs in with the password in .env (OWNER_PASSWORD_HASH/SALT),
 *    username optional — exactly as before accounts existed. Only the owner is admin.
 *  - Members join through a one-time invite link and choose their own password; we store a
 *    PBKDF2-SHA512 hash + salt, never the password.
 */
const ITERATIONS = 100_000;
const KEYLEN = 64;
export const OWNER_ID = "owner";

const pbkdf2 = (password: string, saltHex: string) => crypto.pbkdf2Sync(password, Buffer.from(saltHex, "hex"), ITERATIONS, KEYLEN, "sha512");

function matches(password: string, saltHex: string | null | undefined, hashHex: string | null | undefined) {
  if (!saltHex || !hashHex || !password) return false;
  const actual = pbkdf2(password, saltHex);
  const expected = Buffer.from(hashHex, "hex");
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

export function hashPassword(password: string): { passwordHash: string; passwordSalt: string } {
  const salt = crypto.randomBytes(16).toString("hex");
  return { passwordHash: pbkdf2(password, salt).toString("hex"), passwordSalt: salt };
}

/** Owner password from .env (kept for the owner, and for old callers). */
export function verifyPassword(password: string): boolean {
  return matches(password, process.env.OWNER_PASSWORD_SALT, process.env.OWNER_PASSWORD_HASH);
}

export const normalizeUsername = (u: string) => u.trim().toLowerCase();
export const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{1,29}$/;

/** Check a login. Blank username (or the owner's) → the .env password. Returns the user or null. */
export async function checkLogin(username: string, password: string) {
  const u = normalizeUsername(username);
  if (!u || u === OWNER_ID || u === (process.env.OWNER_USERNAME ?? "").toLowerCase()) {
    if (!verifyPassword(password)) return null;
    return rawDb.user.upsert({ where: { id: OWNER_ID }, update: {}, create: { id: OWNER_ID, username: OWNER_ID, name: "Owner", role: "owner" } });
  }
  const user = await rawDb.user.findUnique({ where: { username: u } });
  // Same work whether or not the user exists, so timing doesn't reveal usernames.
  const ok = matches(password, user?.passwordSalt ?? "00", user?.passwordHash ?? "00");
  if (!user || !ok || user.disabledAt) return null;
  return user;
}

export type SessionUser = { id: string; username: string; name: string; role: string };

/**
 * The signed-in user, checked against the database (exists, not disabled, password not
 * changed since this cookie). Cached for the request.
 */
export const getUser = cache(async (): Promise<SessionUser | null> => {
  const s = await sessionFromCookie();
  if (!s) return null;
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

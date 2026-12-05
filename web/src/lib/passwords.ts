import "server-only";
import crypto from "node:crypto";

import { rawDb } from "./db";

/**
 * Passwords and login checks (no Next.js imports, so scripts and tests can use them).
 *  - The owner (user id "owner") logs in with the password in .env (OWNER_PASSWORD_HASH/SALT),
 *    username optional. Only the owner is admin.
 *  - Members: PBKDF2-SHA512 hash + salt in the User row, never the password.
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


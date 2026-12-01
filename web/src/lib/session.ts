import "server-only";
import crypto from "node:crypto";
import { cookies } from "next/headers";

/**
 * The session cookie: `<userId>.<sessionVersion>.<expires>.<HMAC>`, signed with
 * OWNER_SESSION_SECRET. Cheap to check (no database), so lib/db.ts can call it on every query
 * to know whose data it may touch. The database check (account disabled? password changed?)
 * happens once per request in requireUser() (lib/auth.ts).
 *
 * Old single-owner cookies (`owner.<expires>.<HMAC>`) still count as the owner, so nobody is
 * logged out by the upgrade to accounts.
 */
export const SESSION_COOKIE = "pp_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 14; // 14 days — a daily-use app

function secret(): string {
  const s = process.env.OWNER_SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("OWNER_SESSION_SECRET is missing or too short (run npm run hash-password)");
  return s;
}

const sign = (payload: string) => crypto.createHmac("sha256", secret()).update(payload).digest("hex");

function safeEqualHex(a: string, b: string) {
  try {
    const x = Buffer.from(a, "hex");
    const y = Buffer.from(b, "hex");
    return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y);
  } catch {
    return false;
  }
}

export function createSessionToken(userId: string, sessionVersion: number): { token: string; expires: Date } {
  if (!/^[a-z0-9]+$/i.test(userId)) throw new Error("Bad user id");
  const exp = Date.now() + SESSION_TTL_MS;
  const payload = `${userId}.${sessionVersion}.${exp}`;
  return { token: `${payload}.${sign(payload)}`, expires: new Date(exp) };
}

export function parseSessionToken(token?: string | null): { userId: string; sessionVersion: number } | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length === 3) {
    // Legacy single-owner cookie.
    const [who, expStr, sig] = parts as [string, string, string];
    if (who !== "owner" || !safeEqualHex(sig, sign(`${who}.${expStr}`))) return null;
    return Date.now() <= Number(expStr) ? { userId: "owner", sessionVersion: 0 } : null;
  }
  if (parts.length !== 4) return null;
  const [userId, sv, expStr, sig] = parts as [string, string, string, string];
  if (!safeEqualHex(sig, sign(`${userId}.${sv}.${expStr}`))) return null;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || Date.now() > exp) return null;
  return { userId, sessionVersion: Number(sv) || 0 };
}

/** Signed-in user id from the cookie (signature + expiry only). Null outside a request. */
export async function sessionUserId(): Promise<string | null> {
  try {
    const jar = await cookies();
    return parseSessionToken(jar.get(SESSION_COOKIE)?.value)?.userId ?? null;
  } catch {
    return null; // not in a request (scripts, ticker) — use runAs()
  }
}

export async function sessionFromCookie() {
  try {
    return parseSessionToken((await cookies()).get(SESSION_COOKIE)?.value);
  } catch {
    return null;
  }
}

export const cookieOptions = (expires: Date) => ({
  httpOnly: true,
  // COOKIE_SECURE=false only for testing over plain http on the LAN; the tunnel is https.
  secure: process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === "true" : process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  expires,
});

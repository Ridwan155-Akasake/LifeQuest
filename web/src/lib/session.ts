import "server-only";
import crypto from "node:crypto";
import { cookies } from "next/headers";

/**
 * The session cookie: `<userId>.<sessionVersion>.<expires>.<deviceSessionId>.<HMAC>`, signed
 * with OWNER_SESSION_SECRET. Cheap to check (no database), so lib/db.ts can call it on every
 * query to know whose data it may touch. The database check (account disabled? password
 * changed? this device signed out?) happens once per request in requireUser() (lib/auth.ts).
 *
 * Older cookies still work so nobody is logged out by an upgrade: `<userId>.<sv>.<exp>.<HMAC>`
 * (before the device list — the app layout swaps them for a device cookie on the next visit)
 * and the single-owner `owner.<expires>.<HMAC>`.
 */
export const SESSION_COOKIE = "pp_session";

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

/** Cookie for one device session (row in DeviceSession, made by lib/devices.ts). */
export function createSessionToken(userId: string, sessionVersion: number, sid: string, expires: Date): { token: string; expires: Date } {
  if (!/^[a-z0-9]+$/i.test(userId)) throw new Error("Bad user id");
  if (!/^[a-f0-9]{32}$/.test(sid)) throw new Error("Bad session id");
  const payload = `${userId}.${sessionVersion}.${expires.getTime()}.${sid}`;
  return { token: `${payload}.${sign(payload)}`, expires };
}

export type ParsedSession = { userId: string; sessionVersion: number; sid: string | null; expires: number };

export function parseSessionToken(token?: string | null): ParsedSession | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length === 3) {
    // Legacy single-owner cookie.
    const [who, expStr, sig] = parts as [string, string, string];
    if (who !== "owner" || !safeEqualHex(sig, sign(`${who}.${expStr}`))) return null;
    return Date.now() <= Number(expStr) ? { userId: "owner", sessionVersion: 0, sid: null, expires: Number(expStr) } : null;
  }
  if (parts.length !== 4 && parts.length !== 5) return null;
  const sig = parts.pop() as string;
  if (!safeEqualHex(sig, sign(parts.join(".")))) return null;
  const [userId, sv, expStr, sid] = parts as [string, string, string, string | undefined];
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || Date.now() > exp) return null;
  return { userId, sessionVersion: Number(sv) || 0, sid: sid ?? null, expires: exp };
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

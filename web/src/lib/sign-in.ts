import "server-only";
import { cookies, headers } from "next/headers";

import { endDeviceSession, startDeviceSession } from "./devices";
import { rawDb } from "./db";
import { cookieOptions, createSessionToken, SESSION_COOKIE, sessionFromCookie } from "./session";

/**
 * Set the session cookie for this device. Only from server actions / route handlers (they may
 * set cookies). `keepCurrent`: reuse this device's row (e.g. after a password change bumped the
 * session version) instead of adding a new device to the list.
 */
export async function signInDevice(userId: string, sessionVersion: number, opts: { keepCurrent?: boolean } = {}) {
  const jar = await cookies();
  const current = await sessionFromCookie();
  let sid: string | null = null;
  let expires: Date | null = null;
  if (opts.keepCurrent && current?.sid && current.userId === userId) {
    const row = await rawDb.deviceSession.findUnique({ where: { id: current.sid } });
    if (row && row.userId === userId && row.expiresAt.getTime() > Date.now()) {
      sid = row.id;
      expires = row.expiresAt;
    }
  }
  if (!sid || !expires) {
    // Signing in on a device that already had a row for someone (or this user): replace it.
    if (current?.sid) await endDeviceSession(current.userId, current.sid).catch(() => {});
    const h = await headers();
    const row = await startDeviceSession(userId, { userAgent: h.get("user-agent"), country: h.get("cf-ipcountry") });
    sid = row.id;
    expires = row.expiresAt;
  }
  const { token } = createSessionToken(userId, sessionVersion, sid, expires);
  jar.set(SESSION_COOKIE, token, cookieOptions(expires));
  return sid;
}

/** Sign out this device: its row goes, and the cookie. */
export async function signOutDevice() {
  const current = await sessionFromCookie();
  if (current?.sid) await endDeviceSession(current.userId, current.sid).catch(() => {});
  (await cookies()).delete(SESSION_COOKIE);
}

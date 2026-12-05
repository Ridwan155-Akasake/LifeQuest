import "server-only";
import crypto from "node:crypto";

import { hashPassword, normalizeUsername, OWNER_ID, USERNAME_RE } from "./passwords";
import { dbFor, rawDb, runAs } from "./db";
import { seedDefaults } from "./defaults";
import { addStarters } from "./routines";

/**
 * Invites and accounts (admin = the owner).
 *  - Invite links are one-time and expire (7 days by default). Only a SHA-256 of the token is
 *    stored, so a database leak doesn't leak working links. The admin sees the link once.
 *  - "join" creates an account (the person picks their own username + password).
 *  - "reset" lets an existing member set a new password (and signs them out everywhere).
 */
export const INVITE_DAYS = 7;
export const PASSWORD_MIN = 10;

const hash = (token: string) => crypto.createHash("sha256").update(token).digest("hex");
const appUrl = () => (process.env.APP_URL ?? "").replace(/\/$/, "");

export async function createInvite(by: string, opts: { kind: "join" | "reset"; note?: string | null; userId?: string; days?: number }) {
  if (opts.kind === "reset") {
    const u = opts.userId ? await rawDb.user.findUnique({ where: { id: opts.userId } }) : null;
    if (!u || u.id === OWNER_ID) throw new Error("Pick a member to reset.");
  }
  const token = crypto.randomBytes(24).toString("base64url");
  const days = Math.min(30, Math.max(1, opts.days ?? INVITE_DAYS));
  await rawDb.invite.create({
    data: { tokenHash: hash(token), kind: opts.kind, note: opts.note?.trim() || null, userId: opts.userId ?? null, createdBy: by, expiresAt: new Date(Date.now() + days * 86_400_000) },
  });
  return `${appUrl()}/${opts.kind === "join" ? "join" : "reset"}/${token}`;
}

/** A link that can still be used (not used, not expired), or null. */
export async function findInvite(token: string, kind: "join" | "reset") {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  const inv = await rawDb.invite.findUnique({ where: { tokenHash: hash(token) } });
  if (!inv || inv.kind !== kind || inv.usedAt || inv.expiresAt < new Date()) return null;
  return inv;
}

export function checkPassword(pw: string, again: string) {
  if (pw.length < PASSWORD_MIN) throw new Error(`Use at least ${PASSWORD_MIN} characters.`);
  if (pw.length > 200) throw new Error("That password is too long.");
  if (pw !== again) throw new Error("The two passwords don't match.");
}

/** Join: create the account + its starter spaces, boards, labels and routines. */
export async function redeemJoin(token: string, input: { username: string; name: string; password: string; again: string }) {
  const username = normalizeUsername(input.username);
  if (!USERNAME_RE.test(username) || username === OWNER_ID) throw new Error("Username: 2–30 letters, numbers, dots, dashes or underscores.");
  const name = input.name.trim().slice(0, 60) || username;
  checkPassword(input.password, input.again);
  const user = await rawDb.$transaction(async (tx) => {
    const inv = await tx.invite.findUnique({ where: { tokenHash: hash(token) } });
    if (!inv || inv.kind !== "join" || inv.usedAt || inv.expiresAt < new Date()) throw new Error("This invite link has expired or was already used. Ask for a new one.");
    if (await tx.user.findUnique({ where: { username } })) throw new Error("That username is taken. Try another.");
    const u = await tx.user.create({ data: { username, name, role: "member", ...hashPassword(input.password) } });
    // Mark used in the same transaction: a link can never make two accounts.
    const n = await tx.invite.updateMany({ where: { id: inv.id, usedAt: null }, data: { usedAt: new Date(), userId: u.id } });
    if (n.count !== 1) throw new Error("This invite link was just used.");
    return u;
  });
  await runAs(user.id, async () => {
    await seedDefaults(dbFor(user.id));
    await addStarters();
  });
  return user;
}

/** Reset: set a new password, sign out every device. */
export async function redeemReset(token: string, password: string, again: string) {
  checkPassword(password, again);
  return rawDb.$transaction(async (tx) => {
    const inv = await tx.invite.findUnique({ where: { tokenHash: hash(token) } });
    if (!inv || inv.kind !== "reset" || inv.usedAt || inv.expiresAt < new Date() || !inv.userId) throw new Error("This reset link has expired or was already used.");
    const n = await tx.invite.updateMany({ where: { id: inv.id, usedAt: null }, data: { usedAt: new Date() } });
    if (n.count !== 1) throw new Error("This reset link was just used.");
    return tx.user.update({ where: { id: inv.userId }, data: { ...hashPassword(password), sessionVersion: { increment: 1 }, disabledAt: null } });
  });
}

/** Member changes their own password (needs the current one). */
export async function changePassword(userId: string, current: string, next: string, again: string) {
  if (userId === OWNER_ID) throw new Error("The owner password lives in the server's .env (npm run hash-password).");
  const u = await rawDb.user.findUnique({ where: { id: userId } });
  if (!u?.passwordSalt || !u.passwordHash) throw new Error("Account not found.");
  const actual = crypto.pbkdf2Sync(current, Buffer.from(u.passwordSalt, "hex"), 100_000, 64, "sha512");
  const expected = Buffer.from(u.passwordHash, "hex");
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) throw new Error("Current password is wrong.");
  checkPassword(next, again);
  return rawDb.user.update({ where: { id: userId }, data: { ...hashPassword(next), sessionVersion: { increment: 1 } } });
}

/** Sign out every device of this user (the current one gets a fresh cookie from the caller). */
export const signOutEverywhere = (userId: string) => rawDb.user.update({ where: { id: userId }, data: { sessionVersion: { increment: 1 } } });

export async function listMembers() {
  const users = await rawDb.user.findMany({ orderBy: { createdAt: "asc" }, select: { id: true, username: true, name: true, role: true, createdAt: true, lastSeenAt: true, disabledAt: true } });
  const counts = await rawDb.task.groupBy({ by: ["userId"], where: { archivedAt: null }, _count: { _all: true } });
  return users.map((u) => ({ ...u, tasks: counts.find((c) => c.userId === u.id)?._count._all ?? 0 }));
}

export async function listInvites() {
  return rawDb.invite.findMany({ where: { usedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: "desc" }, select: { id: true, kind: true, note: true, userId: true, expiresAt: true, createdAt: true } });
}

export const revokeInvite = (id: string) => rawDb.invite.update({ where: { id }, data: { expiresAt: new Date() } });

export async function setDisabled(userId: string, disabled: boolean) {
  if (userId === OWNER_ID) throw new Error("The owner can't be disabled.");
  if (disabled) await rawDb.deviceSession.deleteMany({ where: { userId } });
  return rawDb.user.update({ where: { id: userId }, data: { disabledAt: disabled ? new Date() : null, sessionVersion: { increment: 1 } } });
}

/** Delete an account and ALL its data (cascades). Uploaded files are removed by the caller. */
export async function deleteMember(userId: string) {
  if (userId === OWNER_ID) throw new Error("The owner can't be deleted.");
  const files = await rawDb.attachment.findMany({ where: { userId }, select: { id: true } });
  await rawDb.user.delete({ where: { id: userId } });
  return files.map((f) => f.id);
}

/** Everything a person has in HQ, as one JSON document (Settings → Account → Export). */
export async function exportMine(userId: string) {
  const d = dbFor(userId);
  const [user, spaces, areas, boards, columns, tasks, habitChecks, labels, activity, dailyLogs, routines, clips, feed, focus, settings, attachments, trackers, devices] = await Promise.all([
    rawDb.user.findUnique({ where: { id: userId }, select: { username: true, name: true, role: true, createdAt: true } }),
    d.space.findMany(),
    d.area.findMany(),
    d.board.findMany(),
    d.column.findMany(),
    d.task.findMany({ include: { labels: true } }),
    d.habitCheck.findMany(),
    d.label.findMany(),
    d.activity.findMany(),
    d.dailyLog.findMany(),
    d.routine.findMany(),
    d.clip.findMany(),
    d.feedItem.findMany(),
    d.focusSession.findMany(),
    // Secrets (bot token) are left out of the export.
    d.setting.findMany({ where: { NOT: { key: "telegram" } } }),
    d.attachment.findMany({ select: { id: true, taskId: true, name: true, mime: true, size: true, createdAt: true } }),
    d.tracker.findMany({ include: { entries: { orderBy: { at: "asc" }, select: { value: true, note: true, at: true } } } }),
    // Session ids are secrets (they sign a device in): left out.
    rawDb.deviceSession.findMany({ where: { userId }, select: { userAgent: true, label: true, country: true, createdAt: true, lastSeenAt: true, expiresAt: true } }),
  ]);
  return { exportedAt: new Date().toISOString(), app: process.env.APP_NAME || "HQ", user, spaces, areas, boards, columns, tasks, habitChecks, labels, activity, dailyLogs, routines, clips, feed, focus, settings, attachments, trackers, devices };
}

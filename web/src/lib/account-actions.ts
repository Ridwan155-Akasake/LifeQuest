"use server";

import { unlink } from "node:fs/promises";
import path from "node:path";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import * as accounts from "./accounts";
import { currentSessionId, requireAdmin, requireUser } from "./auth";
import { endAllDevices, endDeviceSession, renameDevice } from "./devices";
import { sessionFromCookie } from "./session";
import { signInDevice } from "./sign-in";
import { UPLOAD_DIR } from "./files";
import type { Result } from "./domain";
import { rawDb } from "./db";

/** Accounts: join / reset (public, by link), account settings (signed in), admin (owner). */

const fail = (e: unknown): Result => ({ ok: false, error: e instanceof z.ZodError ? (e.issues[0]?.message ?? "Invalid input") : e instanceof Error ? e.message : "Something went wrong" });

const signIn = (userId: string, sessionVersion: number) => signInDevice(userId, sessionVersion);

/** After the session version went up: drop every other device, keep this one signed in. */
async function keepOnlyThisDevice(userId: string, sessionVersion: number) {
  await endAllDevices(userId, await currentSessionId());
  await signInDevice(userId, sessionVersion, { keepCurrent: true });
}

// ── Public: by link ──────────────────────────────────────────────────────────

export async function joinAction(token: string, _: Result | undefined, form: FormData): Promise<Result> {
  try {
    const user = await accounts.redeemJoin(z.string().max(80).parse(token), {
      username: String(form.get("username") ?? ""),
      name: String(form.get("name") ?? ""),
      password: String(form.get("password") ?? ""),
      again: String(form.get("again") ?? ""),
    });
    await signIn(user.id, user.sessionVersion);
  } catch (e) {
    return fail(e);
  }
  redirect("/?welcome=1");
}

export async function resetAction(token: string, _: Result | undefined, form: FormData): Promise<Result> {
  try {
    const user = await accounts.redeemReset(z.string().max(80).parse(token), String(form.get("password") ?? ""), String(form.get("again") ?? ""));
    await endAllDevices(user.id);
    await signIn(user.id, user.sessionVersion);
  } catch (e) {
    return fail(e);
  }
  redirect("/");
}

// ── Signed in: your account ──────────────────────────────────────────────────

export async function changePasswordAction(_: Result | undefined, form: FormData): Promise<Result> {
  const me = await requireUser();
  try {
    const u = await accounts.changePassword(me.id, String(form.get("current") ?? ""), String(form.get("password") ?? ""), String(form.get("again") ?? ""));
    await keepOnlyThisDevice(u.id, u.sessionVersion); // other devices are signed out, this one stays in
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function renameAction(name: string): Promise<Result> {
  const me = await requireUser();
  try {
    await rawDb.user.update({ where: { id: me.id }, data: { name: z.string().trim().min(1, "Type a name").max(60).parse(name) } });
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function signOutEverywhereAction(): Promise<Result> {
  const me = await requireUser();
  const u = await accounts.signOutEverywhere(me.id);
  await keepOnlyThisDevice(u.id, u.sessionVersion);
  revalidatePath("/settings");
  return { ok: true };
}

// ── Signed in: devices ───────────────────────────────────────────────────────

export async function signOutDeviceAction(id: string): Promise<Result> {
  const me = await requireUser();
  const sid = z.string().regex(/^[a-f0-9]{32}$/).safeParse(id);
  if (!sid.success) return { ok: false, error: "Unknown device" };
  if (sid.data === (await currentSessionId())) return { ok: false, error: "That's this device — use Sign out instead." };
  await endDeviceSession(me.id, sid.data);
  revalidatePath("/settings");
  return { ok: true };
}

export async function renameDeviceAction(id: string, label: string): Promise<Result> {
  const me = await requireUser();
  try {
    const v = z.object({ id: z.string().regex(/^[a-f0-9]{32}$/), label: z.string().trim().max(40) }).parse({ id, label });
    await renameDevice(me.id, v.id, v.label || null);
    revalidatePath("/settings");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/**
 * Older cookies (from before the device list) get a device row + new cookie on their next visit,
 * so every signed-in device shows up in the list. Called once by <SessionUpgrade/> in the layout.
 */
export async function upgradeSessionAction(): Promise<Result> {
  const s = await sessionFromCookie();
  if (!s || s.sid) return { ok: true };
  const me = await requireUser(); // checks the old cookie is still valid (version, not disabled)
  const u = await rawDb.user.findUnique({ where: { id: me.id }, select: { sessionVersion: true } });
  if (!u) return { ok: false, error: "No account" };
  await signInDevice(me.id, u.sessionVersion);
  return { ok: true };
}

// ── Admin (owner) ────────────────────────────────────────────────────────────

export async function createInviteAction(input: unknown): Promise<Result<{ link: string }>> {
  const admin = await requireAdmin();
  try {
    const v = z.object({ kind: z.enum(["join", "reset"]), note: z.string().max(80).optional(), userId: z.string().max(64).optional(), days: z.number().int().min(1).max(30).optional() }).parse(input);
    const link = await accounts.createInvite(admin.id, v);
    revalidatePath("/admin");
    return { ok: true, data: { link } };
  } catch (e) {
    return fail(e) as Result<{ link: string }>;
  }
}

export async function revokeInviteAction(id: string): Promise<Result> {
  await requireAdmin();
  await accounts.revokeInvite(z.string().max(64).parse(id));
  revalidatePath("/admin");
  return { ok: true };
}

export async function setDisabledAction(userId: string, disabled: boolean): Promise<Result> {
  await requireAdmin();
  try {
    await accounts.setDisabled(z.string().max(64).parse(userId), z.boolean().parse(disabled));
    revalidatePath("/admin");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteMemberAction(userId: string, confirmUsername: string): Promise<Result> {
  await requireAdmin();
  try {
    const u = await rawDb.user.findUnique({ where: { id: z.string().max(64).parse(userId) } });
    if (!u) throw new Error("Account not found.");
    if (confirmUsername.trim().toLowerCase() !== u.username) throw new Error(`Type ${u.username} to confirm.`);
    const files = await accounts.deleteMember(u.id);
    await Promise.all(files.map((f) => unlink(path.join(UPLOAD_DIR, f.replace(/[^a-z0-9]/gi, ""))).catch(() => {})));
    revalidatePath("/admin");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

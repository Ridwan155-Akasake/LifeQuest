"use server";

import { unlink } from "node:fs/promises";
import path from "node:path";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";

import * as accounts from "./accounts";
import { cookieOptions, createSessionToken, requireAdmin, requireUser, SESSION_COOKIE } from "./auth";
import { UPLOAD_DIR } from "./files";
import type { Result } from "./domain";
import { rawDb } from "./db";

/** Accounts: join / reset (public, by link), account settings (signed in), admin (owner). */

const fail = (e: unknown): Result => ({ ok: false, error: e instanceof z.ZodError ? (e.issues[0]?.message ?? "Invalid input") : e instanceof Error ? e.message : "Something went wrong" });

async function signIn(userId: string, sessionVersion: number) {
  const { token, expires } = createSessionToken(userId, sessionVersion);
  (await cookies()).set(SESSION_COOKIE, token, cookieOptions(expires));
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
    await signIn(u.id, u.sessionVersion); // other devices are signed out, this one stays in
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
  await signIn(u.id, u.sessionVersion);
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

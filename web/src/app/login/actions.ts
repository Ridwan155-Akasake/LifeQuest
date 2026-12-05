"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { checkLogin, normalizeUsername } from "@/lib/auth";
import { signInDevice, signOutDevice } from "@/lib/sign-in";

// In-memory throttle: 5 wrong tries per IP, and per username, per 15 min (per server process —
// Cloudflare sits in front as well). Per-username stops slow guessing from many IPs.
const attempts = new Map<string, { n: number; until: number }>();
const LIMIT = 5;
const WINDOW = 15 * 60_000;

const blocked = (key: string, now: number) => {
  const a = attempts.get(key);
  return !!a && a.n >= LIMIT && now < a.until;
};
const fail = (key: string, now: number) => {
  const a = attempts.get(key);
  attempts.set(key, a && now < a.until ? { n: a.n + 1, until: a.until } : { n: 1, until: now + WINDOW });
};

export async function loginAction(_: { error?: string } | undefined, form: FormData): Promise<{ error?: string }> {
  // Behind Cloudflare Tunnel the real client IP is cf-connecting-ip; x-forwarded-for otherwise.
  const h = await headers();
  const ip = h.get("cf-connecting-ip") || h.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const username = normalizeUsername(String(form.get("username") ?? ""));
  const password = String(form.get("password") ?? "");
  const now = Date.now();
  const keys = [`ip:${ip}`, `u:${username || "owner"}`];
  if (keys.some((k) => blocked(k, now))) return { error: "Too many attempts. Try again in a few minutes." };

  const user = await checkLogin(username, password);
  if (!user) {
    keys.forEach((k) => fail(k, now));
    return { error: username ? "Wrong username or password." : "Wrong password." };
  }
  keys.forEach((k) => attempts.delete(k));

  await signInDevice(user.id, user.sessionVersion);
  redirect("/");
}

export async function logoutAction() {
  await signOutDevice();
  redirect("/login");
}

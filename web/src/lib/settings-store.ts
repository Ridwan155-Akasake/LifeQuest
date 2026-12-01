import "server-only";
import type { Prisma } from "@prisma/client";

import { db, me } from "./db";

/** Per-person key → JSON settings ("app", "telegram", "energy", "arcnir"…). */
export async function getSetting<T = unknown>(key: string): Promise<T | null> {
  const row = await db.setting.findFirst({ where: { key } });
  return (row?.value as T | undefined) ?? null;
}

export async function setSetting(key: string, value: Prisma.InputJsonValue) {
  const userId = await me();
  await db.setting.upsert({ where: { userId_key: { userId, key } }, update: { value }, create: { key, value } });
}

export async function deleteSetting(key: string) {
  await db.setting.deleteMany({ where: { key } });
}

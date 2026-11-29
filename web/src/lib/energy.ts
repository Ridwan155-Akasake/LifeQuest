import "server-only";

import { db } from "./db";
import { todayISO } from "./dates";
import type { Energy } from "./domain";

/** "How's your energy?" — asked on the Now screen, good for today only. */
export async function getEnergy(): Promise<Energy | null> {
  const row = await db.setting.findUnique({ where: { key: "energy" } });
  const v = row?.value as { on?: string; level?: Energy } | null;
  return v?.on === todayISO() && v.level ? v.level : null;
}

export async function setEnergy(level: Energy | null) {
  const value = { on: todayISO(), level };
  await db.setting.upsert({ where: { key: "energy" }, update: { value }, create: { key: "energy", value } });
}

import "server-only";

import { db } from "./db";
import { todayISO } from "./dates";
import type { Energy } from "./domain";
import { getSetting, setSetting } from "./settings-store";

/** "How's your energy?" — asked on the Now screen, good for today only. */
export async function getEnergy(): Promise<Energy | null> {
  const v = await getSetting<{ on?: string; level?: Energy }>("energy");
  return v?.on === todayISO() && v.level ? v.level : null;
}

export async function setEnergy(level: Energy | null) {
  const value = { on: todayISO(), level };
  await setSetting("energy", value);
}

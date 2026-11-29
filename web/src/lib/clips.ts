import "server-only";

import { db } from "./db";

/** Shared clipboard between phone and PC. Keeps the newest 200 unpinned clips. */
export const CLIP_MAX = 20_000;

export async function listClips() {
  return db.clip.findMany({ orderBy: [{ pinned: "desc" }, { createdAt: "desc" }], take: 200 });
}

export async function addClip(text: string) {
  const clip = await db.clip.create({ data: { text } });
  const old = await db.clip.findMany({ where: { pinned: false }, orderBy: { createdAt: "desc" }, skip: 200, select: { id: true } });
  if (old.length) await db.clip.deleteMany({ where: { id: { in: old.map((o) => o.id) } } });
  return clip;
}

export const pinClip = (id: string, pinned: boolean) => db.clip.update({ where: { id }, data: { pinned } });
export const deleteClip = (id: string) => db.clip.delete({ where: { id } });

import "server-only";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

import { db } from "./db";

/**
 * Photo attachments. Files live on the server's disk (UPLOAD_DIR, in Docker
 * ./data/uploads → /app/uploads), named by the Attachment id; the DB keeps type and size.
 */

export const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(/* turbopackIgnore: true */ process.cwd(), "uploads");
export const MAX_UPLOAD = 15 * 1024 * 1024;
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/heic", "image/heif"];

const fileFor = (id: string) => path.join(UPLOAD_DIR, id.replace(/[^a-z0-9]/gi, ""));

export async function saveAttachment(taskId: string, file: File) {
  if (!IMAGE_TYPES.includes(file.type)) throw new Error("Only photos for now (JPEG, PNG, WebP, GIF, HEIC).");
  if (file.size > MAX_UPLOAD) throw new Error("That photo is over 15 MB.");
  await mkdir(UPLOAD_DIR, { recursive: true });
  const a = await db.attachment.create({ data: { taskId, kind: "image", mime: file.type, size: file.size, name: file.name?.slice(0, 200) || null } });
  try {
    await writeFile(fileFor(a.id), Buffer.from(await file.arrayBuffer()));
  } catch (e) {
    await db.attachment.delete({ where: { id: a.id } });
    throw e;
  }
  return a;
}

export async function readAttachment(id: string) {
  const a = await db.attachment.findUnique({ where: { id } });
  if (!a) return null;
  try {
    return { a, bytes: await readFile(fileFor(a.id)) };
  } catch {
    return null;
  }
}

export async function deleteAttachment(id: string) {
  await db.attachment.delete({ where: { id } });
  await unlink(fileFor(id)).catch(() => {});
}

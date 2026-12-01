import { revalidatePath } from "next/cache";

import { isSignedIn } from "@/lib/auth";
import { db } from "@/lib/db";
import { saveAttachment } from "@/lib/files";
import { defaultSpaceId, getScope } from "@/lib/scope";
import { quickCapture } from "@/lib/work";

/**
 * POST /api/upload (multipart): photo + optional `text` → a new Inbox task with the photo,
 * or with `taskId` → the photo is added to that task.
 */
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!(await isSignedIn())) return new Response("Unauthorized", { status: 401 });
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || file.size === 0) return Response.json({ error: "No photo attached" }, { status: 400 });
  const taskId = String(form?.get("taskId") ?? "").slice(0, 64);
  const text = String(form?.get("text") ?? "").trim().slice(0, 300);

  try {
    let task: { id: string; title: string };
    if (taskId) {
      const t = await db.task.findUnique({ where: { id: taskId }, select: { id: true, title: true } });
      if (!t) return Response.json({ error: "Task not found" }, { status: 404 });
      task = t;
    } else {
      const scope = await getScope();
      const now = new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: process.env.APP_TIMEZONE || "America/Chicago" });
      const t = await quickCapture(text || `Photo ${now}`, { spaceId: defaultSpaceId(scope), spaces: scope.spaces });
      task = { id: t.id, title: t.title };
    }
    await saveAttachment(task.id, file);
    revalidatePath("/", "layout");
    return Response.json({ ok: true, task });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Upload failed" }, { status: 400 });
  }
}

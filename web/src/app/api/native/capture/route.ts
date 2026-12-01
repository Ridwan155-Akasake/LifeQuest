import { z } from "zod";

import { isSignedIn } from "@/lib/auth";
import { addClip, CLIP_MAX } from "@/lib/clips";
import { formatClock, relativeDue, todayISO } from "@/lib/dates";
import { db } from "@/lib/db";
import { defaultSpaceId, getScope } from "@/lib/scope";
import { quickCapture } from "@/lib/work";

/**
 * POST /api/native/capture — the Android floating box (Quick add / Clipboard widgets).
 * { mode: "task", text } → same as the capture bar (dates, key phrases…); { mode: "clip", text }
 * → a clipboard entry. Returns a short line for the "Added ✓" toast.
 */
export const dynamic = "force-dynamic";

const input = z.object({ mode: z.enum(["task", "clip"]), text: z.string().trim().min(1, "Type something first").max(CLIP_MAX) });

export async function POST(req: Request) {
  if (!(await isSignedIn())) return new Response("Unauthorized", { status: 401 });
  const parsed = input.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0]?.message ?? "Invalid" }, { status: 400 });
  const { mode, text } = parsed.data;
  try {
    if (mode === "clip") {
      await addClip(text);
      return Response.json({ ok: true, message: "Saved to your clipboard" });
    }
    const scope = await getScope();
    const t = await quickCapture(text.slice(0, 1500), { spaceId: defaultSpaceId(scope), spaces: scope.spaces, phrases: scope.settings.phrases });
    const row = await db.task.findUnique({ where: { id: t.id }, select: { dueOn: true, dueTime: true, space: { select: { name: true } } } });
    const due = row?.dueOn ? relativeDue(row.dueOn.toISOString().slice(0, 10), todayISO()).label : "Inbox";
    const when = `${due}${row?.dueTime ? ` ${formatClock(row.dueTime)}` : ""}`;
    return Response.json({ ok: true, id: t.id, message: `Added “${t.title}” → ${row?.space?.name ? `${row.space.name} · ` : ""}${when}`, startNow: t.startNow });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Couldn't save" }, { status: 400 });
  }
}

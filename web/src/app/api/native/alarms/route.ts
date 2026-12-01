import { isSignedIn } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatClock } from "@/lib/dates";
import { CLOSED } from "@/lib/domain";
import { getSettings } from "@/lib/scope";

/**
 * GET /api/native/alarms — for the Android app: reminders in the next 48 h that haven't
 * fired yet. The app turns each into an exact alarm that rings over the lock screen.
 */
export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await isSignedIn())) return new Response("Unauthorized", { status: 401 });
  const s = await getSettings();
  const now = Date.now();
  const rows = await db.task.findMany({
    where: { archivedAt: null, status: { notIn: [...CLOSED] }, remindedAt: null, remindAt: { gte: new Date(now - 60_000), lte: new Date(now + 48 * 3_600_000) } },
    orderBy: { remindAt: "asc" },
    take: 100,
    select: { id: true, title: true, remindAt: true, dueTime: true, space: { select: { name: true } }, parent: { select: { title: true } } },
  });
  return Response.json({
    nag: s.reminders.nag,
    everyMin: s.reminders.everyMin,
    alarms: rows.map((t) => ({
      taskId: t.id,
      title: t.title,
      body: [t.dueTime && formatClock(t.dueTime), t.space?.name, t.parent?.title].filter(Boolean).join(" · "),
      at: t.remindAt!.getTime(),
    })),
  });
}

import { isOwner } from "@/lib/auth";
import { getHome } from "@/lib/play";
import { getScope, inScope } from "@/lib/scope";

/** GET /api/native/now — the Android widgets: your NOW task, the next few, level and streak. */
export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await isOwner())) return new Response("Unauthorized", { status: 401 });
  const home = await getHome(inScope(await getScope()));
  const n = home.queue[0];
  return Response.json({
    now: n ? { id: n.id, title: n.title, reason: n.reason, kind: n.kind } : null,
    level: home.player.level,
    streak: home.player.streak,
    counts: home.counts,
    // Today widget: the next few, in Now order.
    list: home.queue.slice(0, 6).map((q) => ({ id: q.id, title: q.title, reason: q.reason, kind: q.kind })),
  });
}

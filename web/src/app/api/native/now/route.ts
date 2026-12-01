import { isSignedIn } from "@/lib/auth";
import { listClips } from "@/lib/clips";
import { getFeed, getHome } from "@/lib/play";
import { getScope, inScope, listSpaces } from "@/lib/scope";

/**
 * GET /api/native/now — everything the Android widgets show: the NOW task, today's list per
 * space (for the Today widget's tabs), the latest Feed entries and the latest clips.
 */
export const dynamic = "force-dynamic";

const row = (q: { id: string; title: string; reason: string; kind: string }) => ({ id: q.id, title: q.title, reason: q.reason, kind: q.kind });

export async function GET() {
  if (!(await isSignedIn())) return new Response("Unauthorized", { status: 401 });
  const scope = await getScope();
  const [home, all, spaces, feed, clips] = await Promise.all([getHome(inScope(scope)), getHome({}), listSpaces(), getFeed({}, 30), listClips()]);
  const n = home.queue[0];
  const lists: Record<string, ReturnType<typeof row>[]> = { all: all.queue.slice(0, 8).map(row) };
  for (const s of spaces) lists[s.slug] = all.queue.filter((q) => q.space?.slug === s.slug).slice(0, 8).map(row);
  return Response.json({
    now: n ? { id: n.id, title: n.title, reason: n.reason, kind: n.kind } : null,
    level: home.player.level,
    streak: home.player.streak,
    counts: home.counts,
    // Today widget: the next few, in Now order (kept for 1.1), plus per-space lists for tabs.
    list: home.queue.slice(0, 6).map(row),
    lists,
    spaces: spaces.slice(0, 3).map((s) => ({ slug: s.slug, name: s.name })),
    // Feed widget: what happened (done, reminders, Telegram / homelab), not "task created" noise.
    feed: feed.filter((f) => f.type !== "task.created").slice(0, 8).map((f) => ({ id: f.id, at: f.at, time: f.time, day: f.day, type: f.type, text: f.text, body: f.body })),
    clips: [...clips]
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, 5)
      .map((c) => ({ id: c.id, text: c.text.slice(0, 2000), at: c.createdAt.toISOString() })),
  });
}

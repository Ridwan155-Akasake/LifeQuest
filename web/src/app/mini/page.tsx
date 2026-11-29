import { requireOwner } from "@/lib/auth";
import { listClips } from "@/lib/clips";
import { getHome } from "@/lib/play";
import { getScope, inScope } from "@/lib/scope";
import { PlayProvider } from "@/components/play/play-provider";
import { MiniView } from "@/components/mini/mini-view";

export const dynamic = "force-dynamic";
export const metadata = { title: "HQ mini" };

/**
 * /mini — the PC widget. A small always-on-top window (Chrome/Edge picture-in-picture, or a
 * popup) with the NOW task, START/Done, the next few, quick add and the latest clip.
 */
export default async function MiniPage() {
  await requireOwner();
  const scope = await getScope();
  const [home, clips] = await Promise.all([getHome(inScope(scope)), listClips()]);
  // "Copy latest" = the newest clip, not a pinned one.
  const clip = [...clips].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
  return (
    <PlayProvider sound={scope.settings.sound} level={home.player.level} rewards={scope.settings.rewards}>
      <MiniView
        queue={home.queue.slice(0, 4).map((q) => ({ id: q.id, title: q.title, kind: q.kind, reason: q.reason, estimateMin: q.estimateMin, firstStep: q.firstStep, steps: q.steps }))}
        player={{ level: home.player.level, streak: home.player.streak, toNext: home.player.toNext }}
        counts={home.counts}
        clip={clip ? { id: clip.id, text: clip.text } : null}
        phrases={scope.settings.phrases}
      />
    </PlayProvider>
  );
}

import Link from "next/link";

import { logoutAction } from "@/app/login/actions";
import { currentSessionId, requireUser } from "@/lib/auth";
import { formatClock, todayISO, weekdayOf } from "@/lib/dates";
import { getPlayer } from "@/lib/play";
import { reviewDoneThisWeek } from "@/lib/review";
import { getScope } from "@/lib/scope";
import { listBoards } from "@/lib/work";
import { appName } from "@/components/account/auth-card";
import { CaptureBar } from "@/components/capture/capture-bar";
import { MiniWindowButton } from "@/components/mini/mini-view";
import { PlayProvider } from "@/components/play/play-provider";
import { SideNav, TabBar } from "@/components/shell/nav";
import { SpaceSwitcher } from "@/components/shell/space-switcher";
import { Tour } from "@/components/help/tour";
import { SessionUpgrade } from "@/components/account/devices";
import { getSetting } from "@/lib/settings-store";

export const dynamic = "force-dynamic";

/**
 * Owner-only shell. Phone: space switcher on top, tab bar (Now / Plan / Feed / Me) at the
 * bottom. Desktop: sidebar. The PlayProvider (focus timer + rewards) wraps every page.
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await requireUser();
  const sunday = weekdayOf(todayISO()) === "sun";
  const [boards, scope, player, reviewed, tour, sid] = await Promise.all([listBoards(), getScope(), getPlayer(), sunday ? reviewDoneThisWeek() : Promise.resolve(true), getSetting<{ done?: boolean }>("tour"), currentSessionId()]);
  const spaces = scope.spaces.map(({ slug, name, color }) => ({ slug, name, color }));
  const resting = scope.resting.map(({ slug, name, color }) => ({ slug, name, color }));

  return (
    <PlayProvider sound={scope.settings.sound} level={player.level} rewards={scope.settings.rewards}>
      <div className="flex min-h-dvh flex-col md:flex-row">
        <aside className="hidden border-r border-line bg-base-2 md:sticky md:top-0 md:flex md:h-dvh md:w-60 md:shrink-0 md:flex-col md:overflow-y-auto md:px-3 md:py-5">
          <Link href="/" className="px-3 pb-6 font-display text-xl font-extrabold tracking-tight">
            {appName()}<span className="text-accent">.</span>
          </Link>
          {/* Simple-tracker scope: the job-hunt board is parked (data kept, just not in the menu). */}
          <SideNav boards={boards.filter((b) => b.kind !== "jobs")} admin={me.role === "owner"} />
          <MiniWindowButton className="mt-auto mb-3 rounded-btn border border-line px-3 py-2 text-left text-xs text-fg-muted hover:border-accent hover:text-fg" />
          <form action={logoutAction} className="px-3">
            <button className="text-xs text-fg-faint hover:text-fg">Sign out</button>
          </form>
        </aside>
        <main className="min-w-0 flex-1 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-28 md:px-8 md:pt-6 md:pb-10">
          <div className="mx-auto flex max-w-5xl flex-col gap-3">
            <div className="flex items-center gap-3">
              <Link href="/" className="font-display text-lg font-extrabold md:hidden" aria-label={`${appName()} home`}>
                {appName()}<span className="text-accent">.</span>
              </Link>
              <SpaceSwitcher active={scope.active} spaces={spaces} resting={resting} workStart={formatClock(scope.settings.workHours.start)} />
            </div>
            <CaptureBar spaces={spaces} activeSpace={scope.active} phrases={scope.settings.phrases} headsUpDefault={scope.settings.reminders.headsUpMin} />
            {!reviewed && (
              <Link href="/review" className="flex items-center justify-between gap-3 rounded-card border border-accent/40 bg-accent/10 px-4 py-2.5 text-sm">
                <span>
                  <b>Sunday:</b> weekly review time. Ten minutes, +30 XP.
                </span>
                <span className="font-semibold text-accent">Start →</span>
              </Link>
            )}
          </div>
          {children}
        </main>
        <TabBar tabs={scope.settings.tabs} />
      </div>
      <Tour appName={appName()} done={!!tour?.done} />
      {!sid && <SessionUpgrade />}
    </PlayProvider>
  );
}

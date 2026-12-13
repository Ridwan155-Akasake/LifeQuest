import { stat } from "node:fs/promises";
import path from "node:path";
import Link from "next/link";

import { RestartTour } from "@/components/help/tour";
import { getUser } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const metadata = { title: "Help & manual" };

const SECTIONS = [
  ["start", "Start here"],
  ["now", "The Now screen"],
  ["add", "Adding tasks"],
  ["shortcuts", "Typing shortcuts"],
  ["finish", "Finishing things"],
  ["focus", "Focus timer"],
  ["xp", "XP, levels & bosses"],
  ["plan", "Plan, Quests & task pages"],
  ["spaces", "Personal & Work"],
  ["reminders", "Reminders & notifications"],
  ["track", "Track"],
  ["routines", "Routines"],
  ["clipboard", "Clipboard"],
  ["feed", "Feed & weekly review"],
  ["phone", "On your phone"],
  ["account", "Settings, account & privacy"],
  ["trouble", "Something’s not working"],
] as const;

function H({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <h2 id={id} className="mt-12 scroll-mt-6 font-display text-2xl font-extrabold text-fg">
      <a href={`#${id}`} className="hover:text-accent">
        {children}
      </a>
    </h2>
  );
}

const Tip = ({ children }: { children: React.ReactNode }) => <p className="rounded-btn border border-accent/30 bg-accent/5 px-3 py-2 text-sm">💡 {children}</p>;

/**
 * The manual for the current version — public (shareable before someone joins), plain
 * language. Signed-in people also get a "take the guided tour again" button.
 */
export default async function HelpPage() {
  const app = process.env.APP_NAME || "HQ";
  const user = await getUser().catch(() => null);
  const apk = await stat(path.join(process.env.DOWNLOAD_DIR || "/app/downloads", "hq.apk")).then(() => true).catch(() => false);

  return (
    <main className="mx-auto max-w-3xl px-4 py-10 leading-relaxed text-fg-muted [&_b]:text-fg [&_code]:rounded [&_code]:bg-surface [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:text-[13px] [&_code]:text-accent [&_h3]:mt-6 [&_h3]:font-semibold [&_h3]:text-fg [&_li]:mt-1 [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:mt-3 [&_ul]:list-disc [&_ul]:pl-6">
      <div className="flex items-center justify-between gap-3">
        <Link href="/" className="font-display text-xl font-extrabold text-fg">
          {app}
          <span className="text-accent">.</span>
        </Link>
        {user ? (
          <Link href="/" className="text-sm text-accent underline">
            ← Back to the app
          </Link>
        ) : (
          <Link href="/login" className="text-sm text-accent underline">
            Sign in
          </Link>
        )}
      </div>

      <h1 className="mt-8 font-display text-4xl font-extrabold text-fg">Help & manual</h1>
      <p>
        {app} is a to-do app built for brains that wander (ADHD-friendly): it shows <b>one thing at a time</b>, keeps reminding you until you answer, makes starting easy and rewards finishing. This page explains what everything is and where to find it.
      </p>
      {user && (
        <div className="mt-4 flex flex-wrap gap-2">
          <RestartTour className="rounded-btn bg-accent px-4 py-2 text-sm font-semibold text-ink" />
        </div>
      )}

      <nav aria-label="Contents" className="mt-6 flex flex-wrap gap-1.5">
        {SECTIONS.map(([id, label]) => (
          <a key={id} href={`#${id}`} className="rounded-full border border-line-strong px-3 py-1 text-xs hover:border-accent hover:text-fg">
            {label}
          </a>
        ))}
      </nav>

      <H id="start">Start here</H>
      <ol>
        <li>
          <b>Add one task</b> in the box at the top of every page — e.g. <code>call the dentist tomorrow 3pm</code> — and press Enter.
        </li>
        <li>
          <b>Turn on notifications</b>: Settings → Notifications → <i>Turn on notifications</i>. This is how reminders reach you.
        </li>
        <li>
          <b>Tap START</b> on the Now screen and finish one small thing. That’s the whole loop.
        </li>
      </ol>
      <Tip>Lost? Settings → Help → “Take the guided tour again” walks you through the screen in a minute.</Tip>

      <H id="now">The Now screen</H>
      <p>The home screen. Instead of a long list, it shows the <b>one thing</b> that matters most right now — something due soon, overdue, or one of this week’s focus tasks. Underneath:</p>
      <ul>
        <li>
          <b>START</b> — opens the focus timer for that task.
        </li>
        <li>
          <b>Not now</b> — puts it at the back of the line for today.
        </li>
        <li>
          <b>Not doing it</b> — lets go of it for good. Add a short reason (“no longer needed”). No guilt: it’s closed, not failed.
        </li>
        <li>
          <b>Too big? Split it</b> — add 2–3 tiny steps so it’s easy to start.
        </li>
        <li>
          <b>Already done ✓</b> — tick it off.
        </li>
      </ul>
      <p>Also on this screen:</p>
      <ul>
        <li>
          <b>Energy right now</b> (Low · OK · High) — Low puts easy things first, High puts hard things first. Every tap is saved to your Energy history in Track.
        </li>
        <li>
          <b>Waiting mode</b> — when something is coming up in a while (e.g. a call in 40 minutes), it suggests short tasks that fit before it.
        </li>
        <li>
          <b>👣 Just do this first</b> — the tiny first step, if the task has one.
        </li>
        <li>
          <b>Bosses</b> — overdue tasks. Beating one gives bonus XP.
        </li>
        <li>
          <b>Routines</b> and <b>Habits</b> — one-tap chips on the side.
        </li>
      </ul>
      <Tip>Prefer a different look? Settings → Home screen: Hybrid (default), Quest (game board) or Cockpit (timeline + feed).</Tip>

      <H id="add">Adding tasks</H>
      <p>
        The box at the top of every page. Type the task the way you’d say it and press <b>Enter</b>. Under the box you’ll see what was understood (date, reminder, repeat…) before it’s saved. On a computer, press <b>/</b> anywhere to jump to the box.
      </p>
      <ul>
        <li>
          <b>🎤</b> — say the task instead of typing. A glowing circle shows it’s listening; the words land in the box to check, then Add.
        </li>
        <li>
          <b>📷</b> — take or pick a photo; it becomes a task with the photo attached.
        </li>
        <li>
          <b>Details ▾</b> — extra boxes when you want them: <b>first tiny step</b>, <b>why it matters</b>, <b>what I need ready</b>, <b>energy</b>, <b>how long it takes</b>, a <b>heads-up</b> before it, a <b>reward</b>, a <b>tick list</b> and notes. <b>✨ Break it down</b> fills the tick list with small steps for you.
        </li>
      </ul>
      <p>A task with no date goes to the <b>Inbox</b> (in Plan) until you give it one.</p>

      <H id="shortcuts">Typing shortcuts</H>
      <p>Anywhere in what you type:</p>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-fg">
            <tr className="border-b border-line">
              <th className="py-2 pr-4 font-semibold">Type</th>
              <th className="py-2 font-semibold">What it does</th>
            </tr>
          </thead>
          <tbody className="[&_td]:border-b [&_td]:border-line [&_td]:py-2 [&_td]:pr-4 [&_td]:align-top">
            {(
              [
                ["tomorrow · friday · 12/24 · next week", "due date"],
                ["3pm · at 7:30 · noon · tonight · in 20 min", "reminder at that time"],
                ["every day · weekdays · every mon,wed,fri · every month", "repeats"],
                ["#work · #personal", "which space it goes in"],
                ["!  ·  !!", "high · urgent priority"],
                ["~30m · ~2h · for 45 min", "how long it takes"],
                ["@low · @high", "energy it needs"],
                ["now!", "start the focus timer on it right away"],
                ["first: open the laptop", "the tiny first step"],
                ["why: … · need: … · reward: …", "why it matters · what to have ready · treat after"],
                ["list: milk, eggs, bread", "a tick list"],
              ] as const
            ).map(([k, v]) => (
              <tr key={k}>
                <td>
                  <code>{k}</code>
                </td>
                <td>{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        Example: <code>pay rent every month 12/1 !</code> → due Dec 1, repeats monthly, high priority. You can add your own <b>key phrases</b> in Settings — e.g. make “gym” always mean high energy, ~60 min.
      </p>

      <H id="finish">Finishing things</H>
      <p>
        <b>Done ✓</b> ticks it off (XP + a small celebration). On a task’s page, <b>How did it go?</b> gives more honest options:
      </p>
      <ul>
        <li>
          <b>Done</b> — full XP.
        </li>
        <li>
          <b>Done differently</b> — you got there another way (full XP); note what you did instead.
        </li>
        <li>
          <b>Didn’t work out</b> — a little XP for trying, plus a note. A repeating task just moves on to the next one.
        </li>
        <li>
          <b>Not doing it</b> — no longer needed / not worth it. A short reason is required, reminders stop.
        </li>
      </ul>
      <p>
        Any of them can add a <b>next step</b> (e.g. “call back friday 3pm”). Changed your mind? Open the task and tap <b>Reopen</b>.
      </p>

      <H id="focus">Focus timer</H>
      <p>
        <b>START</b> fills the screen with a timer you can watch shrink, so time feels real. It uses the task’s “takes about” time (or 25 minutes); change it with the 5 · 15 · 25 · 45 buttons. When it ends: <b>Done</b>, <b>+5 min</b>, or <b>I’m stuck</b> (helps you split the task). After you finish, pick a <b>reward</b> — the task’s own, or one from your reward menu (Settings).
      </p>

      <H id="xp">XP, levels & bosses</H>
      <ul>
        <li>Finishing tasks, habits, routines, focus sessions and the weekly review earns <b>XP</b>; XP fills your <b>level</b> bar.</li>
        <li>
          <b>🔥 Streak</b> — days in a row you did something. Miss one day in any seven and it survives (streak freeze).
        </li>
        <li>
          <b>Bosses</b> are overdue tasks. Finishing one gives <b>+25 bonus XP</b>.
        </li>
      </ul>

      <H id="plan">Plan, Quests & task pages</H>
      <ul>
        <li>
          <b>Plan</b> — every open task by date: overdue, today, the next days, later, and the <b>Inbox</b> (no date yet). Nothing hides here.
        </li>
        <li>
          <b>Quests</b> (sidebar on a computer) — bigger goals on a board (Backlog → Active → In progress → Done) with steps inside. Drag cards between columns or use the coloured status pill on each card.
        </li>
        <li>
          <b>A task’s page</b> (tap its title) — rename it (click the title), set date, reminder time, repeat, priority, space, campaign and size; fill in the Details; tick the <b>tick list</b>; add photos; and use <b>How did it go?</b>. On quests, <b>✎ Edit steps</b> lets you rename, reorder or delete steps.
        </li>
      </ul>

      <H id="spaces">Personal & Work</H>
      <p>
        The chips at the top switch what you see: <b>All</b>, <b>Personal</b> or <b>Work</b> (you can add your own spaces in Settings). Type <code>#work</code> in a task to put it there. In Settings you can let Work <b>rest outside your work hours</b>, so evenings stay calm.
      </p>

      <H id="reminders">Reminders & notifications</H>
      <ul>
        <li>
          Any task with a <b>time</b> reminds you then. Turn notifications on first: <b>Settings → Notifications</b> (do it on each phone/computer you use).
        </li>
        <li>
          Reminders <b>keep coming back</b> every few minutes until you answer with <b>Done</b>, <b>Start</b> or <b>Snooze</b> (snoozes are limited, on purpose). Change how pushy in Settings → Reminders, including <b>quiet hours</b>.
        </li>
        <li>
          <b>Heads-up</b>: a nudge before a timed task (“In 15 min: dentist — wrap up”). Default 15 min; change per task in Details.
        </li>
        <li>
          <b>🎲 Random reminders</b>: type “stretch <b>randomly 5 times over 7 days</b>” and HQ pings you at times you can’t predict (only 9 AM–9 PM), so the reminder doesn’t fade into the background. Change or stop it on the task page. Settings → Reminders → <b>Surprise nudges</b> does the same for everything: a few times a day HQ picks something open and nudges you about it.
        </li>
        <li>
          A <b>morning summary</b> arrives at 8:00.
        </li>
        <li>
          <b>Telegram</b> (optional): connect <b>your own</b> Telegram bot in Settings → Telegram (step-by-step guide there). You get a ✅ for every finished task, and a backup copy when you ignore reminders.
        </li>
      </ul>

      <H id="track">Track</H>
      <p>How you’re doing, in one tap each. Only you can see it.</p>
      <ul>
        <li>
          <b>How are you?</b> — a quick check-in: mood, energy, anxious, angry, sad, low, irritable, productive (1–5 each; skip any), plus an optional note.
        </li>
        <li>
          <b>Body & health</b> — water (goal 8 glasses), meals, pee, poop, snacks, caffeine, meds, sleep… Tap <b>+1</b> (or ✓ for meds); <b>↶ undo</b> fixes a mis-tap.
        </li>
        <li>
          <b>Reminders</b> — tap ⏰ on a card: every few hours between set times (water), or at set times (meds — can keep reminding until you log it). They stop once you hit the day’s goal.
        </li>
        <li>
          <b>Choose trackers</b> turns presets on/off; <b>＋ Your own</b> makes any counter (a 1–5 rating, +1, an amount with a unit, or yes/no). Mark one <b>🔒 private</b> and it stays folded away and never shows in the Feed, widgets or notification text.
        </li>
        <li>Each card shows a two-week chart.</li>
      </ul>

      <H id="routines">Routines</H>
      <p>
        Lists you repeat — <b>Morning</b>, <b>Leaving the house</b>, <b>Before bed</b>, <b>Shutdown</b> (edit them or make your own). Tick through; they start fresh every day. Finishing one gives +5 XP.
      </p>

      <H id="clipboard">Clipboard</H>
      <p>
        Move text between your phone and computer: paste it on one, copy it on the other (it updates by itself). Pin things you need often. On a computer, the <b>🪟 Mini window</b> (bottom of the sidebar) is a small always-on-top card with your Now task, quick add and the latest clip.
      </p>

      <H id="feed">Feed & weekly review</H>
      <ul>
        <li>
          <b>Feed</b> — everything you finished and every reminder or nudge the app sent you, newest first. Filter by Done, Reminders, Telegram.
        </li>
        <li>
          <b>Weekly review</b> (Sundays, ~10 min, +30 XP) — look back at the week, reschedule or drop what slipped, and star up to 3 <b>focus tasks</b> for next week (they jump up the Now queue).
        </li>
      </ul>

      <H id="phone">On your phone</H>
      {apk ? (
        <>
          <p>
            <b>Android app</b> — Settings → Android app → download link (sign in on the phone first), then open the file and allow installing. It adds what a website can’t:
          </p>
          <ul>
            <li>
              <b>Full-screen alarms</b> over the lock screen for reminders.
            </li>
            <li>
              <b>Widgets</b>: Now + START, Today list (with Personal/Work tabs), a quick-add bar, Clipboard and Feed. Add them from Settings → Android app.
            </li>
            <li>
              <b>Focus lock</b> — blocks the apps you choose (YouTube, games…) while a focus timer runs. Optional <b>lockdown</b> locks everything except Phone, Messages and your safe list, with a red <b>EMERGENCY</b> button that unlocks instantly. Your phone’s own emergency call / SOS always work.
            </li>
          </ul>
        </>
      ) : (
        <p>
          The website works great on phones. To make it feel like an app: open it in Chrome → ⋮ → <b>Add to Home screen</b> (iPhone: Share → Add to Home Screen). An Android app for this server is coming.
        </p>
      )}

      <H id="account">Settings, account & privacy</H>
      <ul>
        <li>
          <b>Settings → Account</b>: your name, change password, <b>download all your data</b>, and <b>Signed in on</b> — every phone and computer using your account, with when it was last active. Rename one (“Work laptop”) or <b>Sign out</b> a lost phone from anywhere; <b>Sign out everywhere else</b> does all of them at once.
        </li>
        <li>Settings also has: home screen style, spaces, work hours, notifications, reminders, key phrases, reward menu, streak freeze, Telegram, Android app.</li>
        <li>
          <b>Privacy</b>: your tasks are yours — other people here can’t see them. Details on the{" "}
          <Link href="/privacy" className="text-accent underline">
            privacy page
          </Link>
          .
        </li>
      </ul>

      <H id="trouble">Something’s not working</H>
      <ul>
        <li>
          <b>No reminders?</b> Settings → Notifications → <i>Turn on notifications</i> (on that device), then <i>Send test notification</i>. On Android, also allow notifications for Chrome / the app, and turn off battery saving for it.
        </li>
        <li>
          <b>Forgot your password?</b> Ask the person who invited you for a <b>reset link</b>.
        </li>
        <li>
          <b>Closed something by mistake?</b> Open the task → <b>Reopen</b>. In Track, use <b>↶ undo</b>.
        </li>
        <li>
          <b>The app understood the date wrong?</b> Open the task and fix the date/time there — or retype with clearer words (<code>12/24 3pm</code>).
        </li>
        <li>
          <b>Too many reminders?</b> Settings → Reminders: repeat less often, fewer snoozes needed, quiet hours.
        </li>
      </ul>
      <p className="mt-12 text-xs text-fg-faint">Manual for the current version · {app}</p>
    </main>
  );
}

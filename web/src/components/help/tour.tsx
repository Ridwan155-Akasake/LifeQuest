"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from "react";

import { setTourDoneAction } from "@/lib/actions";

/**
 * First-run guided tour. Starts by itself the first time someone opens the home screen (per
 * account), or from Settings → Help (/?tour=1). Each step dims the page except one thing
 * (found by its data-tour="…" attribute) and explains it. Steps whose target isn't on screen
 * (phone vs computer layout, a different home view) are skipped.
 */

type Step = { target?: string; title: string; body: (app: string) => React.ReactNode };

const STEPS: Step[] = [
  {
    title: "Welcome 👋",
    body: (app) => (
      <>
        {app} is a to-do app for brains that wander. It shows you <b>one thing at a time</b>, keeps reminding you until you answer, and rewards finishing. This 1-minute tour shows what’s where. You can redo it anytime from <b>Settings → Help</b>.
      </>
    ),
  },
  {
    target: "capture",
    title: "Add anything here",
    body: () => (
      <>
        Type a task the way you’d say it and press <b>Enter</b>. Dates and times are understood: <code>call mom tomorrow 6pm</code> sets the day <i>and</i> a reminder; <code>gym every mon,wed</code> repeats. On a computer, press <b>/</b> to jump here.
      </>
    ),
  },
  {
    target: "capture-details",
    title: "Details — when you want more",
    body: () => (
      <>
        Opens extra boxes: the <b>first tiny step</b>, why it matters, what you need ready, how much energy it takes, a reward, and a tick list. <b>✨ Break it down</b> splits a big task into small steps for you.
      </>
    ),
  },
  {
    target: "capture-mic",
    title: "Talk instead of typing",
    body: () => <>Tap 🎤 and say the task — the words appear in the box so you can check them, then Add. 📷 next to it makes a task from a photo.</>,
  },
  {
    target: "spaces",
    title: "Personal · Work",
    body: () => (
      <>
        Choose what you see: everything, or one area of life. Tag a task with <code>#work</code> while typing to file it there. Work can rest outside your work hours (Settings).
      </>
    ),
  },
  {
    target: "player",
    title: "Level, XP and streak",
    body: () => <>Finishing things earns XP and levels you up. The 🔥 is your streak of active days — miss one day in seven and it survives.</>,
  },
  {
    target: "energy",
    title: "How’s your energy?",
    body: () => (
      <>
        Tap how you feel: <b>Low</b> puts easy things first, <b>High</b> puts hard things first. “How are you?” opens a quick mood check-in on the Track page.
      </>
    ),
  },
  {
    target: "now",
    title: "Your one thing, right now",
    body: () => <>The app picks what matters most — overdue, due soon, or this week’s focus — so you don’t have to decide. Don’t scroll a list: just start this.</>,
  },
  {
    target: "start",
    title: "START = focus timer",
    body: () => <>A full-screen timer you can watch shrink. Tap <b>Done</b> when finished for XP and a small reward. Stuck? It helps you split the task into smaller steps.</>,
  },
  {
    target: "now-actions",
    title: "Not now · Not doing it · Too big?",
    body: () => (
      <>
        <b>Not now</b> moves it to the back of the line. <b>Not doing it</b> lets go of it for good (add a short reason — no guilt). <b>Too big?</b> adds small steps. <b>Already done</b> ticks it off.
      </>
    ),
  },
  { target: "nav-plan", title: "Plan — everything", body: () => <>All your tasks by date: overdue, today, the next days, and the Inbox for things without a date. Nothing hides here.</> },
  { target: "nav-feed", title: "Feed — what happened", body: () => <>Everything you finished, and every reminder or nudge the app sent you, newest first.</> },
  { target: "nav-track", title: "Track — how you’re doing", body: () => <>Mood check-ins, water, meals, meds and your own counters. One tap to log, with reminders and two-week charts.</> },
  { target: "nav-routines", title: "Routines", body: () => <>Lists you repeat — morning, leaving the house, before bed. Tick through them; they start fresh every day.</> },
  { target: "nav-clipboard", title: "Clipboard — phone ⇄ computer", body: () => <>Paste text on one device, copy it on the other. Handy for links, addresses and codes.</> },
  {
    target: "nav-me",
    title: "Me — everything else",
    body: () => <>Your level and stats, plus Track, Routines, Clipboard, Settings and Help live here on the phone.</>,
  },
  {
    target: "nav-settings",
    title: "Settings",
    body: () => <>Turn on <b>notifications</b> so reminders reach you, set your work hours, connect your own Telegram bot, change your password, and find <b>Help</b> (the manual + this tour).</>,
  },
  {
    title: "You’re set 🎉",
    body: () => (
      <>
        Three good first steps:
        <ol className="mt-2 list-decimal space-y-1 pl-5">
          <li>Add one task in the box at the top.</li>
          <li>
            Turn on notifications: <b>Settings → Notifications</b>.
          </li>
          <li>Tap START and finish one small thing.</li>
        </ol>
        <span className="mt-2 block">
          The full manual is in{" "}
          <Link href="/help" className="text-accent underline">
            Help
          </Link>
          .
        </span>
      </>
    ),
  },
];

const PAD = 8;

function findTarget(name?: string): HTMLElement | null {
  if (!name) return null;
  const els = Array.from(document.querySelectorAll<HTMLElement>(`[data-tour="${name}"]`));
  return els.find((el) => {
    const r = el.getBoundingClientRect();
    const st = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && st.visibility !== "hidden" && st.display !== "none";
  }) ?? null;
}

export function Tour({ appName, done }: { appName: string; done: boolean }) {
  const path = usePathname();
  const [active, setActive] = useState(false);
  const [steps, setSteps] = useState<Step[]>([]);
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [vw, setVw] = useState(0);

  // Start: first visit to the home screen (per account), or /?tour=1 (Settings → Help).
  useEffect(() => {
    if (path !== "/") return;
    const q = new URLSearchParams(window.location.search);
    const asked = q.get("tour") === "1";
    if (!asked && done) return;
    if (asked) window.history.replaceState(null, "", "/");
    const t = setTimeout(() => {
      setSteps(STEPS.filter((s) => !s.target || findTarget(s.target)));
      setI(0);
      setActive(true);
    }, 700);
    return () => clearTimeout(t);
  }, [path, done]);

  const step = steps[i];

  const measure = useCallback(() => {
    setVw(window.innerWidth);
    const el = findTarget(step?.target);
    setRect(el ? el.getBoundingClientRect() : null);
  }, [step]);

  useLayoutEffect(() => {
    if (!active || !step) return;
    const el = findTarget(step.target);
    if (el) el.scrollIntoView({ block: "center", behavior: "smooth" });
    measure();
    const t = setTimeout(measure, 400);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      clearTimeout(t);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [active, step, measure]);

  const finish = useCallback(() => {
    setActive(false);
    void setTourDoneAction(true);
  }, []);
  const next = useCallback(() => (i + 1 < steps.length ? setI(i + 1) : finish()), [i, steps.length, finish]);
  const back = useCallback(() => setI((x) => Math.max(0, x - 1)), []);

  useEffect(() => {
    if (!active) return;
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish();
      else if (e.key === "ArrowRight" || e.key === "Enter") {
        e.preventDefault();
        next();
      } else if (e.key === "ArrowLeft") back();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [active, next, back, finish]);

  // Card position: under the highlight if there's room, else above; centered when no target.
  const card = useMemo(() => {
    const w = Math.min(380, (vw || 400) - 32);
    if (!rect) return { style: { left: "50%", top: "50%", transform: "translate(-50%, -50%)", width: w } as React.CSSProperties };
    const vh = typeof window === "undefined" ? 800 : window.innerHeight;
    const left = Math.min(Math.max(16, rect.left + rect.width / 2 - w / 2), (vw || 400) - w - 16);
    const below = rect.bottom + PAD + 12;
    const roomBelow = vh - below;
    const roomAbove = rect.top - PAD - 12;
    if (roomBelow > 220) return { style: { left, top: below, width: w } as React.CSSProperties };
    if (roomAbove > 240) return { style: { left, bottom: vh - rect.top + PAD + 12, width: w } as React.CSSProperties };
    // Tall target (fills the screen): pin the card to the bottom edge, over the highlight.
    return { style: { left, bottom: 16, width: w } as React.CSSProperties };
  }, [rect, vw]);

  if (!active || !step) return null;
  return (
    <div className="fixed inset-0 z-[80]" role="dialog" aria-modal="true" aria-label={`Guided tour, step ${i + 1} of ${steps.length}`}>
      {/* Dim everything except the highlighted thing. Clicks on the page are blocked during the tour. */}
      {rect ? (
        <div
          aria-hidden
          className="pointer-events-none fixed rounded-[14px] border-2 border-accent transition-all duration-300"
          style={{ left: rect.left - PAD, top: rect.top - PAD, width: rect.width + PAD * 2, height: rect.height + PAD * 2, boxShadow: "0 0 0 9999px rgba(5,7,13,0.74)" }}
        />
      ) : (
        <div aria-hidden className="fixed inset-0 bg-[rgba(5,7,13,0.78)]" />
      )}
      <div className="fixed inset-0" onClick={(e) => e.stopPropagation()} />
      <div className="fixed rounded-card border border-accent/50 bg-surface p-4 shadow-2xl transition-all duration-300" style={card.style}>
        <p className="font-mono text-[10px] tracking-widest text-accent">
          TOUR · {i + 1} / {steps.length}
        </p>
        <h2 className="mt-1 font-display text-xl font-extrabold">{step.title}</h2>
        <div className="mt-1.5 text-sm leading-relaxed text-fg-muted [&_b]:text-fg [&_code]:rounded [&_code]:bg-base [&_code]:px-1 [&_code]:text-[12px] [&_code]:text-accent">{step.body(appName)}</div>
        <div className="mt-4 flex items-center gap-2">
          <button type="button" onClick={finish} className="text-xs text-fg-faint hover:text-fg">
            Skip tour
          </button>
          <span className="flex-1" />
          {i > 0 && (
            <button type="button" onClick={back} className="rounded-btn px-3 py-1.5 text-sm text-fg-muted hover:text-fg">
              Back
            </button>
          )}
          <button type="button" autoFocus onClick={next} className="rounded-btn bg-accent px-4 py-1.5 text-sm font-semibold text-ink">
            {i + 1 < steps.length ? "Next →" : "Let’s go"}
          </button>
        </div>
        <div className="mt-3 flex justify-center gap-1" aria-hidden>
          {steps.map((_, n) => (
            <span key={n} className={n === i ? "h-1.5 w-4 rounded-full bg-accent" : "h-1.5 w-1.5 rounded-full bg-line-strong"} />
          ))}
        </div>
      </div>
    </div>
  );
}

/** Settings → Help / Me: take the tour again. */
export function RestartTour({ className }: { className?: string }) {
  return (
    <button
      type="button"
      onClick={async () => {
        await setTourDoneAction(false);
        window.location.href = "/?tour=1";
      }}
      className={className}
    >
      ▶ Take the guided tour again
    </button>
  );
}

/**
 * Domain vocabulary — the string unions the schema stores as plain String columns.
 * Validated here (Zod) at every write boundary, so adding a value never needs a migration.
 */
import { DEFAULT_TABS, MAX_TABS, TAB_KEYS } from "./tabs";
import { z } from "zod";

import { RECURRENCE_RE } from "./dates";

/** What a column MEANS (ARCNIR WorkflowNode.category). Sets the status of tasks inside it. */
export const CATEGORIES = ["backlog", "todo", "in-progress", "review", "done", "canceled"] as const;
export type Category = (typeof CATEGORIES)[number];
export const CATEGORY_LABEL: Record<Category, string> = {
  backlog: "Backlog",
  todo: "To do",
  "in-progress": "In progress",
  review: "Review",
  done: "Done",
  canceled: "Canceled",
};
export const CLOSED: readonly string[] = ["done", "canceled"];
export const isClosed = (status: string) => CLOSED.includes(status);

export const PRIORITIES = ["low", "medium", "high", "urgent"] as const;
export type Priority = (typeof PRIORITIES)[number];

export const TASK_KINDS = ["quest", "step", "task", "habit", "job"] as const;
export type TaskKind = (typeof TASK_KINDS)[number];

/** Default XP per kind — overridable per task. */
export const DEFAULT_XP: Record<TaskKind, number> = { quest: 50, step: 10, task: 10, habit: 5, job: 20 };

/** Theme token keys — never literal colours (ARCNIR rule). */
export const TONES = ["accent", "live", "warn", "stop", "info"] as const;
export type Tone = (typeof TONES)[number];

export const id = z.string().min(1).max(64);
export const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
export const recurrence = z.string().regex(RECURRENCE_RE, "Unknown repeat rule");
export const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM (24h)");

/** How much brain a task takes; the Now screen matches it to how you feel. */
export const ENERGIES = ["low", "medium", "high"] as const;
export type Energy = (typeof ENERGIES)[number];
export const ENERGY_LABEL: Record<Energy, string> = { low: "Low energy", medium: "Some energy", high: "High energy" };

const shortText = (max: number) => z.string().trim().max(max).nullable().optional().transform((v) => (v === "" ? null : v));

/** The details panel (capture ⌄ / task page): ADHD helpers on top of the basics. */
export const detailsInput = z.object({
  description: shortText(20_000),
  firstStep: shortText(300),
  why: shortText(1000),
  needs: shortText(1000),
  reward: shortText(300),
  energy: z.enum(ENERGIES).nullable().optional(),
  estimateMin: z.number().int().min(1).max(600).nullable().optional(),
  headsUpMin: z.number().int().min(0).max(240).nullable().optional(),
});
export type DetailsInput = z.input<typeof detailsInput>;

export const createTaskInput = z.object({
  title: z.string().trim().min(1, "Give it a title").max(200),
  kind: z.enum(TASK_KINDS).default("task"),
  boardId: id.optional(),
  columnId: id.optional(),
  parentId: id.optional(),
  areaId: id.optional(),
  priority: z.enum(PRIORITIES).default("medium"),
  dueOn: day.optional(),
  dueTime: clock.optional(),
  recurrence: recurrence.optional(),
  spaceId: id.optional(),
  estimateMin: z.number().int().min(1).max(600).optional(),
});
export type CreateTaskInput = z.input<typeof createTaskInput>;

export const updateTaskInput = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().max(20_000).nullable().optional(),
  priority: z.enum(PRIORITIES).optional(),
  areaId: id.nullable().optional(),
  dueOn: day.nullable().optional(),
  dueTime: clock.nullable().optional(),
  recurrence: recurrence.nullable().optional(),
  weeklyFocus: z.boolean().optional(),
  claudePrompt: z.string().max(4000).nullable().optional(),
  xp: z.number().int().min(0).max(1000).optional(),
  spaceId: id.nullable().optional(),
  estimateMin: z.number().int().min(1).max(600).nullable().optional(),
  firstStep: shortText(300),
  why: shortText(1000),
  needs: shortText(1000),
  reward: shortText(300),
  energy: z.enum(ENERGIES).nullable().optional(),
  headsUpMin: z.number().int().min(0).max(240).nullable().optional(),
});
export type UpdateTaskInput = z.input<typeof updateTaskInput>;

export const columnInput = z.object({
  title: z.string().trim().min(1, "Name the column").max(120),
  category: z.enum(CATEGORIES),
});

// ── Spaces, views, settings (redesign R1) ───────────────────────────────────

/** Space colours are palette keys mapped to CSS tokens (--color-sp-<key>). */
export const SPACE_COLORS = ["mint", "sky", "amber", "rose", "violet", "lime"] as const;
export type SpaceColor = (typeof SPACE_COLORS)[number];

/** Home screen styles, switchable in Settings → View. */
export const VIEWS = ["hybrid", "quest", "cockpit"] as const;
export type View = (typeof VIEWS)[number];
export const VIEW_LABEL: Record<View, { name: string; blurb: string }> = {
  hybrid: { name: "Hybrid", blurb: "One thing now, a big Start button, and overdue tasks as bosses." },
  quest: { name: "Quest", blurb: "The full game: quest cards, XP, levels, badges and bosses." },
  cockpit: { name: "Cockpit", blurb: "Your day as a timeline with a live feed. Calm and informative." },
};

/** One custom key phrase: when `phrase` appears in a capture, apply `set`. */
export const phraseInput = z.object({
  phrase: z.string().trim().toLowerCase().min(2).max(40),
  /** Take the phrase out of the title (e.g. "focus now"), or leave it (e.g. "gym"). */
  remove: z.boolean().default(false),
  set: z.object({
    space: z.string().regex(/^[a-z0-9-]{1,40}$/).optional(),
    priority: z.enum(["high", "urgent"]).optional(),
    energy: z.enum(ENERGIES).optional(),
    estimateMin: z.number().int().min(1).max(600).optional(),
    /** Start the focus timer on it right away. */
    startNow: z.boolean().optional(),
    /** Add these steps (a checklist template). */
    steps: z.array(z.string().trim().min(1).max(200)).max(30).optional(),
  }),
});
export type Phrase = z.infer<typeof phraseInput>;

export const settingsInput = z.object({
  view: z.enum(VIEWS),
  sound: z.boolean(),
  workHours: z.object({
    start: clock,
    end: clock,
    /** 0 = Sunday … 6 = Saturday */
    days: z.array(z.number().int().min(0).max(6)).max(7),
  }),
  /** R4: how hard reminders push. */
  reminders: z.object({
    /** Repeat a reminder until Done / Snooze / Start. */
    nag: z.boolean(),
    everyMin: z.number().int().min(2).max(60),
    /** After this many unanswered pings, Telegram gets a copy too. */
    telegramAfter: z.number().int().min(1).max(20),
    maxSnoozes: z.number().int().min(0).max(10),
    /** No nagging in this window (reminders still arrive once). */
    quietStart: clock,
    quietEnd: clock,
    /** Send a ✅ to Telegram every time something is finished. */
    receipts: z.boolean(),
    /** Transition warning before a timed task ("leave in 15 min"). 0 = off. Per task overrides. */
    headsUpMin: z.number().int().min(0).max(240).default(15),
    /** Surprise nudges: this many a day at random moments, about something open. 0 = off. */
    surprisePerDay: z.number().int().min(0).max(8).default(0),
    surpriseFrom: clock.default("10:00"),
    surpriseTo: clock.default("20:00"),
  }),
  /** Your own key phrases for capture: a word in the text sets these (see lib/capture.ts). */
  phrases: z.array(phraseInput).max(50).default([]),
  /** Reward menu: picked from after a focus session or a finished task. */
  rewards: z.array(z.string().trim().min(1).max(80)).max(30).default([]),
  /** Miss one day in any 7 without losing the streak. */
  streakFreeze: z.boolean().default(true),
  /** Android app: block every app except an allow list during focus (experimental). */
  lockdown: z.boolean().default(false),
  /** Phone bottom bar, in order (Me is always added last). */
  tabs: z.array(z.enum(TAB_KEYS)).min(1).max(MAX_TABS).default(DEFAULT_TABS),
});
export type Settings = z.infer<typeof settingsInput>;
export const DEFAULT_SETTINGS: Settings = {
  view: "hybrid",
  sound: true,
  workHours: { start: "09:00", end: "18:00", days: [1, 2, 3, 4, 5] },
  reminders: { nag: true, everyMin: 5, telegramAfter: 3, maxSnoozes: 3, quietStart: "22:00", quietEnd: "07:00", receipts: true, headsUpMin: 15, surprisePerDay: 0, surpriseFrom: "10:00", surpriseTo: "20:00" },
  phrases: [
    { phrase: "call", remove: false, set: { energy: "low", estimateMin: 10 } },
    { phrase: "email", remove: false, set: { energy: "low", estimateMin: 15 } },
    { phrase: "gym", remove: false, set: { energy: "high", estimateMin: 60 } },
    { phrase: "focus now", remove: true, set: { startNow: true } },
  ],
  rewards: ["A snack you like", "10 min of a game", "A short walk outside", "One YouTube video", "Coffee or tea break", "Text a friend"],
  streakFreeze: true,
  lockdown: false,
  tabs: DEFAULT_TABS,
};

/** A reminder stops nagging after this many pings even if never answered (≈2h at 5 min). */
export const MAX_NAGS = 24;
/** Focus check-ins after the timer runs out: how many, and how far apart (minutes). */
export const FOCUS_CHECKINS = 3;
export const FOCUS_CHECKIN_EVERY = 10;

export const telegramInput = z.object({
  token: z.string().trim().regex(/^\d{5,15}:[A-Za-z0-9_-]{30,60}$/, "That doesn't look like a bot token (it looks like 123456789:AA…)."),
  chatId: z.string().trim().regex(/^-?\d{3,20}$/, "Chat id is a number, like 123456789."),
});

export const spaceInput = z.object({
  name: z.string().trim().min(1, "Name the space").max(40),
  color: z.enum(SPACE_COLORS),
  workHoursOnly: z.boolean().default(false),
});

/** Focus timer lengths offered on the Start screen (minutes). */
export const FOCUS_LENGTHS = [5, 15, 25, 45] as const;
export const FOCUS_OUTCOMES = ["done", "stopped", "stuck"] as const;

/** Bonus for finishing a task after its due date passed (a "boss"). */
export const BOSS_BONUS_XP = 25;

export type Result<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };

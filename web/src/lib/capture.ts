/**
 * Quick-capture parser: one line of text → a task. Pure function, shared by the capture
 * box's live preview (client) and the server action, so what you see is what gets saved.
 *
 *   "call mom tomorrow"              → due tomorrow
 *   "pay rent every month 12/1 !"    → due Dec 1, repeats monthly, high priority
 *   "take meds daily at 8am"         → repeats daily, reminder at 8:00
 *   "check oven in 20 min"           → reminder 20 minutes from now
 *   "call dentist at 3pm"            → today 15:00 (tomorrow if 3pm already passed)
 *   "gym every mon,wed,fri"          → repeats Mon/Wed/Fri, due on the next one
 *   "buy milk"                       → no date → lands in the Inbox
 *
 * Details (ADHD helpers), anywhere in the line:
 *   "~30m" / "for 2 hours"           → takes about 30 min / 120 min
 *   "@low" "@high" / "low energy"    → energy it needs
 *   "now!"                           → start the focus timer on it right away
 *   "randomly 5 times over 7 days"   → random reminder pings spread over that window
 *   "first: open the laptop"         → the tiny first step
 *   "why: …"  "need: …"  "reward: …" → why it matters, what to have ready, the treat after
 *   "list: milk, eggs, bread"        → a tick list (steps)
 * Plus your own key phrases (Settings → Key phrases): "gym" → high energy, ~60 min, etc.
 *
 * Only whole words are matched. Date words are consumed wherever they appear, so
 * "Monday standup notes" becomes "standup notes" due Monday — the preview shows this
 * before saving. A bare hour without am/pm ("at 7") means 7:00–11:00 as written and
 * 1–6 as pm, because nobody sets a 3am reminder by accident.
 */
import { addDays, habitDueOn, weekdayOf } from "./dates";
import { RANDOM_RE, parseRandom, type RandomPlan } from "./random";

export type Captured = {
  title: string;
  dueOn?: string;
  /** "HH:MM" local time — present means "remind me at this time". */
  dueTime?: string;
  recurrence?: string;
  priority: "medium" | "high" | "urgent";
  /** Space slug from a "#work" style tag (checked against real spaces on save). */
  space?: string;
  estimateMin?: number;
  energy?: "low" | "medium" | "high";
  firstStep?: string;
  why?: string;
  needs?: string;
  reward?: string;
  /** Tick list items. */
  steps?: string[];
  /** Start the focus timer on it as soon as it's saved. */
  startNow?: boolean;
  /** "randomly 5 times over 7 days" → pings at random moments in that window. */
  random?: RandomPlan;
  /** Your key phrases that matched (for the preview). */
  phrases?: string[];
};

/** A custom key phrase (Settings → Key phrases). Same shape as domain.phraseInput. */
export type CapturePhrase = {
  phrase: string;
  remove?: boolean;
  set: { space?: string; priority?: "high" | "urgent"; energy?: "low" | "medium" | "high"; estimateMin?: number; startNow?: boolean; steps?: string[] };
};

const FIELDS: Record<string, "firstStep" | "why" | "needs" | "reward" | "steps"> = {
  first: "firstStep",
  why: "why",
  need: "needs",
  needs: "needs",
  bring: "needs",
  reward: "reward",
  list: "steps",
  steps: "steps",
  checklist: "steps",
};
const escapeRe = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
const DAY_RE = "(sun|mon|tue|wed|thu|fri|sat)(?:day|sday|nesday|urday|rsday)?";

function nextWeekday(day: string, todayIso: string): string {
  let d = todayIso;
  for (let i = 0; i < 7 && weekdayOf(d) !== day; i++) d = addDays(d, 1);
  return d;
}

const hhmm = (mins: number) => `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
const minutesOf = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

function toMinutes(h: number, m: number, ampm: string | undefined): number | null {
  if (m > 59) return null;
  const ap = ampm?.toLowerCase().replace(/\./g, "");
  if (ap) {
    if (h < 1 || h > 12) return null;
    if (ap.startsWith("p") && h !== 12) h += 12;
    if (ap.startsWith("a") && h === 12) h = 0;
  } else {
    if (h > 23) return null;
    if (h >= 1 && h <= 6) h += 12; // "at 5" → 5pm
  }
  return h * 60 + m;
}

/**
 * @param nowMinutes minutes since local midnight. Needed for "in 30 min" and for moving a
 *   time that has already passed today to tomorrow. Omit it and those rules are skipped.
 */
export function parseCapture(input: string, todayIso: string, nowMinutes?: number, phrases: CapturePhrase[] = []): Captured {
  const extra: Omit<Captured, "title" | "priority" | "dueOn" | "dueTime" | "recurrence" | "space"> = {};

  // Short tokens count wherever they are, even after "list:" ("groceries list: milk, eggs now!").
  let whole = ` ${input.trim()} `;
  const pre = (re: RegExp, fn: (m: RegExpMatchArray) => void) => {
    const m = whole.match(re);
    if (m) {
      fn(m);
      whole = whole.replace(re, " ");
    }
  };
  pre(/\snow!(?=[\s,;]|$)/i, () => (extra.startNow = true));
  pre(RANDOM_RE, (m) => (extra.random = parseRandom(m)));
  pre(/\s@(low|med|medium|high)(?=[\s,;]|$)/i, (m) => (extra.energy = m[1]!.toLowerCase().startsWith("med") ? "medium" : (m[1]!.toLowerCase() as "low" | "high")));
  let preSpace: string | undefined;
  let prePriority: Captured["priority"] | undefined;
  pre(/\s#([a-z][a-z0-9-]{0,39})(?=[\s,;]|$)/i, (m) => (preSpace = m[1]!.toLowerCase()));
  pre(/\s!!(?=[\s,;]|$)/, () => (prePriority = "urgent"));
  pre(/\s!(?=[\s,;]|$)/, () => (prePriority ??= "high"));

  // "first: …", "why: …", "list: a, b, c" — each runs to the next such marker or the end.
  let head = whole.trim();
  const marker = /(?:^|\s)(first|why|needs?|bring|reward|list|steps|checklist)\s*:\s*/gi;
  const marks = [...head.matchAll(marker)];
  if (marks.length) {
    for (let i = 0; i < marks.length; i++) {
      const m = marks[i]!;
      const from = m.index! + m[0].length;
      const to = i + 1 < marks.length ? marks[i + 1]!.index! : head.length;
      const value = head.slice(from, to).trim().replace(/[;,]$/, "");
      const field = FIELDS[m[1]!.toLowerCase()]!;
      if (!value) continue;
      if (field === "steps") extra.steps = [...(extra.steps ?? []), ...value.split(/\s*[,;]\s*/).map((x) => x.trim()).filter(Boolean)].slice(0, 30);
      else extra[field] = value.slice(0, field === "firstStep" || field === "reward" ? 300 : 1000);
    }
    head = head.slice(0, marks[0]!.index!);
  }

  let text = ` ${head} `;
  let dueOn: string | undefined;
  let dueTime: string | undefined;
  let recurrence: string | undefined;
  const take = (re: RegExp, fn: (m: RegExpMatchArray) => void) => {
    const m = text.match(re);
    if (m) {
      fn(m);
      text = text.replace(re, " ");
    }
  };

  // Your key phrases first; anything typed explicitly wins over them.
  let space: string | undefined;
  let priority: Captured["priority"] = "medium";
  const typedEnergy = extra.energy;
  const matched: string[] = [];
  for (const p of phrases) {
    const re = new RegExp(String.raw`(^|\s)${escapeRe(p.phrase.trim())}(?=\s)`, "i");
    if (!p.phrase.trim() || !re.test(text)) continue;
    matched.push(p.phrase);
    if (p.remove) text = text.replace(re, " ");
    const v = p.set;
    if (v.space) space = v.space;
    if (v.priority && (priority === "medium" || v.priority === "urgent")) priority = v.priority;
    if (v.energy && !typedEnergy) extra.energy = v.energy;
    if (v.estimateMin) extra.estimateMin = v.estimateMin;
    if (v.startNow) extra.startNow = true;
    if (v.steps?.length) extra.steps = [...(extra.steps ?? []), ...v.steps].slice(0, 30);
  }
  if (matched.length) extra.phrases = matched;
  if (preSpace) space = preSpace;
  if (prePriority) priority = prePriority;

  // Takes about: "~30m", "~1.5h", "for 30 min", "for an hour".
  take(/\s~\s?(\d{1,3}(?:\.\d)?)\s*(m|mins?|minutes?|h|hrs?|hours?)?(?=\s)/i, (m) => {
    const n = Number(m[1]);
    extra.estimateMin = Math.round(m[2]?.toLowerCase().startsWith("h") ? n * 60 : n);
  });
  take(/\sfor\s+(an?|\d{1,3}(?:\.\d)?)\s*(m|mins?|minutes?|h|hrs?|hours?)(?=\s)/i, (m) => {
    const n = /^an?$/i.test(m[1]!) ? 1 : Number(m[1]);
    extra.estimateMin = Math.round(m[2]!.toLowerCase().startsWith("h") ? n * 60 : n);
  });

  // Energy: "@low", "@high", "low energy".
  take(/\s@(low|med|medium|high)(?=\s)/i, (m) => (extra.energy = m[1]!.toLowerCase().startsWith("med") ? "medium" : (m[1]!.toLowerCase() as "low" | "high")));
  take(/\s(low|high)\s+energy(?=\s)/i, (m) => (extra.energy = m[1]!.toLowerCase() as "low" | "high"));

  // Start right away: "now!".
  take(/\snow!(?=\s)/i, () => (extra.startNow = true));

  // Space: "#work", "#personal" (any space slug; unknown tags just stay in the title).
  take(/\s#([a-z][a-z0-9-]{0,39})(?=\s)/i, (m) => (space = m[1]!.toLowerCase()));

  // Priority: "!!" urgent, "!" high (as their own word).
  take(/\s!!(?=\s)/, () => (priority = "urgent"));
  take(/\s!(?=\s)/, () => (priority = "high"));

  // Repeats.
  take(new RegExp(String.raw`\s(?:every|each)\s+(${DAY_RE}(?:\s*,\s*${DAY_RE})*)(?=\s)`, "i"), (m) => {
    const days = m[1]!.toLowerCase().split(",").map((s) => s.trim().slice(0, 3));
    recurrence = `weekly:${DAYS.filter((d) => days.includes(d)).join(",")}`;
  });
  take(/\s(?:every\s*day|daily)(?=\s)/i, () => (recurrence = "daily"));
  take(/\s(?:every\s*weekday|weekdays)(?=\s)/i, () => (recurrence = "weekdays"));
  take(/\s(?:every\s*week|weekly)(?=\s)/i, () => (recurrence = "weekly"));
  take(/\s(?:every\s*month|monthly)(?=\s)/i, () => (recurrence = "monthly"));

  // Relative time: "in 20 min", "in 2 hours".
  if (nowMinutes !== undefined) {
    take(/\sin\s+(\d{1,3})\s*(m|mins?|minutes?|h|hrs?|hours?)(?=\s)/i, (m) => {
      const n = Number(m[1]);
      const total = nowMinutes + (m[2]!.toLowerCase().startsWith("h") ? n * 60 : n);
      dueOn = addDays(todayIso, Math.floor(total / 1440));
      dueTime = hhmm(total % 1440);
    });
  }

  // Clock time: "at 7pm", "at 7:30 am", "at 19:00", "7pm", "noon".
  take(/\s(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)(?=\s)/i, (m) => {
    const t = toMinutes(Number(m[1]), Number(m[2] ?? 0), m[3]);
    if (t !== null) dueTime = hhmm(t);
  });
  take(/\sat\s+(\d{1,2})(?::(\d{2}))?(?=\s)/i, (m) => {
    const t = toMinutes(Number(m[1]), Number(m[2] ?? 0), undefined);
    if (t !== null) dueTime = hhmm(t);
  });
  take(/\s(\d{1,2}):(\d{2})(?=\s)/, (m) => {
    const t = toMinutes(Number(m[1]), Number(m[2]), undefined);
    if (t !== null) dueTime = hhmm(t);
  });
  take(/\s(?:at\s+)?noon(?=\s)/i, () => (dueTime = "12:00"));

  // Dates.
  take(/\s(\d{4}-\d{2}-\d{2})(?=\s)/, (m) => (dueOn = m[1]));
  take(/\s(\d{1,2})\/(\d{1,2})(?=\s)/, (m) => {
    const [y] = todayIso.split("-");
    const iso = `${y}-${m[1]!.padStart(2, "0")}-${m[2]!.padStart(2, "0")}`;
    dueOn = iso < todayIso ? `${Number(y) + 1}${iso.slice(4)}` : iso; // "1/5" in December means next year
  });
  take(/\s(?:today|tod)(?=\s)/i, () => (dueOn = todayIso));
  take(/\stonight(?=\s)/i, () => {
    dueOn = todayIso;
    dueTime ??= "20:00";
  });
  take(/\s(?:tomorrow|tmr|tmrw)(?=\s)/i, () => (dueOn = addDays(todayIso, 1)));
  take(/\snext\s+week(?=\s)/i, () => (dueOn = addDays(todayIso, 7)));
  take(new RegExp(String.raw`\s(?:on\s+)?${DAY_RE}(?=\s)`, "i"), (m) => (dueOn = nextWeekday(m[1]!.toLowerCase(), todayIso)));

  // A time with no date means the next time that clock time comes round.
  if (dueTime && !dueOn) {
    dueOn = nowMinutes !== undefined && minutesOf(dueTime) <= nowMinutes ? addDays(todayIso, 1) : todayIso;
  }

  // A repeating task needs a first due date, and for day-pattern repeats (weekdays,
  // mon/wed/fri) it must land on a matching day — "weekdays 9:30am" on Saturday → Monday.
  if (recurrence) {
    dueOn ??= todayIso;
    if (recurrence !== "daily" && recurrence !== "weekly" && recurrence !== "monthly") {
      for (let i = 0; i < 7 && !habitDueOn(recurrence, dueOn); i++) dueOn = addDays(dueOn, 1);
    }
  }

  const title = text.replace(/\s+/g, " ").trim();
  if (extra.estimateMin !== undefined) extra.estimateMin = Math.min(600, Math.max(1, extra.estimateMin));
  return { title: title || head.trim() || input.trim(), dueOn, dueTime, recurrence, priority, space, ...extra };
}

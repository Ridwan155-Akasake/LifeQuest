/**
 * Random reminders (ported from the SecondBrain Telegram bot): "randomly 5 times over 7 days"
 * spreads pings across a window at unpredictable times, so a nudge can't be tuned out.
 * Pure — used by the capture parser (client preview) and the server.
 *
 * The window is cut into equal slices and one random moment is picked in each, kept inside
 * waking hours (local time) so nothing pings at 3 AM.
 */
import { localNow } from "./dates";

export type RandomPlan = { count: number; windowMin: number };

/** Stored in Task.meta: `random` = what's left, `randomNext` = the next ping (ms) for the tick query. */
export type RandomMeta = { left: number[]; total: number; windowMin: number };

export const RANDOM_MAX = 60;
const WAKE_FROM = 9 * 60;
const WAKE_TO = 21 * 60;

/** "randomly 5 times over 7 days", "random 3x in 2 hours", "randomly for the next week". */
export const RANDOM_RE =
  /\srandom(?:ly)?(?:\s+(\d{1,3})\s*(?:x|times?))?\s+(?:in|over|for|across|during)\s+(?:the\s+next\s+)?(\d{1,3}|a|an)?\s*(min(?:ute)?s?|h(?:ou)?rs?|days?|weeks?|months?)(?=[\s,;.]|$)/i;

export function parseRandom(m: RegExpMatchArray): RandomPlan {
  const n = !m[2] || /^an?$/i.test(m[2]) ? 1 : Number(m[2]);
  const unit = m[3]!.toLowerCase();
  let windowMin: number;
  let count: number;
  if (unit.startsWith("min")) [windowMin, count] = [n, Math.max(1, Math.min(n, 3))];
  else if (unit.startsWith("h")) [windowMin, count] = [n * 60, n];
  else if (unit.startsWith("d")) [windowMin, count] = [n * 1440, n];
  else if (unit.startsWith("w")) [windowMin, count] = [n * 7 * 1440, n * 7];
  else [windowMin, count] = [n * 30 * 1440, n * 30];
  if (m[1]) count = Number(m[1]);
  return { count: Math.max(1, Math.min(count, RANDOM_MAX)), windowMin: Math.max(1, Math.min(windowMin, 90 * 1440)) };
}

/** Human text for previews: "5 random pings over 7 days". */
export function describeRandom(p: RandomPlan) {
  const w = p.windowMin;
  const span = w % 10080 === 0 ? `${w / 10080} week${w === 10080 ? "" : "s"}` : w % 1440 === 0 ? `${w / 1440} day${w === 1440 ? "" : "s"}` : w % 60 === 0 ? `${w / 60} hour${w === 60 ? "" : "s"}` : `${w} min`;
  return `${p.count} random ping${p.count === 1 ? "" : "s"} over ${span}`;
}

/**
 * One random moment per slice of [start, start+window], kept to waking hours when the slice
 * is long enough to have some. Sorted, all in the future, ms since epoch.
 */
export function randomTimes(p: RandomPlan, start = Date.now(), rand = Math.random, tz?: string): number[] {
  const slice = (p.windowMin * 60_000) / p.count;
  const out: number[] = [];
  for (let i = 0; i < p.count; i++) {
    const a = start + i * slice;
    let pick = a + rand() * slice;
    for (let tries = 0; tries < 12; tries++) {
      const m = localNow(tz, new Date(pick)).minutes;
      if (m >= WAKE_FROM && m < WAKE_TO) break;
      pick = a + rand() * slice;
    }
    const m = localNow(tz, new Date(pick)).minutes;
    // Long slice that kept landing at night: move to a random waking minute the same local day.
    if (slice >= 12 * 3600_000 && (m < WAKE_FROM || m >= WAKE_TO)) {
      pick = pick - m * 60_000 + (WAKE_FROM + Math.floor(rand() * (WAKE_TO - WAKE_FROM))) * 60_000;
      // Landed before the start (late-evening start): same waking minute, next morning.
      if (pick <= start + 60_000) pick += 1440 * 60_000;
    }
    out.push(Math.round(Math.max(pick, start + 60_000)));
  }
  return out.sort((x, y) => x - y);
}

/** Random moments inside today's [from, to] local window, after `now` (surprise nudges). */
export function randomTimesToday(count: number, fromMin: number, toMin: number, now = Date.now(), rand = Math.random, tz?: string): number[] {
  const cur = localNow(tz, new Date(now)).minutes;
  const a = Math.max(fromMin, cur + 1);
  if (count <= 0 || a >= toMin) return [];
  const p = randomTimes({ count, windowMin: toMin - a }, now + (a - cur) * 60_000, rand, tz);
  return p.filter((t) => localNow(tz, new Date(t)).minutes < toMin);
}

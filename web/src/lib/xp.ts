/**
 * Levels + streaks — pure functions over the Activity ledger (no stored counters).
 *
 * Level curve: reaching level n costs 50·n·(n−1) total XP → L2 at 100, L3 at 300,
 * L4 at 600, L5 at 1000… early levels come fast, later ones need sustained effort.
 */
import { addDays } from "./dates";

export function levelFor(totalXp: number) {
  let level = 1;
  while (50 * (level + 1) * level <= totalXp) level++;
  const floor = 50 * level * (level - 1);
  const next = 50 * (level + 1) * level;
  return { level, intoLevel: totalXp - floor, levelSpan: next - floor, toNext: next - totalXp };
}

/**
 * Consecutive active days ending today — or yesterday, so the streak isn't shown as
 * broken in the morning before anything is done yet. `activeDays` = ISO days with ≥1
 * XP-earning event or a daily log.
 */
export function streakFor(activeDays: Set<string>, todayIso: string, freeze = false): { current: number; aliveToday: boolean; frozen: string[] } {
  const aliveToday = activeDays.has(todayIso);
  let cursor = aliveToday ? todayIso : addDays(todayIso, -1);
  let current = 0;
  const frozen: string[] = [];
  // Streak freeze: one missed day per 7 is bridged (never two in a row), so one bad day
  // doesn't wipe weeks of effort — no shame spiral. Frozen days don't add to the count.
  let sinceFreeze = 7;
  for (;;) {
    if (activeDays.has(cursor)) {
      current++;
      sinceFreeze++;
    } else if (freeze && sinceFreeze >= 7 && activeDays.has(addDays(cursor, -1))) {
      frozen.push(cursor);
      sinceFreeze = 0;
    } else break;
    cursor = addDays(cursor, -1);
  }
  return { current, aliveToday, frozen };
}

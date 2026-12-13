"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { after } from "next/server";
import { z } from "zod";

import { isOwnerUser, requireUser } from "./auth";
import { db, me } from "./db";
import { todayISO, toDbDate } from "./dates";
import { CATEGORIES, columnInput, createTaskInput, detailsInput, ENERGIES, FOCUS_OUTCOMES, id, settingsInput, spaceInput, telegramInput, updateTaskInput, type Result } from "./domain";
import { receipt } from "./nag";
import * as tg from "./telegram";
import * as arcnir from "./arcnir";
import * as gcal from "./gcal";
import * as play from "./play";
import * as review from "./review";
import * as routines from "./routines";
import * as clips from "./clips";
import * as energy from "./energy";
import * as trackers from "./trackers";
import { setRandom } from "./random-nudges";
import { RANDOM_MAX } from "./random";
import { defaultSpaceId, getScope, saveSettings, SPACE_COOKIE } from "./scope";
import * as work from "./work";
import { setSetting } from "./settings-store";

/**
 * Server actions — the only write path. Every action: owner gate → Zod parse → service
 * call → revalidate. Errors come back as { ok: false, error } so the UI can roll back an
 * optimistic change and say why (ARCNIR pattern).
 */
async function run(fn: () => Promise<unknown>, paths: string[] = ["/"]): Promise<Result> {
  await requireUser();
  try {
    await fn();
    for (const p of paths) revalidatePath(p, "layout");
    return { ok: true };
  } catch (e) {
    if (e instanceof z.ZodError) return { ok: false, error: e.issues[0]?.message ?? "Invalid input" };
    return { ok: false, error: e instanceof Error ? e.message : "Something went wrong" };
  }
}

export async function moveTaskAction(taskId: string, columnId: string, index?: number) {
  return run(() => work.moveTask(id.parse(taskId), id.parse(columnId), index === undefined ? undefined : z.number().int().min(0).parse(index)));
}

export async function createTaskAction(input: unknown) {
  return run(() => work.createTask(createTaskInput.parse(input)));
}

export async function updateTaskAction(taskId: string, input: unknown) {
  return run(() => work.updateTask(id.parse(taskId), updateTaskInput.parse(input)));
}

export async function archiveTaskAction(taskId: string) {
  return run(() => db.task.update({ where: { id: id.parse(taskId) }, data: { archivedAt: new Date() } }));
}

export async function setStepDoneAction(stepId: string, done: boolean) {
  return run(() => work.setTaskDone(id.parse(stepId), z.boolean().parse(done)));
}

/**
 * Complete / reopen any task. For a repeating task, `nextDue` says where it rolled to.
 * Also returns XP gained and the player's level afterwards, for the reward screen.
 */
export async function setTaskDoneAction(taskId: string, done: boolean): Promise<Result<work.DoneResult & { player: play.Player; reward: string | null }>> {
  await requireUser();
  try {
    const tid = id.parse(taskId);
    const before = await db.task.findUnique({ where: { id: tid }, select: { title: true, kind: true, status: true, reward: true, space: { select: { name: true } } } });
    const res = await work.setTaskDone(tid, z.boolean().parse(done));
    const player = await play.getPlayer();
    // ✅ to Telegram after the response, so a slow Telegram never slows the tap. Steps don't send one.
    if (done && before && before.status !== "done" && before.kind !== "step") after(() => receipt({ title: before.title, xp: res.xp, boss: res.boss, space: before.space?.name, taskId: tid }));
    revalidatePath("/", "layout");
    return { ok: true, data: { ...res, player, reward: done ? (before?.reward ?? null) : null } };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Something went wrong" };
  }
}

/**
 * Quick capture box: one line of text → task (lib/capture.ts syntax), plus the optional
 * details panel. Returns the new task so the box can start a focus timer on it ("now!").
 */
export async function quickCaptureAction(text: string, details?: unknown): Promise<Result<{ id: string; title: string; estimateMin: number | null; startNow: boolean; steps: number }>> {
  await requireUser();
  try {
    const scope = await getScope();
    const extra = details ? detailsInput.extend({ steps: z.array(z.string().trim().min(1).max(200)).max(30).optional() }).parse(details) : {};
    const data = await work.quickCapture(z.string().trim().min(1, "Type something first").max(1500).parse(text), { spaceId: defaultSpaceId(scope), spaces: scope.spaces, phrases: scope.settings.phrases }, extra);
    revalidatePath("/", "layout");
    return { ok: true, data };
  } catch (e) {
    if (e instanceof z.ZodError) return { ok: false, error: e.issues[0]?.message ?? "Invalid input" };
    return { ok: false, error: e instanceof Error ? e.message : "Something went wrong" };
  }
}

export async function setHabitCheckedAction(habitId: string, checked: boolean): Promise<Result<{ xp: number; player: play.Player }>> {
  await requireUser();
  try {
    const hid = id.parse(habitId);
    const wasDone = await db.habitCheck.findFirst({ where: { taskId: hid, on: toDbDate(todayISO()) }, select: { id: true } });
    await work.setHabitChecked(hid, z.boolean().parse(checked));
    const [habit, player] = await Promise.all([db.task.findUnique({ where: { id: hid }, select: { xp: true, title: true, space: { select: { name: true } } } }), play.getPlayer()]);
    if (checked && !wasDone && habit) after(() => receipt({ title: habit.title, xp: habit.xp, habit: true, space: habit.space?.name, taskId: hid }));
    revalidatePath("/", "layout");
    return { ok: true, data: { xp: checked ? (habit?.xp ?? 0) : 0, player } };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Something went wrong" };
  }
}

export async function createColumnAction(boardId: string, input: unknown) {
  return run(() => {
    const { title, category } = columnInput.parse(input);
    return work.createColumn(id.parse(boardId), title, category);
  });
}

export async function updateColumnAction(columnId: string, input: unknown) {
  return run(() => work.updateColumn(id.parse(columnId), z.object({ title: z.string().trim().min(1).max(120).optional(), category: z.enum(CATEGORIES).optional() }).parse(input)));
}

export async function reorderColumnsAction(boardId: string, ids: string[]) {
  return run(() => work.reorderColumns(id.parse(boardId), z.array(id).max(50).parse(ids)));
}

export async function deleteColumnAction(columnId: string) {
  return run(() => work.deleteColumn(id.parse(columnId)));
}

// ── Redesign R1–R3: spaces, settings, focus, split-it ────────────────────────

/** Header space switcher. Per device (cookie), so the phone can sit on Work while the PC shows All. */
export async function setActiveSpaceAction(slug: string) {
  await requireUser();
  const value = z.string().regex(/^[a-z0-9-]{1,40}$/).parse(slug);
  (await cookies()).set(SPACE_COOKIE, value, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax", httpOnly: true, secure: process.env.COOKIE_SECURE !== "false" });
  revalidatePath("/", "layout");
  return { ok: true } as Result;
}

export async function saveSettingsAction(patch: unknown) {
  return run(() => {
    // .partial() still fills defaults for keys you didn't send (zod 4) — keep only the sent
    // keys, or saving "view" would reset your phrases and rewards to the defaults.
    const parsed = settingsInput.partial().parse(patch) as Record<string, unknown>;
    const sent = Object.keys((patch as object | null) ?? {});
    return saveSettings(Object.fromEntries(Object.entries(parsed).filter(([k]) => sent.includes(k))));
  });
}

export async function createSpaceAction(input: unknown) {
  return run(async () => {
    const s = spaceInput.parse(input);
    const base = s.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "space";
    let slug = base;
    for (let i = 2; await db.space.findFirst({ where: { slug } }); i++) slug = `${base}-${i}`;
    if (slug === "all") slug = "all-space";
    const last = await db.space.findFirst({ orderBy: { order: "desc" }, select: { order: true } });
    await db.space.create({ data: { ...s, slug, order: (last?.order ?? -1) + 1 } });
  });
}

export async function updateSpaceAction(spaceId: string, input: unknown) {
  return run(() => db.space.update({ where: { id: id.parse(spaceId) }, data: spaceInput.partial().parse(input) }));
}

/** Remove a space. Its tasks move to Personal; nothing is deleted. */
export async function archiveSpaceAction(spaceId: string) {
  return run(async () => {
    const sid = id.parse(spaceId);
    const personal = await db.space.findFirst({ where: { slug: "personal" }, select: { id: true } });
    if (!personal || personal.id === sid) throw new Error("Personal is the home space and can't be removed.");
    await db.$transaction(async (tx) => {
      await tx.task.updateMany({ where: { spaceId: sid }, data: { spaceId: personal.id } });
      await tx.area.updateMany({ where: { spaceId: sid }, data: { spaceId: personal.id } });
      await tx.space.update({ where: { id: sid }, data: { archivedAt: new Date() } });
    });
  });
}

export async function startFocusAction(taskId: string | null, minutes: number): Promise<Result<{ id: string; startedAt: string; plannedMin: number }>> {
  await requireUser();
  try {
    const data = await play.startFocus(taskId === null ? null : id.parse(taskId), z.number().int().min(1).max(180).parse(minutes));
    return { ok: true, data };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Couldn't start the timer" };
  }
}

export async function endFocusAction(sessionId: string, outcome: string): Promise<Result<{ minutes: number; xp: number }>> {
  await requireUser();
  try {
    const data = await play.endFocus(id.parse(sessionId), z.enum(FOCUS_OUTCOMES).parse(outcome));
    revalidatePath("/", "layout");
    return { ok: true, data };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Couldn't stop the timer" };
  }
}

/** "Too big? Split it" / boss hits: add small steps under a task. */
export async function addStepsAction(taskId: string, titles: string[]) {
  return run(async () => {
    const parentId = id.parse(taskId);
    const list = z.array(z.string().trim().min(1).max(200)).min(1).max(30).parse(titles);
    await work.addSteps(parentId, list);
  });
}

// ── R4: Telegram from Settings ───────────────────────────────────────────────

/** Check a bot token and say which bot it is. */
export async function checkBotAction(token: string): Promise<Result<{ username: string }>> {
  await requireUser();
  const t = telegramInput.shape.token.safeParse(token);
  if (!t.success) return { ok: false, error: t.error.issues[0]?.message ?? "Invalid token" };
  const r = await tg.botName(t.data);
  return r.ok ? { ok: true, data: { username: r.username } } : { ok: false, error: r.error };
}

/** After the user pressed Start on their new bot: find their chat id. */
export async function findChatIdAction(token: string): Promise<Result<{ chatId: string; name: string }>> {
  await requireUser();
  const t = telegramInput.shape.token.safeParse(token);
  if (!t.success) return { ok: false, error: t.error.issues[0]?.message ?? "Invalid token" };
  const r = await tg.findChatId(t.data);
  return r.ok ? { ok: true, data: { chatId: r.chatId, name: r.name } } : { ok: false, error: r.error };
}

/** Save the bot, then prove it works with a hello message. */
export async function saveTelegramAction(input: unknown) {
  return run(async () => {
    const { token, chatId } = telegramInput.parse(input);
    const ok = await tg.sendTelegram("👋 HQ is connected. Reminders you miss on your phone and ✅ receipts for finished tasks will arrive here.", { token, chatId, source: "settings" });
    if (!ok) throw new Error("Telegram didn't deliver the hello message. Check the token, and that you pressed Start on your bot.");
    await tg.saveTelegram(token, chatId);
  }, ["/settings"]);
}

export async function clearTelegramAction() {
  return run(() => tg.clearTelegram(), ["/settings"]);
}

export async function testTelegramAction() {
  return run(async () => {
    const ok = await tg.sendTelegram("🧪 HQ test message. Telegram is working.");
    if (!ok) throw new Error("Telegram isn't set up, or it refused the message.");
  }, ["/settings"]);
}

/** The app's local focus timer asks: still running, and for how long? (A notification button may have changed it.) */
export async function focusStatusAction(sessionId: string): Promise<Result<{ ended: boolean; plannedMin: number }>> {
  await requireUser();
  const f = await db.focusSession.findUnique({ where: { id: id.parse(sessionId) }, select: { endedAt: true, plannedMin: true } });
  return f ? { ok: true, data: { ended: !!f.endedAt, plannedMin: f.plannedMin } } : { ok: true, data: { ended: true, plannedMin: 0 } };
}

/** Timer length changed on the focus screen (5 / 15 / 25 / 45 min, or +5). */
export async function setFocusLengthAction(sessionId: string, minutes: number) {
  return run(() => db.focusSession.update({ where: { id: id.parse(sessionId) }, data: { plannedMin: z.number().int().min(1).max(240).parse(minutes) } }), []);
}

// ── ARCNIR import ────────────────────────────────────────────────────────────

export async function importArcnirAction(): Promise<Result<{ created: number; updated: number; closed: number; total: number }>> {
  if (!(await isOwnerUser())) return { ok: false, error: "Not available on this account." };
  await requireUser();
  try {
    const data = await arcnir.importArcnir();
    revalidatePath("/", "layout");
    return { ok: true, data };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Import failed" };
  }
}

export async function saveArcnirAction(input: unknown) {
  if (!(await isOwnerUser())) return { ok: false, error: "Not available on this account." };
  return run(() => arcnir.saveArcnirState(z.object({ userId: z.string().min(1).max(64).optional(), auto: z.boolean().optional() }).parse(input)), ["/settings"]);
}

// ── Weekly review ────────────────────────────────────────────────────────────

export async function saveReviewAction(input: unknown): Promise<Result<{ xp: number; player: play.Player }>> {
  await requireUser();
  try {
    const notes = z.object({ wins: z.string().max(4000), blockers: z.string().max(4000) }).parse(input);
    const r = await review.saveReview(notes);
    const player = await play.getPlayer();
    revalidatePath("/", "layout");
    return { ok: true, data: { xp: r.xp, player } };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Couldn't save the review" };
  }
}

/** ⭐ this week's focus on/off. */
export async function setWeeklyFocusAction(taskId: string, on: boolean) {
  return run(() => db.task.update({ where: { id: id.parse(taskId) }, data: { weeklyFocus: z.boolean().parse(on) } }));
}

// ── Google Calendar ──────────────────────────────────────────────────────────

export async function setCalendarShownAction(accountId: string, calendarId: string, shown: boolean) {
  if (!(await isOwnerUser())) return { ok: false, error: "Not available on this account." };
  return run(async () => {
    const a = await db.calendarAccount.findUniqueOrThrow({ where: { id: id.parse(accountId) }, select: { calendars: true } });
    const cals = (a.calendars as unknown as gcal.CalInfo[]).map((c) => (c.id === calendarId ? { ...c, selected: z.boolean().parse(shown) } : c));
    await db.calendarAccount.update({ where: { id: accountId }, data: { calendars: cals as unknown as import("@prisma/client").Prisma.InputJsonArray, syncedAt: null } });
    await gcal.pullAccount(accountId);
  }, ["/settings", "/calendar"]);
}

/** Which calendar HQ's timed tasks go to. Moving it re-pushes everything (old events are removed). */
export async function setWriteCalendarAction(accountId: string, calendarId: string) {
  if (!(await isOwnerUser())) return { ok: false, error: "Not available on this account." };
  return run(async () => {
    const aid = id.parse(accountId);
    await db.$transaction(async (tx) => {
      await tx.calendarAccount.updateMany({ where: { NOT: { id: aid } }, data: { writeCalendarId: null } });
      await tx.calendarAccount.update({ where: { id: aid }, data: { writeCalendarId: z.string().min(1).max(300).parse(calendarId) } });
    });
    const uid = await me();
    await db.$executeRaw`UPDATE "Task" SET "gcalSyncedAt" = NULL WHERE "userId" = ${uid} AND ("gcalEventId" IS NOT NULL OR "dueTime" IS NOT NULL)`;
  }, ["/settings"]);
}

export async function disconnectCalendarAction(accountId: string) {
  if (!(await isOwnerUser())) return { ok: false, error: "Not available on this account." };
  return run(() => gcal.disconnect(id.parse(accountId)), ["/settings", "/calendar"]);
}

export async function syncCalendarsNowAction() {
  if (!(await isOwnerUser())) return { ok: false, error: "Not available on this account." };
  return run(async () => {
    await db.calendarAccount.updateMany({ data: { syncedAt: null } });
    await gcal.syncCalendars();
  }, ["/settings", "/calendar", "/"]);
}

// ── ADHD round: routines, clipboard, energy ─────────────────────────────────

const routineText = z.array(z.string().trim().min(1).max(200)).max(40);

export async function createRoutineAction(input: unknown) {
  return run(async () => {
    const v = z.object({ name: z.string().trim().min(1, "Name the routine").max(60), emoji: z.string().max(8).nullable().optional(), items: routineText }).parse(input);
    await routines.createRoutine(v.name, v.emoji ?? null, v.items);
  }, ["/routines"]);
}

export async function updateRoutineAction(routineId: string, input: unknown) {
  return run(async () => {
    const v = z.object({ name: z.string().trim().min(1).max(60).optional(), emoji: z.string().max(8).nullable().optional(), items: routineText.optional() }).parse(input);
    await routines.updateRoutine(id.parse(routineId), { name: v.name, emoji: v.emoji, texts: v.items });
  }, ["/routines"]);
}

export async function archiveRoutineAction(routineId: string) {
  return run(() => routines.archiveRoutine(id.parse(routineId)), ["/routines"]);
}

export async function resetRoutineAction(routineId: string) {
  return run(() => routines.resetRoutine(id.parse(routineId)), ["/routines"]);
}

export async function addStarterRoutinesAction() {
  return run(() => routines.addStarters(), ["/routines"]);
}

export async function tickRoutineAction(routineId: string, itemId: string, on: boolean): Promise<Result<{ xp: number; done: boolean; player: play.Player }>> {
  await requireUser();
  try {
    const res = await routines.tickRoutine(id.parse(routineId), z.string().min(1).max(20).parse(itemId), z.boolean().parse(on));
    revalidatePath("/", "layout");
    return { ok: true, data: { ...res, player: await play.getPlayer() } };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Something went wrong" };
  }
}

export async function addClipAction(text: string) {
  return run(() => clips.addClip(z.string().trim().min(1, "Nothing to save").max(clips.CLIP_MAX).parse(text)), ["/clipboard"]);
}

export async function pinClipAction(clipId: string, pinned: boolean) {
  return run(() => clips.pinClip(id.parse(clipId), z.boolean().parse(pinned)), ["/clipboard"]);
}

export async function deleteClipAction(clipId: string) {
  return run(() => clips.deleteClip(id.parse(clipId)), ["/clipboard"]);
}

export async function setEnergyAction(level: string | null) {
  return run(async () => {
    const v = level === null ? null : z.enum(ENERGIES).parse(level);
    await energy.setEnergy(v);
    // Every change goes into the Energy tracker too (history on the Track page).
    if (v) await trackers.logEnergyLevel(v);
  });
}

// ── Outcomes + quest editing ─────────────────────────────────────────────────

/** Close a task/quest: done | alternative | failed | abandoned (+ note, + optional next step). */
export async function finishTaskAction(taskId: string, input: unknown): Promise<Result<work.DoneResult & { outcome: work.Outcome; player: play.Player; reward: string | null; next?: { id: string; title: string } }>> {
  await requireUser();
  try {
    const v = z
      .object({
        outcome: z.enum(work.OUTCOMES),
        note: z.string().trim().max(1000).nullable().optional(),
        nextStep: z.string().trim().max(300).nullable().optional(),
      })
      .parse(input);
    const tid = id.parse(taskId);
    const before = await db.task.findUnique({ where: { id: tid }, select: { title: true, kind: true, status: true, reward: true, space: { select: { name: true } } } });
    const scope = await getScope();
    const res = await work.finishTask(tid, v.outcome, v.note, v.nextStep, { spaces: scope.spaces, phrases: scope.settings.phrases });
    const player = await play.getPlayer();
    const finished = v.outcome === "done" || v.outcome === "alternative";
    if (finished && before && before.status !== "done" && before.kind !== "step") after(() => receipt({ title: before.title, xp: res.xp, boss: res.boss, space: before.space?.name, taskId: tid }));
    revalidatePath("/", "layout");
    return { ok: true, data: { ...res, player, reward: finished ? (before?.reward ?? null) : null } };
  } catch (e) {
    if (e instanceof z.ZodError) return { ok: false, error: e.issues[0]?.message ?? "Invalid input" };
    return { ok: false, error: e instanceof Error ? e.message : "Something went wrong" };
  }
}

export async function reopenTaskAction(taskId: string) {
  return run(() => work.reopenTask(id.parse(taskId)));
}

/** Quest editing: put steps in this order. */
export async function reorderStepsAction(parentId: string, ids: string[]) {
  return run(async () => {
    const pid = id.parse(parentId);
    const list = z.array(id).max(200).parse(ids);
    await db.$transaction(async (tx) => {
      for (const [order, sid] of list.entries()) await tx.task.updateMany({ where: { id: sid, parentId: pid }, data: { order } });
    });
  });
}

// ── Trackers ─────────────────────────────────────────────────────────────────

const remindInput = z
  .object({
    every: z.number().int().min(15).max(1440).optional(),
    from: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
    to: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
    times: z.array(z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)).max(8).optional(),
    nag: z.boolean().optional(),
  })
  .nullable();
const trackerInput = z.object({
  name: z.string().trim().min(1, "Name it").max(40),
  emoji: z.string().trim().max(8).nullable().optional(),
  kind: z.enum(trackers.KINDS),
  unit: z.string().trim().max(12).nullable().optional(),
  target: z.number().min(0).max(100000).nullable().optional(),
  step: z.number().positive().max(10000).optional(),
  lowLabel: z.string().trim().max(20).nullable().optional(),
  highLabel: z.string().trim().max(20).nullable().optional(),
  private: z.boolean().optional(),
  remind: remindInput.optional(),
});

export async function logTrackerAction(trackerId: string, value: number, note?: string | null) {
  return run(() => trackers.log(id.parse(trackerId), z.number().min(-100000).max(100000).parse(value), note ? z.string().max(500).parse(note) : null), ["/track"]);
}

export async function checkInAction(values: Record<string, number>, note?: string | null) {
  return run(() => trackers.checkIn(z.record(z.string().max(64), z.number().min(1).max(5)).parse(values), note ? z.string().max(500).parse(note) : null), ["/track"]);
}

export async function undoTrackerAction(trackerId: string) {
  return run(() => trackers.undoLast(id.parse(trackerId)), ["/track"]);
}

export async function setPresetAction(key: string, on: boolean) {
  return run(() => trackers.setPreset(z.string().max(40).parse(key), z.boolean().parse(on)), ["/track"]);
}

export async function createTrackerAction(input: unknown) {
  return run(() => trackers.createTracker(trackerInput.parse(input)), ["/track"]);
}

export async function updateTrackerAction(trackerId: string, input: unknown) {
  return run(() => trackers.updateTracker(id.parse(trackerId), trackerInput.partial().parse(input)), ["/track"]);
}

export async function archiveTrackerAction(trackerId: string) {
  return run(() => trackers.archiveTracker(id.parse(trackerId)), ["/track"]);
}

/** Guided tour: remembered per account (shows once; Settings → Help resets it). */
export async function setTourDoneAction(done: boolean) {
  await requireUser();
  await setSetting("tour", { done: z.boolean().parse(done), at: new Date().toISOString() });
  return { ok: true } as Result;
}

/** 🎲 Random reminders on a task: `count` pings over `days` days at random moments (null = stop). */
export async function setRandomAction(taskId: string, plan: { count: number; days: number } | null) {
  await requireUser();
  const tid = id.parse(taskId);
  const p = plan && z.object({ count: z.number().int().min(1).max(RANDOM_MAX), days: z.number().int().min(1).max(90) }).parse(plan);
  try {
    const r = await setRandom(tid, p ? { count: p.count, windowMin: p.days * 1440 } : null);
    revalidatePath(`/task/${tid}`);
    return { ok: true, data: r?.left[0] ?? null } as Result<number | null>;
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not save" } as Result<number | null>;
  }
}

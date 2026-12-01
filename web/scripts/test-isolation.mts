// Cross-user isolation test — THROWAWAY DATABASE ONLY (it writes test users and rows).
// Expects a fresh DB with migrations up to adhd_details, the legacy rows from the round-B1 notes,
// then the accounts migration. Run: npx tsx --conditions=react-server scripts/test-isolation.mts
if (!/@(127\.0\.0\.1|localhost):5433\//.test(process.env.DATABASE_URL ?? "")) {
  console.error("Refusing: test-isolation only runs against the local throwaway DB on port 5433.");
  process.exit(1);
}
import { db, rawDb, runAs } from "../src/lib/db.ts";
import { seedDefaults } from "../src/lib/defaults.ts";
import { dbFor } from "../src/lib/db.ts";
import * as work from "../src/lib/work.ts";
import * as clips from "../src/lib/clips.ts";
import * as routines from "../src/lib/routines.ts";
import { getHome, getFeed } from "../src/lib/play.ts";
import { getSettings, saveSettings, listSpaces } from "../src/lib/scope.ts";
import { runReminders } from "../src/lib/nag.ts";
import { getSetting, setSetting } from "../src/lib/settings-store.ts";

const R: [string, boolean, string?][] = [];
const ok = (n: string, c: boolean, why?: string) => R.push([n, c, why]);
const throws = async (n: string, fn: () => Promise<unknown>) => {
  try {
    await fn();
    ok(n, false, "did not throw");
  } catch {
    ok(n, true);
  }
};

// 1. Upgrade: legacy rows now belong to the owner.
const legacy = await rawDb.task.findUnique({ where: { id: "t1" }, select: { userId: true } });
ok("legacy task → owner", legacy?.userId === "owner");
const legacySetting = await rawDb.setting.findFirst({ where: { key: "app" } });
ok("legacy setting → owner", legacySetting?.userId === "owner");
ok("legacy clip → owner", (await rawDb.clip.findUnique({ where: { id: "c1" } }))?.userId === "owner");

// 2. A second person.
await rawDb.user.upsert({ where: { id: "bob" }, update: {}, create: { id: "bob", username: "bob", name: "Bob", role: "member" } });
await runAs("owner", () => seedDefaults(dbFor("owner")));
await runAs("bob", () => seedDefaults(dbFor("bob")));
const spaceCtx = async () => {
  const s = await listSpaces();
  return { spaces: s.map((x) => ({ id: x.id, slug: x.slug })), spaceId: s.find((x) => x.slug === "personal")?.id, phrases: [] };
};

const own = await runAs("owner", async () => {
  const t = await work.quickCapture("OWNER secret task tomorrow 3pm", await spaceCtx());
  await clips.addClip("OWNER secret clip");
  await routines.createRoutine("OWNER routine", null, ["a"]);
  await setSetting("telegram", { token: "owner-token", chatId: "1" });
  return t;
});
const bobTask = await runAs("bob", async () => {
  const t = await work.quickCapture("bob task today", await spaceCtx());
  await clips.addClip("bob clip");
  return t;
});

// 3. Bob sees only Bob.
await runAs("bob", async () => {
  const home = await getHome({});
  const titles = JSON.stringify(home);
  ok("bob home has no owner data", !titles.includes("OWNER") && !titles.includes("legacy"), titles.slice(0, 200));
  ok("bob home has bob task", home.queue.some((q) => q.id === bobTask.id));
  const today = await work.getToday({});
  ok("bob today clean", !JSON.stringify(today).includes("OWNER"));
  const all = await work.getAllOpen({});
  ok("bob all-open clean", !JSON.stringify(all).includes("OWNER") && !JSON.stringify(all).includes("legacy"));
  ok("bob clips = his only", JSON.stringify(await clips.listClips()).includes("bob clip") && !JSON.stringify(await clips.listClips()).includes("OWNER"));
  ok("bob routines clean", !JSON.stringify(await routines.listRoutines()).includes("OWNER"));
  ok("bob feed clean", !JSON.stringify(await getFeed({}, 100)).includes("OWNER"));
  ok("bob settings are his (default view)", (await getSettings()).view === "hybrid");
  ok("bob can't read owner telegram", (await getSetting("telegram")) === null);
  ok("bob getTask(owner) = null", (await work.getTask(own.id)) === null);
  const board = await work.getBoard("quests");
  ok("bob quests board is his", !!board && !JSON.stringify(board).includes("OWNER"));
  ok("bob has 2 spaces", (await listSpaces()).length === 2);
  ok("bob task count", (await db.task.count({ where: { kind: "task" } })) === 1);
  await throws("bob can't complete owner task", () => work.setTaskDone(own.id, true));
  await throws("bob can't edit owner task", () => work.updateTask(own.id, { title: "hacked" }));
  await throws("bob can't update owner task directly", () => db.task.update({ where: { id: own.id }, data: { title: "hacked" } }));
  const ownerClip = await rawDb.clip.findFirst({ where: { text: "OWNER secret clip" } });
  await throws("bob can't delete owner clip", () => clips.deleteClip(ownerClip!.id));
  const n = await db.task.updateMany({ where: {}, data: { priority: "urgent" } });
  ok("bob updateMany touches only his", n.count === 1);
  await saveSettings({ view: "cockpit" });
});

// 4. Owner unaffected.
await runAs("owner", async () => {
  const t = await rawDb.task.findUnique({ where: { id: own.id } });
  ok("owner task untouched", t?.title === "OWNER secret task" && t.priority !== "urgent");
  ok("owner settings untouched", (await getSettings()).view === "quest");
  ok("owner sees legacy + own", (await db.task.count({ where: { kind: "task" } })) === 2);
  ok("owner telegram intact", (await getSetting<{ token: string }>("telegram"))?.token === "owner-token");
});

// 5. Reminders: due for both, each run only touches its own person.
await rawDb.task.updateMany({ where: { id: { in: [own.id, bobTask.id] } }, data: { remindAt: new Date(Date.now() - 60_000), remindedAt: null } });
await runAs("bob", () => runReminders());
ok("bob's reminder ran", !!(await rawDb.task.findUnique({ where: { id: bobTask.id } }))?.remindedAt);
ok("owner's reminder not touched by bob", !(await rawDb.task.findUnique({ where: { id: own.id } }))?.remindedAt);

// 6. Fail closed.
await throws("no user → db throws", () => db.task.findMany());
await throws("raw create without owner fails (FK)", () => rawDb.clip.create({ data: { text: "orphan" } }));
await throws("caller can't plant another owner", () => runAs("bob", () => db.clip.create({ data: { text: "x", userId: "owner" } as never })).then(async (c) => {
  const row = await rawDb.clip.findUnique({ where: { id: (c as { id: string }).id } });
  if (row?.userId !== "bob") return;
  throw new Error("owner forced to bob (good)");
}));

for (const [n, c, why] of R) if (!c) console.log("FAIL", n, why ?? "");
console.log(`${R.filter((x) => x[1]).length}/${R.length} passed`);
await rawDb.$disconnect();

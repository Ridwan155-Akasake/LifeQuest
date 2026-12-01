import "server-only";
import type { Prisma } from "@prisma/client";
import { Pool } from "pg";

import { db } from "./db";
import { fromDbDate, localNow, todayISO, toDbDate } from "./dates";
import { logFeed } from "./push";
import { getSetting, setSetting } from "./settings-store";
import { currentUserId } from "./db";

/**
 * ARCNIR import — copies your open tasks from the ARCNIR website's database (read-only)
 * into HQ's Work space. Import only: HQ never writes to ARCNIR.
 *
 *   ARCNIR_DATABASE_URL  read-only Postgres connection string (set in ~/hq/.env)
 *
 * Re-running is safe: each ARCNIR task maps to one HQ task (vaultId "arcnir:<id>"). Changes
 * made on ARCNIR since the last import win; a task finished or archived on ARCNIR is closed
 * in HQ. Subtasks become steps under their task.
 */

let pool: Pool | null = null;
function getPool() {
  const url = process.env.ARCNIR_DATABASE_URL;
  if (!url) return null;
  pool ??= new Pool({ connectionString: url, max: 2, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 10_000, statement_timeout: 15_000 });
  return pool;
}

/** ARCNIR is the owner's work system: never offered to beta members. */
export const arcnirFor = async () => arcnirConfigured() && (await currentUserId()) === "owner";

export const arcnirConfigured = () => Boolean(process.env.ARCNIR_DATABASE_URL);

export type ArcnirState = { userId?: string; auto?: boolean; lastImportAt?: string; lastResult?: string };

export async function arcnirState(): Promise<ArcnirState> {
  return { auto: true, ...((await getSetting<ArcnirState>("arcnir")) ?? {}) };
}

export async function saveArcnirState(patch: Partial<ArcnirState>) {
  const value = { ...(await arcnirState()), ...patch } as Prisma.InputJsonObject;
  await setSetting("arcnir", value);
}

/** ARCNIR team members, for "which one is me". */
export async function arcnirUsers(): Promise<{ id: string; name: string }[]> {
  const p = getPool();
  if (!p) return [];
  const r = await p.query<{ id: string; name: string | null; email: string | null }>(`select id, name, email from "User" where coalesce(active, true) order by name`);
  return r.rows.map((u) => ({ id: u.id, name: u.name || u.email || u.id }));
}

type Row = {
  id: string;
  title: string;
  description: string | null;
  status: string;
  priority: string | null;
  due: string | null;
  parent: string | null;
  archived: boolean;
  updated: Date;
  project: string | null;
  client: string | null;
};

const STATUSES = ["backlog", "todo", "in-progress", "review"];
const PRIORITIES = ["low", "medium", "high", "urgent"];

/** Who "me" is: the saved choice, else the ARCNIR user whose name starts with "ridwan". */
async function myUserId(): Promise<string | null> {
  const s = await arcnirState();
  if (s.userId) return s.userId;
  const users = await arcnirUsers();
  return users.find((u) => /^ridwan/i.test(u.name))?.id ?? null;
}

export async function importArcnir(): Promise<{ created: number; updated: number; closed: number; total: number }> {
  const p = getPool();
  if (!p) throw new Error("ARCNIR isn't connected yet (ARCNIR_DATABASE_URL is not set on the server).");
  const me = await myUserId();
  if (!me) throw new Error("Pick which ARCNIR user you are in Settings → ARCNIR.");

  // Tasks belong to ClientProject ("Project" is the website's portfolio).
  // to_jsonb(...)->>'name' keeps this working whatever the project/client tables call the column.
  const { rows } = await p.query<Row>(
    `select t.id, t.title, t.description, t.status, t.priority,
            coalesce(t."dueOn"::text, to_char(t."dueAt" at time zone 'America/Chicago', 'YYYY-MM-DD')) as due,
            t."parentTaskId" as parent, (t."archivedAt" is not null) as archived, t."updatedAt" as updated,
            coalesce(to_jsonb(cp)->>'name', to_jsonb(cp)->>'title') as project,
            coalesce(to_jsonb(c)->>'name', to_jsonb(c)->>'company', to_jsonb(c)->>'companyName') as client
       from "Task" t
       left join "ClientProject" cp on cp.id = t."projectId"
       left join "Client" c on c.id = t."clientId"
      where t."assigneeId" = $1
         or t."parentTaskId" in (select id from "Task" where "assigneeId" = $1)
      order by t."parentTaskId" nulls first, t."createdAt"`,
    [me],
  );

  const work = await db.space.findFirst({ where: { slug: "work", archivedAt: null }, select: { id: true } });
  const area = await db.area.findFirst({ where: { name: "IT Firm" }, select: { id: true } });
  const today = toDbDate(todayISO());
  const hqIdFor = new Map<string, string>();
  let created = 0;
  let updated = 0;
  let closed = 0;

  for (const r of rows) {
    const key = `arcnir:${r.id}`;
    const open = STATUSES.includes(r.status) && !r.archived;
    const existing = await db.task.findFirst({ where: { vaultId: key }, select: { id: true, status: true, meta: true } });
    const parentHq = r.parent ? hqIdFor.get(r.parent) : undefined;
    if (r.parent && !parentHq) continue; // its task isn't in HQ (finished before the first import)

    if (!existing) {
      if (!open) continue;
      const t = await db.task.create({
        data: {
          title: r.title.slice(0, 200),
          description: [r.description, `— From ARCNIR${r.project ? ` · ${r.project}` : ""}${r.client ? ` · ${r.client}` : ""}`].filter(Boolean).join("\n\n"),
          kind: parentHq ? "step" : "task",
          parentId: parentHq,
          status: parentHq ? "todo" : r.status,
          priority: PRIORITIES.includes(r.priority ?? "") ? r.priority! : "medium",
          dueOn: r.due ? toDbDate(r.due) : null,
          spaceId: work?.id,
          areaId: area?.id,
          vaultId: key,
          meta: { source: "arcnir", arcnirId: r.id, project: r.project, client: r.client, arcnirUpdatedAt: r.updated.toISOString() },
        },
        select: { id: true },
      });
      await db.activity.create({ data: { taskId: t.id, type: "task.created", on: today, data: { source: "arcnir" } } });
      hqIdFor.set(r.id, t.id);
      created++;
      continue;
    }

    hqIdFor.set(r.id, existing.id);
    const meta = (existing.meta ?? {}) as Record<string, unknown>;
    if (meta.arcnirUpdatedAt === r.updated.toISOString()) continue; // nothing changed on ARCNIR

    if (!open && existing.status !== "done" && existing.status !== "canceled") {
      // Finished (or archived) on ARCNIR → close it here too. No XP: it wasn't done in HQ.
      await db.task.update({ where: { id: existing.id }, data: { status: "done", completedAt: new Date(), nagNextAt: null, meta: { ...meta, arcnirUpdatedAt: r.updated.toISOString() } } });
      await db.activity.create({ data: { taskId: existing.id, type: "task.completed", xp: 0, on: today, data: { source: "arcnir" } } });
      closed++;
      continue;
    }
    if (open) {
      await db.task.update({
        where: { id: existing.id },
        data: {
          title: r.title.slice(0, 200),
          priority: PRIORITIES.includes(r.priority ?? "") ? r.priority! : undefined,
          dueOn: r.due ? toDbDate(r.due) : null,
          ...(existing.status !== "done" && !parentHq ? { status: r.status } : {}),
          meta: { ...meta, project: r.project, client: r.client, arcnirUpdatedAt: r.updated.toISOString() },
        },
      });
      updated++;
    }
  }

  const summary = `${created} new, ${updated} updated, ${closed} closed`;
  await saveArcnirState({ lastImportAt: new Date().toISOString(), lastResult: summary });
  if (created || closed) await logFeed({ kind: "import", title: `ARCNIR import: ${summary}`, channel: "in-app" });
  return { created, updated, closed, total: rows.length };
}

/** Hourly auto-import from the minute ticker (only when connected and turned on). */
export async function maybeAutoImport() {
  if (!arcnirConfigured()) return "off";
  const s = await arcnirState();
  if (s.auto === false) return "off";
  if (s.lastImportAt && Date.now() - new Date(s.lastImportAt).getTime() < 60 * 60_000) return "waiting";
  try {
    const r = await importArcnir();
    return `${r.created}+${r.updated}~${r.closed}x`;
  } catch (e) {
    await saveArcnirState({ lastImportAt: new Date().toISOString(), lastResult: `failed: ${e instanceof Error ? e.message : "error"}` });
    return "failed";
  }
}

export const lastImportLabel = (s: ArcnirState) => {
  if (!s.lastImportAt) return "never";
  const d = new Date(s.lastImportAt);
  const { date, minutes } = localNow(undefined, d);
  const day = date === todayISO() ? "today" : fromDbDate(toDbDate(date));
  return `${day} ${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
};

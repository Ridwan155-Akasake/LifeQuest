import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { Prisma, PrismaClient } from "@prisma/client";
import { cache } from "react";

import { scopeClient } from "./db-scope";

import { sessionFromCookie } from "./session";

/**
 * Database access, limited to ONE person.
 *
 * `db` looks like a normal Prisma client, but every call first works out who is signed in
 * (the session cookie, or `runAs(userId, …)` for background jobs) and then automatically:
 *   - adds `userId = <them>` to every read / update / delete on a user-owned table,
 *   - stamps `userId` on every create.
 * Nobody signed in → it throws, so a mistake fails closed instead of showing everyone's data.
 *
 * `rawDb` is the unscoped client: only for accounts (User/Invite), admin screens, and jobs
 * that loop over users. Raw SQL ($queryRaw/$executeRaw) is NOT scoped — add the userId
 * yourself (see `me()`).
 */

const g = globalThis as unknown as { prisma?: PrismaClient };
export const rawDb = g.prisma ?? new PrismaClient();
if (process.env.NODE_ENV !== "production") g.prisma = rawDb;

export { OWNED } from "./db-scope";

// One store per process, even if this module is loaded twice (dev reloads, CLI scripts):
// otherwise runAs() in one copy would be invisible to `db` in the other → "Not signed in".
const ga = globalThis as unknown as { __hqUserAls?: AsyncLocalStorage<string> };
const als = (ga.__hqUserAls ??= new AsyncLocalStorage<string>());

/** Run `fn` as `userId` (background jobs, scripts): every `db` call inside is limited to them. */
export const runAs = <T>(userId: string, fn: () => Promise<T>): Promise<T> => als.run(userId, fn);

/**
 * The cookie's user, but only while that sign-in is still valid in the database: account not
 * disabled, password not changed since (sessionVersion), and this device not signed out from the
 * device list. Checked once per request (React cache), so a signed-out phone can't keep using
 * server actions until its cookie expires.
 */
const verifiedSessionUserId = cache(async (): Promise<string | null> => {
  const s = await sessionFromCookie();
  if (!s) return null;
  const u = await rawDb.user.findUnique({ where: { id: s.userId }, select: { sessionVersion: true, disabledAt: true } });
  if (!u) return s.userId === "owner" && s.sessionVersion === 0 ? s.userId : null; // first run after the accounts upgrade
  if (u.disabledAt || u.sessionVersion !== s.sessionVersion) return null;
  if (s.sid) {
    const row = await rawDb.deviceSession.findUnique({ where: { id: s.sid }, select: { userId: true, expiresAt: true } });
    if (!row || row.userId !== s.userId || row.expiresAt.getTime() < Date.now()) return null;
  }
  return s.userId;
});

/** Who `db` is acting for right now, or null. */
export async function currentUserId(): Promise<string | null> {
  return als.getStore() ?? (await verifiedSessionUserId());
}

/** Same, but throws when nobody is signed in. Use for raw SQL and compound unique keys. */
export async function me(): Promise<string> {
  const id = await currentUserId();
  if (!id) throw new Error("Not signed in");
  return id;
}

const scoped = (userId: string) => scopeClient(rawDb, userId);

type Scoped = ReturnType<typeof scoped>;
export type UserDb = Scoped;
/** The transaction client inside `db.$transaction(async (tx) => …)`. */
export type Tx = Parameters<Parameters<Scoped["$transaction"]>[0]>[0];
const clients = new Map<string, Scoped>();
const clientFor = (userId: string) => {
  let c = clients.get(userId);
  if (!c) {
    c = scoped(userId);
    clients.set(userId, c);
  }
  return c;
};

/** The signed-in person's client (explicit form of `db`). */
export async function userDb(): Promise<Scoped> {
  return clientFor(await me());
}

/** For a known user without a request (jobs): `dbFor(id).task.findMany(…)`. */
export const dbFor = (userId: string) => clientFor(userId);

// `db.task.findMany(…)` → resolves the person, then runs on their scoped client.
// User/Invite go straight to the raw client (login has no user yet).
const UNSCOPED_PROPS = new Set(["user", "invite"]);
export const db = new Proxy({} as Scoped, {
  get(_t, prop: string | symbol) {
    if (typeof prop !== "string") return undefined;
    if (UNSCOPED_PROPS.has(prop)) return (rawDb as unknown as Record<string, unknown>)[prop];
    if (prop.startsWith("$")) {
      return async (...args: unknown[]) => {
        const c = (await userDb()) as unknown as Record<string, (...a: unknown[]) => unknown>;
        return c[prop]!(...args);
      };
    }
    return new Proxy(
      {},
      {
        get(_m, op: string | symbol) {
          if (typeof op !== "string") return undefined;
          return async (...args: unknown[]) => {
            const c = (await userDb()) as unknown as Record<string, Record<string, (...a: unknown[]) => unknown>>;
            return c[prop]![op]!(...args);
          };
        },
      },
    );
  },
});

export { Prisma };

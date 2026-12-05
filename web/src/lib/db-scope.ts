import { PrismaClient } from "@prisma/client";

/**
 * The "one person only" rule as a Prisma client extension. Shared by the app (lib/db.ts) and
 * the CLI scripts (seed, vault import), which run outside Next.js.
 */
/** Tables that belong to a person (everything except User and Invite). */
export const OWNED = new Set<string>([
  "Space", "Setting", "FocusSession", "Area", "Board", "Column", "Task", "HabitCheck", "Label", "TaskLabel",
  "Activity", "DailyLog", "Contact", "Interaction", "Attachment", "CalendarAccount", "CalendarEvent",
  "FeedItem", "PushSubscription", "Routine", "Clip", "Tracker", "TrackerEntry",
]);

const isRelationWrite = (v: unknown) => !!v && typeof v === "object" && !Array.isArray(v) && !(v instanceof Date) && ["connect", "create", "connectOrCreate", "createMany", "set"].some((k) => k in (v as object));

/** Put the owner on a create: `userId` normally, `user: { connect }` when the data uses relation syntax. */
function own(data: Record<string, unknown>, userId: string) {
  const { userId: _ignored, user: _u, ...rest } = data; // never trust a caller-supplied owner
  void _ignored;
  void _u;
  return Object.values(rest).some(isRelationWrite) ? { ...rest, user: { connect: { id: userId } } } : { ...rest, userId };
}

/** A client limited to `userId` (see lib/db.ts for the rules). */
export function scopeClient(base: PrismaClient, userId: string) {
  return base.$extends({
    name: `user:${userId}`,
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          if (!OWNED.has(model)) return query(args);
          const a = (args ?? {}) as Record<string, unknown>;
          const where = a.where as Record<string, unknown> | undefined;
          switch (operation) {
            case "findMany":
            case "findFirst":
            case "findFirstOrThrow":
            case "count":
            case "aggregate":
            case "groupBy":
            case "updateMany":
            case "updateManyAndReturn":
            case "deleteMany":
              a.where = where ? { AND: [where, { userId }] } : { userId };
              if (a.data && typeof a.data === "object") delete (a.data as Record<string, unknown>).userId;
              break;
            case "findUnique":
            case "findUniqueOrThrow":
            case "update":
            case "delete":
              a.where = { ...where, userId };
              if (a.data && typeof a.data === "object") delete (a.data as Record<string, unknown>).userId;
              break;
            case "upsert":
              a.where = { ...where, userId };
              a.create = own(a.create as Record<string, unknown>, userId);
              if (a.update && typeof a.update === "object") delete (a.update as Record<string, unknown>).userId;
              break;
            case "create":
              a.data = own(a.data as Record<string, unknown>, userId);
              break;
            case "createMany":
            case "createManyAndReturn":
              a.data = (Array.isArray(a.data) ? a.data : [a.data]).map((d) => ({ ...(d as object), userId }));
              break;
          }
          return query(a as typeof args);
        },
      },
    },
  });
}


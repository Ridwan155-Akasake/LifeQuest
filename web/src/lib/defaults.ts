/**
 * What every new account starts with: Personal + Work spaces, the Quests board (and the parked
 * Job hunt board), a few labels. Used by `prisma/seed.ts` (owner) and when a member joins.
 * Pure data + one function taking an already-scoped client, so the CLI can use it too.
 */
export const DEFAULT_SPACES = [
  { slug: "personal", name: "Personal", color: "mint", order: 0 },
  { slug: "work", name: "Work", color: "sky", order: 1 },
] as const;

export const DEFAULT_BOARDS = [
  {
    slug: "quests",
    name: "Quests",
    kind: "quests",
    columns: [
      { title: "Backlog", category: "backlog" },
      { title: "Active", category: "todo" },
      { title: "In progress", category: "in-progress", wipLimit: 5 },
      { title: "Done", category: "done" },
    ],
  },
  {
    slug: "job-hunt",
    name: "Job hunt",
    kind: "jobs",
    columns: [
      { title: "Wishlist", category: "backlog" },
      { title: "Applied", category: "todo" },
      { title: "Interviewing", category: "in-progress" },
      { title: "Offer", category: "review" },
      { title: "Accepted", category: "done" },
      { title: "Rejected", category: "canceled" },
    ],
  },
] as const;

export const DEFAULT_LABELS = [
  { name: "quick-win", color: "live" },
  { name: "blocked", color: "stop" },
  { name: "needs-claude", color: "accent" },
  { name: "money", color: "warn" },
];

type Client = {
  space: { findFirst: (a: never) => Promise<unknown>; create: (a: never) => Promise<unknown> };
  board: { findFirst: (a: never) => Promise<{ id: string } | null>; create: (a: never) => Promise<{ id: string }> };
  column: { count: (a: never) => Promise<number>; createMany: (a: never) => Promise<unknown> };
  label: { findFirst: (a: never) => Promise<unknown>; create: (a: never) => Promise<unknown> };
};

/** Idempotent: only creates what's missing. `c` must already be limited to the user. */
export async function seedDefaults(client: unknown) {
  const c = client as Client;
  for (const s of DEFAULT_SPACES) {
    if (!(await c.space.findFirst({ where: { slug: s.slug } } as never))) await c.space.create({ data: { ...s } } as never);
  }
  for (const [order, b] of DEFAULT_BOARDS.entries()) {
    const board = (await c.board.findFirst({ where: { slug: b.slug } } as never)) ?? (await c.board.create({ data: { slug: b.slug, name: b.name, kind: b.kind, order } } as never));
    if ((await c.column.count({ where: { boardId: board.id } } as never)) === 0) {
      await c.column.createMany({ data: b.columns.map((col, i) => ({ boardId: board.id, title: col.title, category: col.category, order: i, wipLimit: "wipLimit" in col ? col.wipLimit : null })) } as never);
    }
  }
  for (const l of DEFAULT_LABELS) {
    if (!(await c.label.findFirst({ where: { name: l.name } } as never))) await c.label.create({ data: l } as never);
  }
}

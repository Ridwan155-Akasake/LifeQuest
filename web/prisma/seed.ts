/**
 * Seed: the owner account + their default spaces, boards and labels. Idempotent — safe to re-run.
 * Quests/campaigns come from the vault (npm run vault:import), not from here.
 * Members get the same defaults when they join (lib/accounts.ts).
 */
import { PrismaClient } from "@prisma/client";

import { scopeClient } from "../src/lib/db-scope";
import { DEFAULT_BOARDS, seedDefaults } from "../src/lib/defaults";

const raw = new PrismaClient();

async function main() {
  await raw.user.upsert({ where: { id: "owner" }, update: {}, create: { id: "owner", username: "owner", name: "Owner", role: "owner" } });
  await seedDefaults(scopeClient(raw, "owner"));
  console.log("Seeded boards:", DEFAULT_BOARDS.map((b) => b.slug).join(", "));
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => raw.$disconnect());

import { exportMine } from "@/lib/accounts";
import { getUser } from "@/lib/auth";

/** GET /api/account/export — everything you have here, as a JSON file. Your own data only. */
export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  const data = await exportMine(user.id);
  const name = `${(process.env.APP_NAME || "HQ").replace(/\W+/g, "-").toLowerCase()}-${user.username}-${new Date().toISOString().slice(0, 10)}.json`;
  return new Response(JSON.stringify(data, null, 2), {
    headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" },
  });
}

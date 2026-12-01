import crypto from "node:crypto";
import { cookies } from "next/headers";

import { isSignedIn } from "@/lib/auth";
import { connect } from "@/lib/gcal";

/** GET /api/calendar/callback — Google sends you back here after "Allow". */
export const dynamic = "force-dynamic";

const back = (q: string) => {
  const base = (process.env.APP_URL ?? "").replace(/\/$/, "");
  return Response.redirect(`${base}/settings?${q}#calendar`, 302);
};

export async function GET(req: Request) {
  if (!(await isSignedIn())) return new Response("Unauthorized", { status: 401 });
  const url = new URL(req.url);
  const jar = await cookies();
  const expected = jar.get("hq_gcal_state")?.value ?? "";
  jar.delete({ name: "hq_gcal_state", path: "/api/calendar" });
  const got = url.searchParams.get("state") ?? "";
  if (!expected || got.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(got), Buffer.from(expected))) return back("gcal=error&msg=" + encodeURIComponent("Sign-in expired. Try again."));
  if (url.searchParams.get("error")) return back("gcal=error&msg=" + encodeURIComponent("Google sign-in was cancelled."));
  try {
    const email = await connect(url.searchParams.get("code") ?? "");
    return back("gcal=ok&msg=" + encodeURIComponent(`Connected ${email}`));
  } catch (e) {
    return back("gcal=error&msg=" + encodeURIComponent(e instanceof Error ? e.message : "Couldn't connect"));
  }
}

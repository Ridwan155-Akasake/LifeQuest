import { cookies } from "next/headers";

import { isSignedIn } from "@/lib/auth";
import { authUrl, gcalFor, newState } from "@/lib/gcal";

/** GET /api/calendar/connect — start "Connect Google account" (owner only). */
export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await isSignedIn())) return new Response("Unauthorized", { status: 401 });
  if (!(await gcalFor())) return new Response("Google Calendar isn't set up on the server (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET).", { status: 503 });
  const state = newState();
  (await cookies()).set("hq_gcal_state", state, { path: "/api/calendar", maxAge: 600, httpOnly: true, sameSite: "lax", secure: process.env.COOKIE_SECURE !== "false" });
  return Response.redirect(authUrl(state), 302);
}

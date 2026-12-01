import { readFile, stat } from "node:fs/promises";
import path from "node:path";

import { isSignedIn } from "@/lib/auth";

/**
 * GET /api/app/android — download the HQ Android app (owner only). The APK is copied to the
 * server's ./data/downloads/hq.apk (mounted at /app/downloads); see android/README.md.
 */
export const dynamic = "force-dynamic";

const APK = path.join(process.env.DOWNLOAD_DIR || "/app/downloads", "hq.apk");

export async function GET() {
  if (!(await isSignedIn())) return new Response("Unauthorized", { status: 401 });
  try {
    const s = await stat(APK);
    return new Response(new Uint8Array(await readFile(APK)), {
      headers: {
        "content-type": "application/vnd.android.package-archive",
        "content-disposition": 'attachment; filename="hq.apk"',
        "content-length": String(s.size),
        "cache-control": "no-store",
      },
    });
  } catch {
    return new Response("The Android app hasn't been uploaded to the server yet.", { status: 404 });
  }
}

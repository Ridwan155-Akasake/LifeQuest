import { isSignedIn } from "@/lib/auth";
import { deleteAttachment, readAttachment } from "@/lib/files";

/** GET /api/files/<id> — an attachment, owner only. DELETE removes it. */
export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isSignedIn())) return new Response("Unauthorized", { status: 401 });
  const f = await readAttachment((await params).id);
  if (!f) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(f.bytes), {
    headers: { "content-type": f.a.mime, "content-length": String(f.bytes.length), "cache-control": "private, max-age=31536000, immutable", "x-content-type-options": "nosniff" },
  });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isSignedIn())) return new Response("Unauthorized", { status: 401 });
  await deleteAttachment((await params).id).catch(() => {});
  return Response.json({ ok: true });
}

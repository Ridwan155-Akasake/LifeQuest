import { Clipboard } from "@/components/clipboard/clipboard";
import { listClips } from "@/lib/clips";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Clipboard" };

/** Shared clipboard: paste on one device, copy on the other. */
export default async function ClipboardPage() {
  await requireUser(); // redirect before any data is read
  const clips = await listClips();
  return (
    <div className="mx-auto mt-4 max-w-3xl">
      <p className="font-mono text-[11px] uppercase tracking-widest text-fg-faint">Phone ⇄ PC</p>
      <h1 className="mt-1 font-display text-4xl font-extrabold">Clipboard</h1>
      <p className="mt-1 text-sm text-fg-muted">Paste here on one device, copy it on the other. Updates by itself while open.</p>
      <Clipboard clips={clips.map((c) => ({ id: c.id, text: c.text, pinned: c.pinned, at: c.createdAt.toISOString() }))} />
    </div>
  );
}

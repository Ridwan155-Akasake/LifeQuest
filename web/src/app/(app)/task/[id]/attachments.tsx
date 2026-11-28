"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";

/** Photos on a task: tap to open full size, add more, remove. */
export function Attachments({ taskId, items }: { taskId: string; items: { id: string; name: string | null }[] }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [err, setErr] = useState("");
  const [confirm, setConfirm] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const add = (file: File) =>
    start(async () => {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("taskId", taskId);
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      if (!res.ok) setErr(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "Upload failed");
      else {
        setErr("");
        router.refresh();
      }
    });
  const remove = (id: string) =>
    start(async () => {
      await fetch(`/api/files/${id}`, { method: "DELETE" });
      setConfirm(null);
      router.refresh();
    });

  return (
    <section className="mt-8" aria-busy={pending}>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-semibold">Photos {items.length > 0 && <span className="font-mono text-[11px] font-normal text-fg-faint">{items.length}</span>}</h2>
        <button type="button" onClick={() => input.current?.click()} disabled={pending} className="rounded-btn border border-line-strong px-3 py-1.5 text-sm hover:border-accent disabled:opacity-50">
          {pending ? "Uploading…" : "+ Add photo"}
        </button>
        <input
          ref={input}
          type="file"
          accept="image/*"
          className="hidden"
          aria-hidden
          tabIndex={-1}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) add(f);
          }}
        />
      </div>
      {items.length > 0 && (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {items.map((a) => (
            <li key={a.id} className="relative overflow-hidden rounded-btn border border-line">
              <a href={`/api/files/${a.id}`} target="_blank" rel="noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element -- private, owner-only file route */}
                <img src={`/api/files/${a.id}`} alt={a.name ?? "Task photo"} className="aspect-square w-full object-cover" loading="lazy" />
              </a>
              {confirm === a.id ? (
                <span className="absolute inset-x-1 bottom-1 flex gap-1">
                  <button type="button" onClick={() => remove(a.id)} className="flex-1 rounded bg-stop py-1 text-xs font-semibold text-ink">
                    Remove
                  </button>
                  <button type="button" onClick={() => setConfirm(null)} className="flex-1 rounded bg-base/80 py-1 text-xs">
                    Keep
                  </button>
                </span>
              ) : (
                <button type="button" onClick={() => setConfirm(a.id)} aria-label="Remove photo" className="absolute top-1 right-1 grid h-7 w-7 place-items-center rounded-full bg-base/80 text-sm">
                  ✕
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {err && <p className="mt-2 text-sm text-stop">{err}</p>}
    </section>
  );
}

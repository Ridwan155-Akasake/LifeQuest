"use client";

import { useState, useTransition } from "react";

import { importArcnirAction, saveArcnirAction } from "@/lib/actions";
import { cn } from "@/lib/cn";

/** "Import from ARCNIR" — on the Plan page and in Settings. */
export function ArcnirImportButton({ compact }: { compact?: boolean }) {
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await importArcnirAction();
            setMsg(r.ok ? { text: `Imported: ${r.data!.created} new, ${r.data!.updated} updated, ${r.data!.closed} closed (${r.data!.total} on ARCNIR)`, ok: true } : { text: r.error, ok: false });
          })
        }
        className={cn("flex items-center gap-2 rounded-btn border border-sp-sky/50 font-semibold text-sp-sky transition hover:bg-sp-sky/10 disabled:opacity-50", compact ? "px-3 py-1.5 text-xs" : "px-4 py-2 text-sm")}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden className={pending ? "animate-spin" : ""}>
          <path d="M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5" />
        </svg>
        {pending ? "Importing…" : "Import from ARCNIR"}
      </button>
      {msg && (
        <span role="status" className={cn("text-xs", msg.ok ? "text-live" : "text-stop")}>
          {msg.text}
        </span>
      )}
    </div>
  );
}

/** Settings → ARCNIR: connection status, who you are on ARCNIR, hourly auto-import. */
export function ArcnirSettings({ connected, users, userId, auto, last, lastResult }: { connected: boolean; users: { id: string; name: string }[]; userId: string | null; auto: boolean; last: string; lastResult: string | null }) {
  const [pending, start] = useTransition();
  if (!connected) {
    return (
      <div className="flex flex-col gap-3 text-sm text-fg-muted">
        <p>
          <span className="text-fg-faint">● Not connected.</span> HQ needs a read-only login to the ARCNIR website’s database. One-time setup on the server; see <code className="rounded bg-surface-2 px-1">deploy/arcnir-import.md</code> in the HQ repo.
        </p>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4" aria-busy={pending}>
      <p className="text-sm">
        <span className="text-live">● Connected</span>
        <span className="text-fg-muted">
          {" "}
          (read-only) · last import {last}
          {lastResult ? ` · ${lastResult}` : ""}
        </span>
      </p>
      <label className="flex flex-col gap-1 text-sm sm:w-72">
        <span className="font-mono text-[10px] tracking-wider text-fg-faint uppercase">I am, on ARCNIR</span>
        <select defaultValue={userId ?? ""} onChange={(e) => start(async () => void (await saveArcnirAction({ userId: e.target.value })))} className="h-9 rounded-btn border border-line-strong bg-base-2 px-2.5 outline-none focus:border-accent">
          {!userId && <option value="">Pick yourself…</option>}
          {users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </select>
      </label>
      <label className="flex items-center gap-3 text-sm">
        <input type="checkbox" defaultChecked={auto} onChange={(e) => start(async () => void (await saveArcnirAction({ auto: e.target.checked })))} className="h-4 w-4 accent-[var(--color-accent)]" />
        Import automatically every hour
      </label>
      <ArcnirImportButton />
      <p className="text-xs text-fg-faint">Brings in open tasks assigned to you (and their subtasks as steps) into Work. Finishing a task in HQ doesn’t change ARCNIR; finishing it on ARCNIR closes it here.</p>
    </div>
  );
}

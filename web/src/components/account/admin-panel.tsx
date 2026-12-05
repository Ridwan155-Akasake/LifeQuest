"use client";

import { useState, useTransition } from "react";

import { createInviteAction, deleteMemberAction, revokeInviteAction, setDisabledAction } from "@/lib/account-actions";
import { cn } from "@/lib/cn";

type Member = { id: string; username: string; name: string; role: string; tasks: number; joined: string; lastSeen: string | null; disabled: boolean };
type Invite = { id: string; kind: string; note: string | null; userId: string | null; expires: string };

const day = (iso: string) => new Date(iso).toLocaleDateString([], { month: "short", day: "numeric" });
const ago = (iso: string | null) => {
  if (!iso) return "never";
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  return m < 60 ? `${Math.max(1, m)} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : day(iso);
};

function LinkBox({ link, onClose }: { link: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col gap-2 rounded-card border border-live/50 bg-live/5 p-4">
      <p className="text-sm font-semibold text-live">Link ready — it’s shown only now. Send it privately (WhatsApp, Signal, in person).</p>
      <code className="rounded-btn bg-base px-3 py-2 text-xs break-all">{link}</code>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={async () => {
            await navigator.clipboard.writeText(link).catch(() => {});
            setCopied(true);
          }}
          className="rounded-btn bg-accent px-4 py-1.5 text-sm font-semibold text-ink"
        >
          {copied ? "✓ Copied" : "Copy link"}
        </button>
        <button type="button" onClick={onClose} className="rounded-btn px-3 py-1.5 text-sm text-fg-muted hover:text-fg">
          Done
        </button>
      </div>
    </div>
  );
}

export function AdminPanel({ members, invites }: { members: Member[]; invites: Invite[] }) {
  const [note, setNote] = useState("");
  const [days, setDays] = useState(7);
  const [link, setLink] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();

  const invite = (input: { kind: "join" | "reset"; note?: string; userId?: string; days?: number }) =>
    start(async () => {
      const res = await createInviteAction(input);
      if (!res.ok) return setErr(res.error);
      setErr("");
      setLink(res.data!.link);
      setNote("");
    });

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      const res = await fn();
      setErr(res.ok ? "" : (res.error ?? "Failed"));
    });

  return (
    <div className="flex flex-col gap-6" aria-busy={pending}>
      <section className="rounded-card border border-line p-5">
        <h2 className="text-lg font-semibold">Invite someone</h2>
        <form
          className="mt-3 flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            invite({ kind: "join", note: note.trim() || undefined, days });
          }}
        >
          <label className="flex flex-1 flex-col gap-1">
            <span className="font-mono text-[10px] uppercase tracking-wider text-fg-muted">Who is it for</span>
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={80} placeholder="e.g. Rakib" className="h-10 rounded-btn border border-line-strong bg-base-2 px-3 text-sm outline-none focus:border-accent" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-mono text-[10px] uppercase tracking-wider text-fg-muted">Valid for</span>
            <select value={days} onChange={(e) => setDays(Number(e.target.value))} className="h-10 rounded-btn border border-line-strong bg-base-2 px-2 text-sm">
              {[1, 3, 7, 14, 30].map((d) => (
                <option key={d} value={d}>
                  {d} day{d > 1 ? "s" : ""}
                </option>
              ))}
            </select>
          </label>
          <button disabled={pending} className="h-10 rounded-btn bg-accent px-4 text-sm font-semibold text-ink disabled:opacity-50">
            Create invite link
          </button>
        </form>
        {link && (
          <div className="mt-4">
            <LinkBox link={link} onClose={() => setLink(null)} />
          </div>
        )}
        {err && <p className="mt-2 text-sm text-stop">{err}</p>}
      </section>

      {invites.length > 0 && (
        <section className="rounded-card border border-line p-5">
          <h2 className="text-lg font-semibold">Open links</h2>
          <ul className="mt-2 flex flex-col gap-1.5 text-sm">
            {invites.map((i) => (
              <li key={i.id} className="flex items-center gap-3">
                <span className={cn("rounded-full px-2 py-0.5 font-mono text-[10px]", i.kind === "join" ? "bg-info/15 text-info" : "bg-warn/15 text-warn")}>{i.kind}</span>
                <span className="min-w-0 flex-1 truncate">{i.note ?? members.find((m) => m.id === i.userId)?.name ?? "—"}</span>
                <span className="font-mono text-[11px] text-fg-faint">until {day(i.expires)}</span>
                <button type="button" onClick={() => run(() => revokeInviteAction(i.id))} className="text-xs text-stop/80 hover:text-stop">
                  Cancel
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="rounded-card border border-line p-5">
        <h2 className="text-lg font-semibold">People · {members.length}</h2>
        <ul className="mt-3 flex flex-col divide-y divide-line">
          {members.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
              <span className="min-w-0 flex-1">
                <span className={cn("font-semibold", m.disabled && "text-fg-faint line-through")}>{m.name}</span>{" "}
                <span className="font-mono text-xs text-fg-muted">@{m.username}</span>
                {m.role === "owner" && <span className="ml-2 rounded-full bg-accent/15 px-2 py-0.5 font-mono text-[10px] text-accent">owner</span>}
                {m.disabled && <span className="ml-2 rounded-full bg-stop/15 px-2 py-0.5 font-mono text-[10px] text-stop">disabled</span>}
                <span className="block text-xs text-fg-faint">
                  {m.tasks} tasks · joined {day(m.joined)} · seen {ago(m.lastSeen)}
                </span>
              </span>
              {m.role !== "owner" && (
                <span className="flex gap-3 text-xs">
                  <button type="button" onClick={() => invite({ kind: "reset", userId: m.id, days: 3 })} className="text-fg-muted hover:text-fg">
                    Reset link
                  </button>
                  <button type="button" onClick={() => run(() => setDisabledAction(m.id, !m.disabled))} className="text-fg-muted hover:text-fg">
                    {m.disabled ? "Enable" : "Disable"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const typed = prompt(`Delete ${m.name} and ALL their data? This can't be undone.\nType their username (${m.username}) to confirm:`);
                      if (typed) run(() => deleteMemberAction(m.id, typed));
                    }}
                    className="text-stop/80 hover:text-stop"
                  >
                    Delete
                  </button>
                </span>
              )}
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-fg-faint">You can’t see anyone’s tasks from here — only counts. Disable signs them out everywhere; Delete removes the account and everything in it.</p>
      </section>
    </div>
  );
}

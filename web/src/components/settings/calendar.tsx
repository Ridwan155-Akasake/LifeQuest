"use client";

import { useState, useTransition } from "react";

import { disconnectCalendarAction, setCalendarShownAction, setWriteCalendarAction, syncCalendarsNowAction } from "@/lib/actions";
import { cn } from "@/lib/cn";

type Cal = { id: string; summary: string; color: string | null; selected: boolean; primary?: boolean; canWrite?: boolean };
type Account = { id: string; email: string; calendars: Cal[]; writeCalendarId: string | null; synced: string; lastError: string | null };

/** Settings → Google Calendar: connect accounts, pick calendars to show, pick where HQ writes. */
export function CalendarSettings({ configured, accounts, flash }: { configured: boolean; accounts: Account[]; flash: { ok: boolean; msg: string } | null }) {
  const [msg, setMsg] = useState(flash);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const act = (fn: () => Promise<{ ok: boolean; error?: string }>, ok?: string) =>
    start(async () => {
      const r = await fn();
      setMsg(r.ok ? (ok ? { ok: true, msg: ok } : null) : { ok: false, msg: r.error ?? "Something went wrong" });
    });

  if (!configured) {
    return (
      <p className="text-sm text-fg-muted">
        <span className="text-fg-faint">● Not set up.</span> Needs a free Google sign-in setup on the server first; see <code className="rounded bg-surface-2 px-1">deploy/google-calendar.md</code>.
      </p>
    );
  }
  const writer = accounts.find((a) => a.writeCalendarId);
  return (
    <div className="flex flex-col gap-5" aria-busy={pending}>
      {msg && <p className={cn("text-sm", msg.ok ? "text-live" : "text-stop")}>{msg.msg}</p>}
      {accounts.length === 0 && <p className="text-sm text-fg-muted">Connect your Google accounts. Their events show in HQ, and tasks with a time show up in your Google Calendar.</p>}
      {accounts.map((a) => (
        <div key={a.id} className="rounded-btn border border-line bg-base-2 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <p className="min-w-0 flex-1 truncate font-semibold">{a.email}</p>
            <span className="font-mono text-[11px] text-fg-faint">synced {a.synced}</span>
            {confirm === a.id ? (
              <span className="flex items-center gap-2 text-sm">
                Disconnect?
                <button type="button" onClick={() => act(() => disconnectCalendarAction(a.id), "Disconnected.")} className="rounded-btn bg-stop px-2 py-0.5 font-semibold text-ink">
                  Yes
                </button>
                <button type="button" onClick={() => setConfirm(null)} className="text-fg-faint">
                  No
                </button>
              </span>
            ) : (
              <button type="button" onClick={() => setConfirm(a.id)} className="text-sm text-stop hover:underline">
                Disconnect
              </button>
            )}
          </div>
          {a.lastError && <p className="mt-1 text-xs text-stop">Last sync problem: {a.lastError}</p>}
          <p className="mt-3 mb-1 font-mono text-[10px] tracking-wider text-fg-faint uppercase">Show in HQ</p>
          <ul className="flex flex-col gap-1">
            {a.calendars.map((c) => (
              <li key={c.id}>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" defaultChecked={c.selected} onChange={(e) => act(() => setCalendarShownAction(a.id, c.id, e.target.checked))} className="h-4 w-4 accent-[var(--color-accent)]" />
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: c.color ?? "var(--color-fg-faint)" }} aria-hidden />
                  <span className="truncate">{c.summary}</span>
                  {c.primary && <span className="font-mono text-[10px] text-fg-faint">main</span>}
                </label>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {accounts.length > 0 && (
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-mono text-[10px] tracking-wider text-fg-faint uppercase">Put HQ’s timed tasks in</span>
          <select
            value={writer ? `${writer.id}|${writer.writeCalendarId}` : ""}
            onChange={(e) => {
              const [aid, cid] = e.target.value.split("|");
              if (aid && cid) act(() => setWriteCalendarAction(aid, cid), "Saved. Events move over within a minute.");
            }}
            className="h-9 rounded-btn border border-line-strong bg-base-2 px-2.5 outline-none focus:border-accent sm:w-96"
          >
            {!writer && <option value="">Choose a calendar…</option>}
            {accounts.flatMap((a) =>
              a.calendars
                .filter((c) => c.canWrite)
                .map((c) => (
                  <option key={`${a.id}|${c.id}`} value={`${a.id}|${c.id}`}>
                    {a.email} · {c.summary}
                  </option>
                )),
            )}
          </select>
          <span className="text-xs text-fg-faint">Any task with a date and a time becomes an event there (no Google reminder, so you don’t get pinged twice). Finished tasks get a ✓.</span>
        </label>
      )}
      <div className="flex flex-wrap gap-2">
        <a href="/api/calendar/connect" className="rounded-btn bg-accent px-4 py-2 text-sm font-semibold text-ink">
          {accounts.length ? "+ Connect another Google account" : "Connect Google account"}
        </a>
        {accounts.length > 0 && (
          <button type="button" disabled={pending} onClick={() => act(syncCalendarsNowAction, "Synced.")} className="rounded-btn border border-line-strong px-4 py-2 text-sm hover:border-accent">
            {pending ? "Syncing…" : "Sync now"}
          </button>
        )}
      </div>
    </div>
  );
}

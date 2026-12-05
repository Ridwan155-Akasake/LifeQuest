"use client";

import { useActionState, useState, useTransition } from "react";

import { changePasswordAction, renameAction, signOutEverywhereAction } from "@/lib/account-actions";
import type { Result } from "@/lib/domain";

const field = "h-10 rounded-btn border border-line-strong bg-base-2 px-3 text-sm outline-none focus:border-accent";

/** Settings → Account: name, password, sign out everywhere, export. */
export function AccountSettings({ name, username, owner }: { name: string; username: string; owner: boolean }) {
  const [n, setN] = useState(name);
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const [pw, pwAction, pwPending] = useActionState<Result | undefined, FormData>(changePasswordAction, undefined);

  return (
    <div className="flex flex-col gap-5" aria-busy={pending}>
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-1 flex-col gap-1">
          <span className="font-mono text-[10px] uppercase tracking-wider text-fg-muted">Name</span>
          <input value={n} onChange={(e) => setN(e.target.value)} maxLength={60} className={field} />
        </label>
        <button type="button" disabled={pending || !n.trim() || n === name} onClick={() => start(async () => setMsg((await renameAction(n)).ok ? "Name saved" : "Couldn't save"))} className="h-10 rounded-btn border border-line-strong px-4 text-sm hover:border-accent disabled:opacity-40">
          Save
        </button>
      </div>
      <p className="-mt-3 text-xs text-fg-faint">Sign in as <code>{owner ? "(blank) or owner" : username}</code>.</p>

      {owner ? (
        <p className="text-sm text-fg-muted">Your password is the owner password in the server’s <code>.env</code> (change it with <code>npm run hash-password</code> on the server).</p>
      ) : (
        <form action={pwAction} className="flex flex-col gap-2">
          <span className="font-semibold">Change password</span>
          <input name="current" type="password" autoComplete="current-password" placeholder="Current password" required className={field} />
          <input name="password" type="password" autoComplete="new-password" minLength={10} placeholder="New password (10+ characters)" required className={field} />
          <input name="again" type="password" autoComplete="new-password" minLength={10} placeholder="New password again" required className={field} />
          {pw && <p className={pw.ok ? "text-sm text-live" : "text-sm text-stop"}>{pw.ok ? "Password changed. Your other devices are signed out." : pw.error}</p>}
          <button disabled={pwPending} className="self-start rounded-btn bg-accent px-4 py-2 text-sm font-semibold text-ink disabled:opacity-50">
            {pwPending ? "Saving…" : "Change password"}
          </button>
        </form>
      )}

      <div className="flex flex-wrap gap-2">
        <a href="/api/account/export" className="rounded-btn border border-line-strong px-4 py-2 text-sm hover:border-accent">
          ⬇ Download all my data (JSON)
        </a>
        <button
          type="button"
          onClick={() => confirm("Sign out on every other phone and computer?") && start(async () => setMsg((await signOutEverywhereAction()).ok ? "Other devices are signed out." : "Failed"))}
          className="rounded-btn border border-line-strong px-4 py-2 text-sm hover:border-accent"
        >
          Sign out everywhere else
        </button>
        <a href="/privacy" className="rounded-btn px-4 py-2 text-sm text-fg-muted hover:text-fg">
          Privacy
        </a>
      </div>
      {msg && <p className="font-mono text-[11px] text-live">{msg}</p>}
    </div>
  );
}

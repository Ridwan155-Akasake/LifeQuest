"use client";

import { useActionState } from "react";

import { joinAction, resetAction } from "@/lib/account-actions";
import type { Result } from "@/lib/domain";

const field = "h-11 rounded-btn border border-line-strong bg-base px-3 text-fg outline-none transition-all placeholder:text-fg-faint focus:border-accent focus:text-[17px]";
const label = "font-mono text-[11px] uppercase tracking-wider text-fg-muted";

function Field({ name, title, hint, ...rest }: { name: string; title: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="flex flex-col gap-1">
      <span className={label}>{title}</span>
      <input name={name} className={field} {...rest} />
      {hint && <span className="text-xs text-fg-faint">{hint}</span>}
    </label>
  );
}

/** /join/<token>: pick a username, a display name and your own password. */
export function JoinForm({ token, suggested }: { token: string; suggested: string }) {
  const [state, action, pending] = useActionState<Result | undefined, FormData>(joinAction.bind(null, token), undefined);
  return (
    <form action={action} className="mt-6 flex flex-col gap-3">
      <Field name="name" title="Your name" defaultValue={suggested} maxLength={60} autoComplete="name" required />
      <Field name="username" title="Username (to sign in)" hint="Lowercase letters, numbers, dots or dashes." autoCapitalize="none" spellCheck={false} autoComplete="username" pattern="[a-zA-Z0-9][a-zA-Z0-9._-]{1,29}" maxLength={30} required />
      <Field name="password" title="Password" type="password" autoComplete="new-password" minLength={10} hint="At least 10 characters. Nobody else ever sees it — not even the admin." required />
      <Field name="again" title="Password again" type="password" autoComplete="new-password" minLength={10} required />
      {state && !state.ok && (
        <p role="alert" className="text-sm text-stop">
          {state.error}
        </p>
      )}
      <button disabled={pending} className="mt-1 h-11 rounded-btn bg-accent font-semibold text-ink transition hover:opacity-90 disabled:opacity-60">
        {pending ? "Creating your account…" : "Create my account"}
      </button>
    </form>
  );
}

/** /reset/<token>: set a new password. */
export function ResetForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState<Result | undefined, FormData>(resetAction.bind(null, token), undefined);
  return (
    <form action={action} className="mt-6 flex flex-col gap-3">
      <Field name="password" title="New password" type="password" autoComplete="new-password" minLength={10} hint="At least 10 characters." required />
      <Field name="again" title="New password again" type="password" autoComplete="new-password" minLength={10} required />
      {state && !state.ok && (
        <p role="alert" className="text-sm text-stop">
          {state.error}
        </p>
      )}
      <button disabled={pending} className="mt-1 h-11 rounded-btn bg-accent font-semibold text-ink transition hover:opacity-90 disabled:opacity-60">
        {pending ? "Saving…" : "Set password and sign in"}
      </button>
    </form>
  );
}

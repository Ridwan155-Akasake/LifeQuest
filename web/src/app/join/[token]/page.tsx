import Link from "next/link";

import { JoinForm } from "@/components/account/account-forms";
import { AuthCard, appName } from "@/components/account/auth-card";
import { findInvite } from "@/lib/accounts";

export const dynamic = "force-dynamic";
export const metadata = { title: "Join", robots: { index: false } };

/** Public: an invite link. Valid → create your account; otherwise say why. */
export default async function JoinPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const invite = await findInvite(token, "join");
  if (!invite) {
    return (
      <AuthCard kicker={appName()} title="This link doesn't work" sub="It has expired or was already used. Ask the person who invited you for a new one.">
        <Link href="/login" className="mt-6 block text-center text-sm text-accent underline">
          I already have an account
        </Link>
      </AuthCard>
    );
  }
  return (
    <AuthCard
      kicker={`${appName()} · invite`}
      title={invite.note ? `Welcome, ${invite.note}` : "You're invited"}
      sub={
        <>
          A to-do app built for brains that wander: one thing at a time, reminders that don’t give up, and small wins that add up. Create your account below. Your tasks are yours: other people on {appName()} can’t see them.
          <span className="mt-1 block text-xs text-fg-faint">Link valid until {invite.expiresAt.toLocaleDateString([], { month: "short", day: "numeric" })}.</span>
        </>
      }
    >
      <JoinForm token={token} suggested={invite.note ?? ""} />
    </AuthCard>
  );
}

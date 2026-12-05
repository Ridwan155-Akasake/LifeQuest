import Link from "next/link";

import { ResetForm } from "@/components/account/account-forms";
import { AuthCard, appName } from "@/components/account/auth-card";
import { findInvite } from "@/lib/accounts";

export const dynamic = "force-dynamic";
export const metadata = { title: "New password", robots: { index: false } };

/** Public: a password reset link made by the admin. */
export default async function ResetPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const invite = await findInvite(token, "reset");
  if (!invite) {
    return (
      <AuthCard kicker={appName()} title="This link doesn't work" sub="It has expired or was already used. Ask for a new one.">
        <Link href="/login" className="mt-6 block text-center text-sm text-accent underline">
          Back to sign in
        </Link>
      </AuthCard>
    );
  }
  return (
    <AuthCard kicker={appName()} title="Set a new password" sub="This signs you out on your other devices.">
      <ResetForm token={token} />
    </AuthCard>
  );
}

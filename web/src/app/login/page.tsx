import { redirect } from "next/navigation";

import { AuthCard, appName } from "@/components/account/auth-card";
import { isSignedIn } from "@/lib/auth";
import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in" };

export default async function LoginPage() {
  if (await isSignedIn()) redirect("/");
  return (
    <AuthCard kicker={appName()} title="Welcome back" sub="Your quests are waiting.">
      <LoginForm />
    </AuthCard>
  );
}

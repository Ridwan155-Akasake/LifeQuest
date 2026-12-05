import Link from "next/link";

export const appName = () => process.env.APP_NAME || "HQ";

/** The centered card used by sign in, join and reset. */
export function AuthCard({ kicker, title, sub, children }: { kicker: string; title: string; sub?: React.ReactNode; children: React.ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="w-full max-w-sm rounded-card border border-line bg-surface p-6">
        <p className="font-mono text-xs uppercase tracking-widest text-accent">{kicker}</p>
        <h1 className="mt-2 text-2xl font-semibold">{title}</h1>
        {sub && <div className="mt-1 text-sm text-fg-muted">{sub}</div>}
        {children}
        <p className="mt-6 text-center text-xs text-fg-faint">
          <Link href="/privacy" className="hover:text-fg">
            Privacy
          </Link>
        </p>
      </div>
    </main>
  );
}

"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

/** Shown once after /join (…/?welcome=1): three things to do first. */
export function Welcome({ name }: { name: string }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("welcome") === "1") {
      setShow(true);
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, []);
  if (!show) return null;
  return (
    <section className="rounded-card border border-accent/40 bg-accent/10 p-4">
      <div className="flex items-start justify-between gap-3">
        <h2 className="font-display text-xl font-extrabold">Welcome, {name} 👋</h2>
        <button type="button" onClick={() => setShow(false)} aria-label="Close" className="text-fg-muted hover:text-fg">
          ✕
        </button>
      </div>
      <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm">
        <li>
          Type your first task in the box above — try <code>call mom tomorrow 6pm</code> or <code>gym ~1h @high</code>.
        </li>
        <li>
          Turn on reminders: <Link href="/settings" className="text-accent underline">Settings → Notifications</Link> (and the Android app there, for alarms and widgets).
        </li>
        <li>
          Optional: connect <Link href="/settings#telegram" className="text-accent underline">your own Telegram bot</Link> for ✅ receipts and backup reminders.
        </li>
      </ol>
      <p className="mt-2 text-xs text-fg-muted">Your tasks are yours alone — nobody else here can see them.</p>
    </section>
  );
}

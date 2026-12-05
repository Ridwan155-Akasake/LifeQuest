"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

import { renameDeviceAction, signOutDeviceAction, upgradeSessionAction } from "@/lib/account-actions";

export type DeviceRow = {
  id: string;
  name: string;
  kind: "phone" | "tablet" | "computer" | "app";
  label: string | null;
  country: string | null;
  since: string;
  active: string;
  current: boolean;
};

const ICON: Record<DeviceRow["kind"], string> = { phone: "📱", tablet: "📱", computer: "💻", app: "📲" };

/** Settings → Account: every device signed in to this account; sign any other one out. */
export function DeviceList({ devices }: { devices: DeviceRow[] }) {
  const [pending, start] = useTransition();
  const [editing, setEditing] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [msg, setMsg] = useState("");

  const rename = (id: string) =>
    start(async () => {
      const r = await renameDeviceAction(id, text);
      setMsg(r.ok ? "Saved" : r.error);
      if (r.ok) setEditing(null);
    });

  return (
    <div className="flex flex-col gap-2" aria-busy={pending}>
      <span className="font-semibold">Signed in on</span>
      <ul className="flex flex-col divide-y divide-line rounded-card border border-line">
        {devices.map((d) => (
          <li key={d.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5">
            <span aria-hidden className="text-lg">
              {ICON[d.kind]}
            </span>
            <div className="min-w-0 flex-1">
              {editing === d.id ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    rename(d.id);
                  }}
                  className="flex gap-2"
                >
                  <input autoFocus value={text} onChange={(e) => setText(e.target.value)} maxLength={40} placeholder={d.name} aria-label="Device name" className="h-8 min-w-0 flex-1 rounded-btn border border-line-strong bg-base-2 px-2 text-sm outline-none focus:border-accent" />
                  <button className="rounded-btn border border-line-strong px-2 text-xs hover:border-accent">Save</button>
                  <button type="button" onClick={() => setEditing(null)} className="text-xs text-fg-faint hover:text-fg">
                    Cancel
                  </button>
                </form>
              ) : (
                <p className="truncate text-sm">
                  <b className="text-fg">{d.label || d.name}</b>
                  {d.label && <span className="text-fg-faint"> · {d.name}</span>}
                  {d.current && <span className="ml-2 rounded-full bg-live/15 px-2 py-0.5 font-mono text-[10px] text-live">this device</span>}
                </p>
              )}
              <p className="font-mono text-[11px] text-fg-faint">
                {d.current ? "active now" : `active ${d.active}`} · signed in {d.since}
                {d.country ? ` · ${d.country}` : ""}
              </p>
            </div>
            {editing !== d.id && (
              <div className="flex gap-3 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setText(d.label ?? "");
                    setEditing(d.id);
                  }}
                  className="text-fg-muted hover:text-fg"
                >
                  Rename
                </button>
                {!d.current && (
                  <button
                    type="button"
                    onClick={() =>
                      confirm(`Sign out “${d.label || d.name}”?`) &&
                      start(async () => {
                        const r = await signOutDeviceAction(d.id);
                        setMsg(r.ok ? "Signed out." : r.error);
                      })
                    }
                    className="text-stop hover:underline"
                  >
                    Sign out
                  </button>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
      <p className="text-xs text-fg-faint">Don’t recognise one? Sign it out, then change your password.</p>
      {msg && <p className="font-mono text-[11px] text-live">{msg}</p>}
    </div>
  );
}

/** Older sign-ins (before the device list) quietly get a device entry on their next visit. */
export function SessionUpgrade() {
  const done = useRef(false);
  const router = useRouter();
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    void upgradeSessionAction().then((r) => r.ok && router.refresh());
  }, [router]);
  return null;
}

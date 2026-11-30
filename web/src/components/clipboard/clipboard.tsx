"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

import { addClipAction, deleteClipAction, pinClipAction } from "@/lib/actions";
import { cn } from "@/lib/cn";

type Clip = { id: string; text: string; pinned: boolean; at: string };

const ago = (iso: string) => {
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString([], { month: "short", day: "numeric" });
};
const isLink = (t: string) => /^https?:\/\/\S+$/.test(t.trim());

/**
 * Paste box + list. Polls every 5 s while the page is visible, and refreshes as soon as you
 * come back to the tab/app, so the other device's paste shows up without reloading.
 */
export function Clipboard({ clips }: { clips: Clip[] }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    const tick = () => document.visibilityState === "visible" && router.refresh();
    const id = setInterval(tick, 5000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [router]);

  const save = (t: string) =>
    start(async () => {
      const res = await addClipAction(t);
      setErr(res.ok ? "" : res.error);
      if (res.ok) setText("");
    });

  const copy = async (c: Clip) => {
    try {
      await navigator.clipboard.writeText(c.text);
    } catch {
      // Older WebViews: fall back to a hidden textarea.
      const ta = document.createElement("textarea");
      ta.value = c.text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    setCopied(c.id);
    setTimeout(() => setCopied((x) => (x === c.id ? null : x)), 1500);
  };

  const pasteFromDevice = async () => {
    try {
      const t = await navigator.clipboard.readText();
      if (t.trim()) save(t);
    } catch {
      setErr("Your browser blocked reading the clipboard — paste into the box instead (Ctrl+V / long-press).");
    }
  };

  return (
    <div className="mt-6 flex flex-col gap-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) save(text);
        }}
        className="flex flex-col gap-2 rounded-card border border-line-strong bg-base-2 p-3 transition-all duration-200 focus-within:border-accent focus-within:shadow-[0_0_0_4px_rgba(255,181,71,0.14)]"
      >
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && text.trim()) {
              e.preventDefault();
              save(text);
            }
          }}
          rows={3}
          maxLength={20000}
          placeholder="Paste text, a link, a code… (Ctrl+Enter to save)"
          aria-label="Text to share"
          className="w-full resize-y bg-transparent text-sm transition-all duration-200 outline-none placeholder:text-fg-faint focus:text-[17px]"
        />
        <div className="flex flex-wrap gap-2">
          <button disabled={pending || !text.trim()} className="rounded-btn bg-accent px-4 py-1.5 text-sm font-semibold text-ink disabled:opacity-40">
            {pending ? "…" : "Save"}
          </button>
          <button type="button" onClick={pasteFromDevice} disabled={pending} className="rounded-btn border border-line-strong px-4 py-1.5 text-sm hover:border-accent">
            📋 Save what I copied
          </button>
        </div>
        {err && <p className="text-sm text-stop">{err}</p>}
      </form>

      {clips.length === 0 && <p className="text-center text-sm text-fg-faint">Nothing here yet.</p>}
      <ul className="flex flex-col gap-2">
        {clips.map((c) => (
          <li key={c.id} className={cn("rounded-card border bg-base-2 p-3", c.pinned ? "border-accent/50" : "border-line")}>
            {isLink(c.text) ? (
              <a href={c.text.trim()} target="_blank" rel="noreferrer" className="break-all text-sm text-info underline">
                {c.text.trim()}
              </a>
            ) : (
              <pre className="max-h-60 overflow-auto font-sans text-sm break-words whitespace-pre-wrap">{c.text}</pre>
            )}
            <div className="mt-2 flex items-center gap-3 text-xs">
              <button type="button" onClick={() => copy(c)} className={cn("rounded-btn px-3 py-1 font-semibold", copied === c.id ? "bg-live text-ink" : "bg-accent/15 text-accent hover:bg-accent/25")}>
                {copied === c.id ? "✓ Copied" : "Copy"}
              </button>
              <button type="button" onClick={() => start(async () => void (await pinClipAction(c.id, !c.pinned)))} className="text-fg-muted hover:text-fg">
                {c.pinned ? "📌 Unpin" : "📌 Pin"}
              </button>
              <span className="font-mono text-[11px] text-fg-faint">{ago(c.at)}</span>
              <button type="button" onClick={() => start(async () => void (await deleteClipAction(c.id)))} className="ml-auto text-stop/80 hover:text-stop" aria-label="Delete clip">
                Delete
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

import { usePlay } from "@/components/play/play-provider";
import { addClipAction, quickCaptureAction } from "@/lib/actions";
import { parseCapture, type CapturePhrase } from "@/lib/capture";
import { cn } from "@/lib/cn";
import { localNow } from "@/lib/dates";

type Item = { id: string; title: string; kind: "task" | "habit"; reason: string; estimateMin: number | null; firstStep: string | null; steps: { id: string; title: string; done: boolean }[] };

/** The PC widget body. Refreshes every 30 s and whenever the window gets focus. */
export function MiniView({ queue, player, counts, clip, phrases }: { queue: Item[]; player: { level: number; streak: number; toNext: number }; counts: { overdue: number; today: number; inbox: number }; clip: { id: string; text: string } | null; phrases: CapturePhrase[] }) {
  const router = useRouter();
  const play = usePlay();
  const [text, setText] = useState("");
  const [flash, setFlash] = useState("");
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();
  const now = queue[0];

  useEffect(() => {
    const refresh = () => router.refresh();
    const id = setInterval(refresh, 30_000);
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(id);
      window.removeEventListener("focus", refresh);
    };
  }, [router]);

  const add = () => {
    const t = text.trim();
    if (!t) return;
    start(async () => {
      const res = await quickCaptureAction(t);
      if (!res.ok) return setFlash(res.error);
      setText("");
      setFlash(`✓ Added “${res.data?.title}”`);
      if (res.data?.startNow) play.start({ id: res.data.id, title: res.data.title, kind: "task", estimateMin: res.data.estimateMin });
      router.refresh();
    });
  };
  const preview = text.trim() ? parseCapture(text, localNow().date, localNow().minutes, phrases) : null;

  return (
    <div className="flex min-h-dvh flex-col gap-3 bg-base p-3 text-fg">
      <header className="flex items-center justify-between font-mono text-[11px] text-fg-muted">
        <span>
          HQ<span className="text-accent">.</span> · LV {player.level} · 🔥 {player.streak}
        </span>
        <span>
          {counts.overdue > 0 && <span className="text-stop">⚔ {counts.overdue} · </span>}
          {counts.today} today · {counts.inbox} inbox
        </span>
      </header>

      {now ? (
        <section className="rounded-card border border-line-strong bg-base-2 p-3">
          <p className="font-mono text-[10px] tracking-[0.15em] text-accent">NOW · {now.reason.toUpperCase()}</p>
          <h1 className="mt-1 font-display text-xl leading-tight font-extrabold">{now.title}</h1>
          {now.firstStep && <p className="mt-1 text-xs text-fg-muted">👣 {now.firstStep}</p>}
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={() => play.start({ id: now.id, title: now.title, kind: now.kind, estimateMin: now.estimateMin, steps: now.steps })} className="flex-1 rounded-btn bg-accent py-2 font-display font-extrabold text-ink">
              ▶ START
            </button>
            <button type="button" onClick={() => void play.complete({ id: now.id, title: now.title, kind: now.kind }).then(() => router.refresh())} className="rounded-btn border border-live/60 px-3 text-sm font-semibold text-live">
              ✓ Done
            </button>
          </div>
        </section>
      ) : (
        <p className="rounded-card border border-live/30 bg-live/5 p-3 text-sm text-live">All clear. Nothing waiting.</p>
      )}

      {queue.length > 1 && (
        <ul className="flex flex-col gap-1 text-sm">
          {queue.slice(1).map((q) => (
            <li key={q.id} className="flex items-center gap-2">
              <button type="button" onClick={() => play.start({ id: q.id, title: q.title, kind: q.kind, estimateMin: q.estimateMin, steps: q.steps })} aria-label={`Start ${q.title}`} className="grid h-6 w-6 shrink-0 place-items-center rounded-btn text-xs text-fg-muted hover:bg-surface hover:text-accent">
                ▶
              </button>
              <span className="truncate text-fg-muted">{q.title}</span>
            </li>
          ))}
        </ul>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
        className="flex flex-col gap-1"
      >
        <div className="flex gap-1.5 rounded-btn border border-line-strong bg-base-2 px-2 focus-within:border-accent">
          <input value={text} onChange={(e) => setText(e.target.value)} maxLength={1500} placeholder="Add a task…" aria-label="Add a task" className="h-9 min-w-0 flex-1 bg-transparent text-sm transition-all duration-200 outline-none placeholder:text-fg-faint focus:h-11 focus:text-[17px]" />
          <button disabled={pending || !text.trim()} className="text-sm font-semibold text-accent disabled:opacity-40">
            Add
          </button>
        </div>
        <p className="min-h-4 truncate font-mono text-[10px] text-fg-faint">{flash || (preview ? `→ ${preview.title}${preview.dueTime ? ` · ⏰ ${preview.dueTime}` : ""}${preview.estimateMin ? ` · ~${preview.estimateMin}m` : ""}` : "")}</p>
      </form>

      <section className="mt-auto rounded-btn border border-line p-2">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[10px] uppercase tracking-wider text-fg-muted">📋 Clipboard</span>
          <span className="flex gap-2 text-xs">
            <button
              type="button"
              onClick={async () => {
                try {
                  const t = await navigator.clipboard.readText();
                  if (!t.trim()) return;
                  start(async () => {
                    await addClipAction(t);
                    setFlash("✓ Sent to your phone’s clipboard page");
                    router.refresh();
                  });
                } catch {
                  setFlash("Clipboard access blocked — use the Clipboard page.");
                }
              }}
              className="text-accent hover:underline"
            >
              Send what I copied
            </button>
            {clip && (
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(clip.text).catch(() => {});
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }}
                className={cn(copied ? "text-live" : "text-accent hover:underline")}
              >
                {copied ? "✓ Copied" : "Copy latest"}
              </button>
            )}
          </span>
        </div>
        {clip && <p className="mt-1 line-clamp-2 text-xs break-all text-fg-muted">{clip.text}</p>}
      </section>
    </div>
  );
}

/**
 * "🪟 Mini window" button: an always-on-top HQ card via Document Picture-in-Picture
 * (Chrome/Edge 116+). Other browsers get a small popup window instead.
 */
export function MiniWindowButton({ className }: { className?: string }) {
  const open = async () => {
    const dpip = (window as unknown as { documentPictureInPicture?: { requestWindow: (o: { width: number; height: number }) => Promise<Window> } }).documentPictureInPicture;
    if (dpip) {
      try {
        const w = await dpip.requestWindow({ width: 340, height: 520 });
        w.document.body.style.margin = "0";
        w.document.body.style.background = "#0b1020";
        const f = w.document.createElement("iframe");
        f.src = "/mini";
        f.style.cssText = "border:0;width:100vw;height:100vh;display:block";
        f.allow = "clipboard-read; clipboard-write";
        w.document.body.appendChild(f);
        w.document.title = "HQ mini";
        return;
      } catch {
        /* fall through to a popup */
      }
    }
    window.open("/mini", "hq-mini", "popup,width=360,height=560");
  };
  return (
    <button type="button" onClick={open} title="Small HQ window that stays on top of your other windows" className={className}>
      🪟 Mini window (stays on top)
    </button>
  );
}

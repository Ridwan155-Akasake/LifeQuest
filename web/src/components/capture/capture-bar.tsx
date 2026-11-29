"use client";

import { useEffect, useRef, useState, useTransition } from "react";

import { quickCaptureAction } from "@/lib/actions";
import { parseCapture } from "@/lib/capture";
import { formatClock, localNow, recurrenceLabel, relativeDue } from "@/lib/dates";
import { cn } from "@/lib/cn";
import { native } from "@/lib/native";

type Recognition = { lang: string; interimResults: boolean; continuous: boolean; start: () => void; stop: () => void; onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null };
const speechApi = () => (typeof window === "undefined" ? undefined : ((window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition }).SpeechRecognition ?? (window as unknown as { webkitSpeechRecognition?: new () => Recognition }).webkitSpeechRecognition));

/**
 * Quick capture — on every page. Type a line, press Enter, it's saved. Dates and repeats
 * are read from the text ("pay rent every month 12/1 !") and previewed before saving, so
 * the brain dump never has to stop for a form. Press "/" anywhere to jump here.
 */
export function CaptureBar({ spaces, activeSpace }: { spaces: { slug: string; name: string; color: string }[]; activeSpace: string }) {
  const [text, setText] = useState("");
  const [flash, setFlash] = useState<{ msg: string; tone: "ok" | "err" } | null>(null);
  const [pending, start] = useTransition();
  const ref = useRef<HTMLInputElement>(null);
  const photo = useRef<HTMLInputElement>(null);
  const rec = useRef<Recognition | null>(null);
  const [listening, setListening] = useState(false);
  const [canTalk, setCanTalk] = useState(false);
  useEffect(() => setCanTalk(!!speechApi() || !!native()?.dictate), []);
  const now = localNow();
  const today = now.date;
  const preview = text.trim() ? parseCapture(text, today, now.minutes) : null;
  const tagged = preview?.space ? spaces.find((s) => s.slug === preview.space) : undefined;
  const target = tagged ?? spaces.find((s) => s.slug === (activeSpace === "all" ? "personal" : activeSpace));

  // Home-screen shortcut "Add a task" opens /?capture=1 → jump straight into the box.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("capture") === "1") ref.current?.focus();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName) && !t.isContentEditable) {
        e.preventDefault();
        ref.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!flash) return;
    const id = setTimeout(() => setFlash(null), 3500);
    return () => clearTimeout(id);
  }, [flash]);

  // 🎤 Dictation: Chrome's speech recognition types into the box; you check it, then Add.
  const talk = () => {
    if (listening) return rec.current?.stop();
    const Api = speechApi();
    if (!Api) {
      // Android app: the phone's own speech recognizer, result comes back via __hqDictation.
      const n = native();
      if (!n) return;
      const base = text.trim() ? `${text.trim()} ` : "";
      (window as unknown as { __hqDictation?: (t: string) => void }).__hqDictation = (said) => {
        setText((base + said).slice(0, 300));
        ref.current?.focus();
      };
      n.dictate();
      return;
    }
    const r = new Api();
    r.lang = navigator.language || "en-US";
    r.interimResults = true;
    r.continuous = false;
    const base = text.trim() ? `${text.trim()} ` : "";
    r.onresult = (e) => {
      let said = "";
      for (let i = 0; i < e.results.length; i++) said += e.results[i]![0]!.transcript;
      setText((base + said).slice(0, 300));
    };
    r.onerror = (e) => setFlash({ msg: e.error === "not-allowed" ? "Allow the microphone for HQ to dictate." : `Didn't catch that (${e.error}).`, tone: "err" });
    r.onend = () => {
      setListening(false);
      ref.current?.focus();
    };
    rec.current = r;
    setListening(true);
    r.start();
  };

  // 📷 Photo: becomes an Inbox task (titled with whatever is typed), photo attached.
  const sendPhoto = (file: File) =>
    start(async () => {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("text", text);
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const j = (await res.json().catch(() => ({}))) as { task?: { title: string }; error?: string };
      if (!res.ok) return setFlash({ msg: j.error ?? "Upload failed", tone: "err" });
      setText("");
      setFlash({ msg: `Added “${j.task?.title}” with the photo → Inbox`, tone: "ok" });
    });

  const iconBtn = "grid h-8 w-8 shrink-0 place-items-center rounded-btn text-fg-muted transition hover:bg-surface hover:text-fg disabled:opacity-40";

  return (
    <form
      className="mb-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!preview) return;
        const where = preview.dueOn ? `${relativeDue(preview.dueOn, today).label}${preview.dueTime ? ` ${formatClock(preview.dueTime)}` : ""}` : "Inbox";
        start(async () => {
          const res = await quickCaptureAction(text);
          if (!res.ok) return setFlash({ msg: res.error, tone: "err" });
          setText("");
          setFlash({ msg: `Added “${preview.title}” → ${target ? `${target.name} · ` : ""}${where}`, tone: "ok" });
        });
      }}
    >
      <label htmlFor="capture" className="sr-only">
        Add a task
      </label>
      <div className="flex items-center gap-2 rounded-card border border-line-strong bg-base-2 px-3 focus-within:border-accent">
        <span aria-hidden className="font-mono text-accent">
          +
        </span>
        <input
          id="capture"
          ref={ref}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && (setText(""), ref.current?.blur())}
          maxLength={300}
          autoComplete="off"
          placeholder={listening ? "Listening… say the task" : "Add a task…  “call dentist tomorrow 3pm”  ·  “invoice client fri #work !”"}
          className="h-11 min-w-0 flex-1 bg-transparent text-fg outline-none placeholder:text-fg-faint"
        />
        {canTalk && (
          <button type="button" onClick={talk} aria-pressed={listening} aria-label={listening ? "Stop dictating" : "Dictate a task"} title="Dictate" className={cn(iconBtn, listening && "animate-pulse bg-stop/15 text-stop")}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
              <rect x="9" y="3" width="6" height="11" rx="3" />
              <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
            </svg>
          </button>
        )}
        <button type="button" onClick={() => photo.current?.click()} disabled={pending} aria-label="Add a photo task" title="Photo" className={iconBtn}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden>
            <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
            <circle cx="12" cy="13" r="3.5" />
          </svg>
        </button>
        <input
          ref={photo}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          aria-hidden
          tabIndex={-1}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) sendPhoto(f);
          }}
        />
        <kbd className="hidden rounded border border-line px-1.5 font-mono text-[10px] text-fg-faint md:inline">/</kbd>
        <button disabled={pending || !preview} className="rounded-btn bg-accent px-3 py-1 text-sm font-semibold text-ink transition disabled:opacity-40">
          {pending ? "…" : "Add"}
        </button>
      </div>
      <p aria-live="polite" className={cn("mt-1.5 min-h-4 px-1 font-mono text-[11px]", flash?.tone === "err" ? "text-stop" : flash ? "text-live" : "text-fg-faint")}>
        {flash
          ? flash.msg
          : preview && (
              <>
                “{preview.space && !tagged ? `${preview.title} #${preview.space}` : preview.title}” → {target ? `${target.name} · ` : ""}
                {preview.dueOn ? `due ${relativeDue(preview.dueOn, today).label}` : "Inbox (no date)"}
                {preview.dueTime && ` · ⏰ ${formatClock(preview.dueTime)}`}
                {preview.recurrence && ` · ↻ ${recurrenceLabel(preview.recurrence)}`}
                {preview.priority !== "medium" && ` · ${preview.priority}`}
              </>
            )}
      </p>
    </form>
  );
}

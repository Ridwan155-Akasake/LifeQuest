"use client";

import { useEffect, useRef, useState, useTransition } from "react";

import { usePlay } from "@/components/play/play-provider";
import { quickCaptureAction } from "@/lib/actions";
import { breakDown } from "@/lib/breakdown";
import { parseCapture, type CapturePhrase } from "@/lib/capture";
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
type Details = { description: string; firstStep: string; why: string; needs: string; reward: string; energy: "" | "low" | "medium" | "high"; estimateMin: number | null; headsUpMin: number | null; steps: string };
const EMPTY: Details = { description: "", firstStep: "", why: "", needs: "", reward: "", energy: "", estimateMin: null, headsUpMin: null, steps: "" };
const ENERGY = [
  { v: "low", label: "🪫 Low" },
  { v: "medium", label: "🔋 Some" },
  { v: "high", label: "⚡ High" },
] as const;

export function CaptureBar({ spaces, activeSpace, phrases = [], headsUpDefault = 15 }: { spaces: { slug: string; name: string; color: string }[]; activeSpace: string; phrases?: CapturePhrase[]; headsUpDefault?: number }) {
  const play = usePlay();
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [d, setD] = useState<Details>(EMPTY);
  const set = <K extends keyof Details>(k: K, v: Details[K]) => setD((x) => ({ ...x, [k]: v }));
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
  const preview = text.trim() ? parseCapture(text, today, now.minutes, phrases) : null;
  const panelSteps = d.steps.split("\n").map((x) => x.trim()).filter(Boolean);
  const stepCount = (preview?.steps?.length ?? 0) + panelSteps.length;
  const estimate = d.estimateMin ?? preview?.estimateMin;
  const energy = d.energy || preview?.energy;
  const tagged = preview?.space ? spaces.find((s) => s.slug === preview.space) : undefined;
  const target = tagged ?? spaces.find((s) => s.slug === (activeSpace === "all" ? "personal" : activeSpace));

  // Home-screen shortcut "Add a task" opens /?capture=1 → jump straight into the box.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get("capture") !== "1") return;
    ref.current?.focus();
    // Quick-add widget's 🎤: start dictating straight away.
    if (q.get("dictate") === "1") {
      window.history.replaceState(null, "", window.location.pathname);
      setTimeout(() => talkRef.current?.(), 300);
    }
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
  const talkRef = useRef<(() => void) | null>(null);
  talkRef.current = talk;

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
        const touched = JSON.stringify(d) !== JSON.stringify(EMPTY);
        const details = touched
          ? {
              description: d.description || null,
              firstStep: d.firstStep || null,
              why: d.why || null,
              needs: d.needs || null,
              reward: d.reward || null,
              energy: d.energy || null,
              estimateMin: d.estimateMin,
              headsUpMin: d.headsUpMin,
              steps: panelSteps,
            }
          : undefined;
        start(async () => {
          const res = await quickCaptureAction(text, details);
          if (!res.ok || !res.data) return setFlash({ msg: res.ok ? "Something went wrong" : res.error, tone: "err" });
          setText("");
          setD(EMPTY);
          setOpen(false);
          setFlash({ msg: `Added “${res.data.title}” → ${target ? `${target.name} · ` : ""}${where}${res.data.steps ? ` · ☑ ${res.data.steps}` : ""}`, tone: "ok" });
          if (res.data.startNow) play.start({ id: res.data.id, title: res.data.title, kind: "task", estimateMin: res.data.estimateMin });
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
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="capture-details" title="More details" className={cn(iconBtn, "w-auto gap-1 px-2 text-xs font-semibold", open && "bg-surface text-accent")}>
          <span className="hidden sm:inline">Details</span>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden className={cn("transition", open && "rotate-180")}>
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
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
                {estimate && ` · ~${estimate} min`}
                {energy && ` · ${energy === "low" ? "🪫" : energy === "high" ? "⚡" : "🔋"} ${energy}`}
                {stepCount > 0 && ` · ☑ ${stepCount}`}
                {(preview.firstStep || d.firstStep) && " · 👣 first step"}
                {preview.startNow && " · ▶ starts now"}
                {preview.phrases?.length ? ` · 🔑 ${preview.phrases.join(", ")}` : ""}
              </>
            )}
      </p>
      {open && <DetailsPanel d={d} set={set} title={preview?.title ?? ""} hasTime={!!preview?.dueTime} typed={preview} headsUpDefault={headsUpDefault} />}
    </form>
  );
}

/**
 * The "Details" drawer: everything an ADHD brain needs to actually start — the tiny first
 * step, why it matters, what to have ready, the energy it takes, the treat after — plus a
 * tick list with a free "Break it down" helper. All optional; empty fields are skipped.
 */
function DetailsPanel({ d, set, title, hasTime, typed, headsUpDefault }: { d: Details; set: <K extends keyof Details>(k: K, v: Details[K]) => void; title: string; hasTime: boolean; typed: ReturnType<typeof parseCapture> | null; headsUpDefault: number }) {
  const label = "font-mono text-[10px] uppercase tracking-wider text-fg-muted";
  const input = "h-10 w-full rounded-btn border border-line-strong bg-base px-3 text-sm outline-none placeholder:text-fg-faint focus:border-accent";
  const chip = (on: boolean) => cn("rounded-full border px-3 py-1.5 text-xs font-semibold transition", on ? "border-accent bg-accent/15 text-accent" : "border-line-strong text-fg-muted hover:border-fg-faint hover:text-fg");
  const est = d.estimateMin ?? typed?.estimateMin ?? null;
  const en = d.energy || typed?.energy || "";
  const fill = () => {
    if (!title.trim()) return;
    const { steps } = breakDown(title);
    const have = d.steps.trim();
    set("steps", (have ? `${have}\n` : "") + steps.join("\n"));
    if (!d.firstStep && !typed?.firstStep) set("firstStep", steps[0]!);
  };
  return (
    <div id="capture-details" className="mt-1 grid gap-4 rounded-card border border-line-strong bg-base-2 p-4 md:grid-cols-2">
      <div className="flex flex-col gap-3">
        <div>
          <p className={label}>Energy it needs</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {ENERGY.map((e) => (
              <button key={e.v} type="button" onClick={() => set("energy", d.energy === e.v ? "" : e.v)} aria-pressed={en === e.v} className={chip(en === e.v)}>
                {e.label}
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className={label}>Takes about</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {[5, 15, 30, 60, 120].map((m) => (
              <button key={m} type="button" onClick={() => set("estimateMin", d.estimateMin === m ? null : m)} aria-pressed={est === m} className={chip(est === m)}>
                {m < 60 ? `${m} min` : `${m / 60} h`}
              </button>
            ))}
          </div>
        </div>
        {hasTime && (
          <div>
            <p className={label}>Heads-up before it (time to switch over)</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {[0, 5, 15, 30, 60].map((m) => {
                const on = (d.headsUpMin ?? headsUpDefault) === m;
                return (
                  <button key={m} type="button" onClick={() => set("headsUpMin", m)} aria-pressed={on} className={chip(on)}>
                    {m === 0 ? "None" : `${m} min`}
                  </button>
                );
              })}
            </div>
          </div>
        )}
        <label className="flex flex-col gap-1">
          <span className={label}>👣 First tiny step (under 2 min)</span>
          <input value={d.firstStep} onChange={(e) => set("firstStep", e.target.value)} maxLength={300} placeholder={typed?.firstStep ?? "e.g. open the laptop and the doc"} className={input} />
        </label>
        <label className="flex flex-col gap-1">
          <span className={label}>💡 Why it matters</span>
          <input value={d.why} onChange={(e) => set("why", e.target.value)} maxLength={1000} placeholder={typed?.why ?? "e.g. so I get paid on Friday"} className={input} />
        </label>
        <label className="flex flex-col gap-1">
          <span className={label}>🎒 What I need ready</span>
          <input value={d.needs} onChange={(e) => set("needs", e.target.value)} maxLength={1000} placeholder={typed?.needs ?? "e.g. charger, ID, the invoice PDF"} className={input} />
        </label>
        <label className="flex flex-col gap-1">
          <span className={label}>🍬 Reward when done</span>
          <input value={d.reward} onChange={(e) => set("reward", e.target.value)} maxLength={300} placeholder={typed?.reward ?? "e.g. boba, one episode"} className={input} />
        </label>
      </div>
      <div className="flex flex-col gap-3">
        <label className="flex flex-col gap-1">
          <span className="flex items-center justify-between gap-2">
            <span className={label}>☑ Tick list (one per line)</span>
            <button type="button" onClick={fill} disabled={!title.trim()} className="rounded-btn border border-accent/50 px-2.5 py-1 text-xs font-semibold text-accent transition hover:bg-accent/10 disabled:opacity-40">
              ✨ Break it down
            </button>
          </span>
          <textarea value={d.steps} onChange={(e) => set("steps", e.target.value)} rows={6} placeholder={typed?.steps?.length ? typed.steps.join("\n") : "milk\neggs\nbread"} className="w-full rounded-btn border border-line-strong bg-base px-3 py-2 text-sm outline-none placeholder:text-fg-faint focus:border-accent" />
        </label>
        <label className="flex flex-1 flex-col gap-1">
          <span className={label}>📝 Notes</span>
          <textarea value={d.description} onChange={(e) => set("description", e.target.value)} rows={4} maxLength={20000} placeholder="Anything else: links, addresses, what you tried…" className="w-full flex-1 rounded-btn border border-line-strong bg-base px-3 py-2 text-sm outline-none placeholder:text-fg-faint focus:border-accent" />
        </label>
        <p className="text-[11px] text-fg-faint">Tip: you can type these in the bar too — <code>~30m</code> <code>@low</code> <code>now!</code> <code>first: …</code> <code>list: a, b, c</code>. Your own key phrases live in Settings.</p>
      </div>
    </div>
  );
}

"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { native } from "@/lib/native";

/**
 * Voice capture with impossible-to-miss feedback: a full-screen glowing orb (ChatGPT-voice
 * style) that swells with your voice, with sound strings vibrating inside, and the words
 * appearing live underneath.
 *
 * Where the sound comes from:
 *  - Android app 1.2+: the phone's own speech recognizer (bridge voiceStart) — it also reports
 *    the live loudness, so the orb follows your real voice.
 *  - Browser: Web Speech API for words + the microphone level (Web Audio) for the orb.
 *  - Older app: the phone's speech pop-up (no orb).
 */

type Recognition = { lang: string; interimResults: boolean; continuous: boolean; start: () => void; stop: () => void; abort: () => void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null };
const speechApi = () => (typeof window === "undefined" ? undefined : ((window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition }).SpeechRecognition ?? (window as unknown as { webkitSpeechRecognition?: new () => Recognition }).webkitSpeechRecognition));

type NativeEvent = { t: "level"; v: number } | { t: "partial" | "final"; text: string } | { t: "error"; msg: string } | { t: "end" } | { t: "ready" };
type W = Window & { __hqVoice?: (e: NativeEvent) => void; __hqDictation?: (t: string) => void };

export const canVoice = () => !!native()?.voiceStart || !!speechApi() || !!native()?.dictate;

export function useVoice({ onFinal, onError }: { onFinal: (text: string) => void; onError: (msg: string) => void }) {
  const [open, setOpen] = useState(false);
  const [level, setLevel] = useState(0);
  const [text, setText] = useState("");
  const rec = useRef<Recognition | null>(null);
  const audio = useRef<{ ctx: AudioContext; stream: MediaStream; raf: number } | null>(null);
  const textRef = useRef("");
  const cancelled = useRef(false);
  const done = useRef(false);

  const cleanup = useCallback(() => {
    if (audio.current) {
      cancelAnimationFrame(audio.current.raf);
      audio.current.stream.getTracks().forEach((t) => t.stop());
      audio.current.ctx.close().catch(() => {});
      audio.current = null;
    }
    rec.current = null;
    setLevel(0);
  }, []);

  const finish = useCallback(
    (final?: string) => {
      if (done.current) return;
      done.current = true;
      const said = (final ?? textRef.current).trim();
      cleanup();
      setOpen(false);
      if (!cancelled.current && said) onFinal(said);
    },
    [cleanup, onFinal],
  );

  // Browser mic level → orb size.
  const meter = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const ctx = new AudioContext();
      const an = ctx.createAnalyser();
      an.fftSize = 512;
      ctx.createMediaStreamSource(stream).connect(an);
      const buf = new Uint8Array(an.fftSize);
      const tick = () => {
        an.getByteTimeDomainData(buf);
        let sum = 0;
        for (const b of buf) sum += ((b - 128) / 128) ** 2;
        setLevel((l) => l * 0.6 + Math.min(1, Math.sqrt(sum / buf.length) * 5) * 0.4);
        if (audio.current) audio.current.raf = requestAnimationFrame(tick);
      };
      audio.current = { ctx, stream, raf: requestAnimationFrame(tick) };
    } catch {
      /* no level — the orb still breathes */
    }
  };

  const start = () => {
    cancelled.current = false;
    done.current = false;
    textRef.current = "";
    setText("");
    const n = native();
    const w = window as W;

    if (n?.voiceStart) {
      w.__hqVoice = (e) => {
        if (e.t === "level") setLevel((l) => l * 0.5 + Math.max(0, Math.min(1, e.v)) * 0.5);
        else if (e.t === "partial") {
          textRef.current = e.text;
          setText(e.text);
        } else if (e.t === "final") finish(e.text);
        else if (e.t === "error") {
          finish();
          if (!cancelled.current) onError(e.msg);
        } else if (e.t === "end") finish();
      };
      setOpen(true);
      n.voiceStart();
      return;
    }

    const Api = speechApi();
    if (Api) {
      const r = new Api();
      r.lang = navigator.language || "en-US";
      r.interimResults = true;
      r.continuous = false;
      r.onresult = (e) => {
        let said = "";
        for (let i = 0; i < e.results.length; i++) said += e.results[i]![0]!.transcript;
        textRef.current = said;
        setText(said);
      };
      r.onerror = (e) => {
        if (e.error !== "aborted" && e.error !== "no-speech") onError(e.error === "not-allowed" ? "Allow the microphone for HQ to listen." : `Didn't catch that (${e.error}).`);
      };
      r.onend = () => finish();
      rec.current = r;
      setOpen(true);
      r.start();
      void meter();
      return;
    }

    // Old Android app: the phone's own speech pop-up.
    if (n?.dictate) {
      w.__hqDictation = (said) => onFinal(said);
      n.dictate();
    }
  };

  /** "Done" — stop listening and keep what was heard. */
  const stop = () => {
    const n = native();
    if (n?.voiceStop) n.voiceStop();
    else rec.current?.stop();
    // Some recognizers never send a final result after stop: keep the partial.
    setTimeout(() => finish(), 1500);
  };

  const cancel = () => {
    cancelled.current = true;
    const n = native();
    if (n?.voiceCancel) n.voiceCancel();
    else rec.current?.abort();
    finish();
  };

  useEffect(() => () => cleanup(), [cleanup]);

  return { open, level, text, start, stop, cancel };
}

/** The listening screen: orb + strings + live words + Done / Cancel. */
export function VoiceOverlay({ level, text, onStop, onCancel }: { level: number; text: string; onStop: () => void; onCancel: () => void }) {
  const [phase, setPhase] = useState(0);
  const lv = useRef(level);
  lv.current = level;
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      setPhase((p) => p + 0.09 + lv.current * 0.25);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => (e.key === "Escape" ? onCancel() : e.key === "Enter" ? onStop() : undefined);
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onCancel, onStop]);

  // Idle "breathing" so it never looks frozen, plus the real voice level on top.
  const breathe = (Math.sin(phase * 0.35) + 1) * 0.04;
  const scale = 1 + breathe + level * 0.38;
  const strings = [0, 1, 2, 3, 4].map((i) => {
    const amp = 3 + level * (18 + i * 4) + breathe * 40;
    const freq = 1.6 + i * 0.35;
    const pts: string[] = [];
    for (let x = 0; x <= 200; x += 8) {
      const env = Math.sin((x / 200) * Math.PI); // pinned at both ends, like a string
      const y = 100 + Math.sin(x / (200 / (freq * Math.PI * 2)) + phase * (1 + i * 0.3) + i) * amp * env;
      pts.push(`${x},${y.toFixed(1)}`);
    }
    return pts.join(" ");
  });

  return (
    <div className="fixed inset-0 z-[70] flex flex-col items-center justify-center bg-base/95 px-6 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Listening">
      <p className="font-mono text-[11px] tracking-[0.25em] text-accent">● LISTENING</p>
      <div className="relative mt-10 grid h-64 w-64 place-items-center">
        <div
          aria-hidden
          className="absolute inset-0 rounded-full"
          style={{
            transform: `scale(${scale})`,
            transition: "transform 90ms linear",
            background: "radial-gradient(circle at 35% 30%, #ffd59a 0%, #ffb547 35%, #ff7a45 70%, #b8461f 100%)",
            boxShadow: `0 0 ${40 + level * 90}px ${8 + level * 30}px rgba(255,150,70,${0.25 + level * 0.35})`,
          }}
        />
        <svg viewBox="0 0 200 200" className="relative h-48 w-48" aria-hidden>
          {strings.map((p, i) => (
            <polyline key={i} points={p} fill="none" stroke="#1b0d00" strokeOpacity={0.35 + i * 0.12} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
          ))}
        </svg>
      </div>
      <p aria-live="polite" className="mt-12 min-h-16 max-w-md text-center font-display text-2xl leading-snug font-bold">
        {text || <span className="text-fg-faint">Say the task… “call mom tomorrow at 6”</span>}
      </p>
      <div className="mt-10 flex gap-3">
        <button type="button" onClick={onCancel} className="rounded-full border border-line-strong px-6 py-3 text-sm text-fg-muted hover:text-fg">
          Cancel
        </button>
        <button type="button" onClick={onStop} className="rounded-full bg-accent px-8 py-3 font-display text-lg font-extrabold text-ink">
          Done ✓
        </button>
      </div>
    </div>
  );
}

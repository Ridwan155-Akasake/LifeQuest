/**
 * The Android app's bridge (window.HQNative), present only inside the HQ Android app.
 * Every call is optional: on the website these are no-ops.
 */
export type HQNative = {
  version(): string;
  focusStart(title: string, endsAt: number): void;
  focusStop(): void;
  status(): string;
  openSetting(name: string): void;
  apps(): string;
  setBlocked(json: string): void;
  syncNow(): void;
  dictate(): void;
  testAlarm(): void;
};

export const native = (): HQNative | null => (typeof window !== "undefined" ? ((window as unknown as { HQNative?: HQNative }).HQNative ?? null) : null);

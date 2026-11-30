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
  /** v1.1+: full-phone lockdown during focus (everything except the allow list). */
  setLockdown?(on: boolean): void;
  /** v1.1+: JSON array of package names always allowed during lockdown. */
  setAllowed?(json: string): void;
  /** v1.1+: JSON [{pkg,label,allowed}] incl. the always-allowed system ones (locked: true). */
  allowApps?(): string;
  /** v1.1+: ask the launcher to add a widget (now | today | quick). false = launcher can't. */
  pinWidget?(name: string): boolean;
  /** v1.2+: live speech recognition. Events arrive on window.__hqVoice({t:"level"|"partial"|"final"|"error"|"end"}). */
  voiceStart?(): void;
  voiceStop?(): void;
  voiceCancel?(): void;
};

export const native = (): HQNative | null => (typeof window !== "undefined" ? ((window as unknown as { HQNative?: HQNative }).HQNative ?? null) : null);

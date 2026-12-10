/**
 * Pages that can sit in the phone's bottom bar (Settings → Bottom bar). "Me" is always added at
 * the end so Settings stays reachable. Plain module: used by the server (settings schema) and
 * the client (tab bar, picker).
 */
export const TAB_KEYS = ["now", "plan", "feed", "track", "habits", "routines", "clipboard", "calendar", "quests", "review"] as const;
export type TabKey = (typeof TAB_KEYS)[number];
export const MAX_TABS = 4; // + Me = 5 on screen
export const DEFAULT_TABS: TabKey[] = ["now", "plan", "feed"];

export const TAB_CATALOG: Record<TabKey | "me", { href: string; label: string; icon: string }> = {
  now: { href: "/", label: "Now", icon: "M12 3v4m0 10v4M3 12h4m10 0h4M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8z" },
  plan: { href: "/tasks", label: "Plan", icon: "M4 6h16M4 12h10M4 18h7" },
  feed: { href: "/feed", label: "Feed", icon: "M5 5h14v10H9l-4 4z" },
  track: { href: "/track", label: "Track", icon: "M4 19V9m5 10V5m5 14v-7m5 7V8" },
  habits: { href: "/habits", label: "Habits", icon: "M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3M18 3v4h-4M6 21v-4h4" },
  routines: { href: "/routines", label: "Routines", icon: "M9 6h11M9 12h11M9 18h11M4 5.5l1 1 2-2M4 11.5l1 1 2-2M4 17.5l1 1 2-2" },
  clipboard: { href: "/clipboard", label: "Clips", icon: "M9 4h6v3H9zM7 5H5v16h14V5h-2M8 12h8M8 16h5" },
  calendar: { href: "/calendar", label: "Calendar", icon: "M4 5h16v15H4zM4 9h16M8 3v4m8-4v4" },
  quests: { href: "/board/quests", label: "Quests", icon: "M8 4h10a2 2 0 0 1 2 2v1h-3M8 4a2 2 0 0 0-2 2v12a2 2 0 0 1-2 2h11a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2M4 20a2 2 0 0 1-2-2v-1h4M10 9h4m-4 4h4" },
  review: { href: "/review", label: "Review", icon: "M4 5h16v15H4zM4 9h16M9 3v4m6-4v4m-6 7 2 2 4-4" },
  me: { href: "/me", label: "Me", icon: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-7 8a7 7 0 0 1 14 0" },
};

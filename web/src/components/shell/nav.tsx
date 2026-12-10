"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/cn";
import { DEFAULT_TABS, TAB_CATALOG, type TabKey } from "@/lib/tabs";

/** Sidebar's first items (the phone bar is customizable, the sidebar isn't). */
const TABS = [
  { href: "/", label: "Now", icon: "M12 3v4m0 10v4M3 12h4m10 0h4M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8z" },
  { href: "/tasks", label: "Plan", icon: "M4 6h16M4 12h10M4 18h7" },
  { href: "/feed", label: "Feed", icon: "M5 5h14v10H9l-4 4z" },
  { href: "/me", label: "Me", icon: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-7 8a7 7 0 0 1 14 0" },
];

/** Board icons: Quests = a scroll, job hunt = a briefcase, anything else = a board. */
const BOARD_ICON: Record<string, string> = {
  quests: "M8 4h10a2 2 0 0 1 2 2v1h-3M8 4a2 2 0 0 0-2 2v12a2 2 0 0 1-2 2h11a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2M4 20a2 2 0 0 1-2-2v-1h4M10 9h4m-4 4h4",
  "job-hunt": "M4 8h16v11H4zM9 8V5h6v3M4 13h16",
  default: "M4 4h16v16H4zM10 4v16",
};

/** Tour anchor names for nav links (phone tab bar + sidebar share them). */
const TOUR: Record<string, string> = { "/": "nav-now", "/tasks": "nav-plan", "/feed": "nav-feed", "/me": "nav-me", "/track": "nav-track", "/routines": "nav-routines", "/clipboard": "nav-clipboard", "/settings": "nav-settings", "/help": "nav-help" };

const isActive = (path: string, href: string) => (href === "/" ? path === "/" : path.startsWith(href));

function Icon({ d }: { d: string }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}

/** Phone: tab bar fixed to the bottom, thumb-reachable. Which tabs = Settings → Bottom bar; Me is always last. */
export function TabBar({ tabs = DEFAULT_TABS }: { tabs?: TabKey[] }) {
  const path = usePathname();
  const list = [...tabs.filter((k) => k in TAB_CATALOG).map((k) => TAB_CATALOG[k]), TAB_CATALOG.me];
  return (
    <nav aria-label="Main" className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-line bg-base-2/95 px-2 pt-2 backdrop-blur md:hidden">
      <ul className="mx-auto flex max-w-md justify-around">
        {list.map((t) => {
          const on = isActive(path, t.href);
          return (
            <li key={t.href}>
              <Link href={t.href} data-tour={TOUR[t.href]} aria-current={on ? "page" : undefined} className={cn("flex flex-col items-center gap-0.5 rounded-btn py-1 text-[11px] font-medium", list.length > 4 ? "px-2" : "px-4", on ? "text-accent" : "text-fg-faint")}>
                <Icon d={t.icon} />
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Desktop: the same tabs as a sidebar, plus boards and settings. */
export function SideNav({ boards, admin = false }: { boards: { slug: string; name: string }[]; admin?: boolean }) {
  const path = usePathname();
  const item = (href: string, label: string, icon?: string) => {
    const on = isActive(path, href);
    return (
      <Link key={href} href={href} data-tour={TOUR[href]} aria-current={on ? "page" : undefined} className={cn("flex items-center gap-3 rounded-btn px-3 py-2 text-sm transition", on ? "bg-surface text-fg" : "text-fg-muted hover:bg-surface hover:text-fg")}>
        {icon ? <Icon d={icon} /> : <span className="w-[22px]" aria-hidden />}
        {label}
      </Link>
    );
  };
  return (
    <nav aria-label="Main" className="flex flex-col gap-1">
      {TABS.map((t) => item(t.href, t.label, t.icon))}
      {item("/calendar", "Calendar", "M4 5h16v15H4zM4 9h16M8 3v4m8-4v4")}
      {item("/track", "Track", "M4 19V9m5 10V5m5 14v-7m5 7V8")}
      {item("/routines", "Routines", "M9 6h11M9 12h11M9 18h11M4 5.5l1 1 2-2M4 11.5l1 1 2-2M4 17.5l1 1 2-2")}
      {item("/clipboard", "Clipboard", "M9 4h6v3H9zM7 5H5v16h14V5h-2M8 12h8M8 16h5")}
      <p className="px-3 pt-5 pb-1 font-mono text-[10px] uppercase tracking-widest text-fg-faint">Boards</p>
      {boards.map((b) => item(`/board/${b.slug}`, b.name, BOARD_ICON[b.slug] ?? BOARD_ICON.default))}
      <p className="px-3 pt-5 pb-1 font-mono text-[10px] uppercase tracking-widest text-fg-faint">Look back</p>
      {item("/review", "Weekly review", "M4 5h16v15H4zM4 9h16M9 3v4m6-4v4m-6 7 2 2 4-4")}
      {admin && <div className="pt-4">{item("/admin", "Admin · invites", "M16 11a4 4 0 1 0-8 0M4 20a8 8 0 0 1 16 0M19 8v6M16 11h6")}</div>}
      {item("/help", "Help & tour", "M12 18h.01M9.1 9a3 3 0 0 1 5.8 1c0 2-3 2.5-3 4.5M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18z")}
      <div className="pt-4">{item("/settings", "Settings", "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm7.4-3a7.4 7.4 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14.5 3h-5l-.4 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2l.4 2.6h5l.4-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z")}</div>
    </nav>
  );
}

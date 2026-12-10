import { PushSettings } from "@/components/notifications/push-settings";
import { SpacesEditor, TabsPicker, ViewPicker, WorkHoursEditor } from "@/components/settings/app-settings";
import { MAX_TABS } from "@/lib/tabs";
import { PhrasesEditor, RewardsEditor, Toggle } from "@/components/settings/adhd-settings";
import { AndroidApp } from "@/components/settings/android-app";
import { ArcnirSettings } from "@/components/settings/arcnir";
import { CalendarSettings } from "@/components/settings/calendar";
import { RemindersEditor } from "@/components/settings/reminders";
import { TelegramSetup } from "@/components/settings/telegram-setup";
import { arcnirFor, arcnirState, arcnirUsers, lastImportLabel } from "@/lib/arcnir";
import { db } from "@/lib/db";
import { gcalFor } from "@/lib/gcal";
import { localNow } from "@/lib/dates";
import { vapidPublicKey } from "@/lib/push";
import { getSettings } from "@/lib/scope";
import { telegramConfig } from "@/lib/telegram";
import { currentSessionId, isOwnerUser, requireUser } from "@/lib/auth";
import { AccountSettings } from "@/components/account/account-settings";
import { DeviceList } from "@/components/account/devices";
import { deviceName, listDevices, timeAgo } from "@/lib/devices";
import { RestartTour } from "@/components/help/tour";

export const metadata = { title: "Settings" };

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ gcal?: string; msg?: string }> }) {
  await requireUser();
  const q = await searchParams;
  const [devices, settings, spaces, tg] = await Promise.all([
    db.pushSubscription.findMany({ orderBy: { createdAt: "desc" }, select: { id: true, device: true, createdAt: true, lastOkAt: true, failCount: true } }),
    getSettings(),
    db.space.findMany({ where: { archivedAt: null }, orderBy: [{ order: "asc" }, { createdAt: "asc" }], include: { _count: { select: { tasks: { where: { archivedAt: null } } } } } }),
    telegramConfig(),
  ]);
  const calAccounts = await db.calendarAccount.findMany({ orderBy: { createdAt: "asc" }, select: { id: true, email: true, calendars: true, writeCalendarId: true, syncedAt: true, lastError: true } });
  const ago = (d: Date | null) => (d ? `${localNow(undefined, d).date.slice(5)} ${String(Math.floor(localNow(undefined, d).minutes / 60)).padStart(2, "0")}:${String(localNow(undefined, d).minutes % 60).padStart(2, "0")}` : "never");
  const arcnirOn = await arcnirFor();
  const owner = await isOwnerUser();
  const user = await requireUser();
  const sid = await currentSessionId();
  const deviceRows = (await listDevices(user.id)).map((d) => ({ id: d.id, ...deviceName(d.userAgent), label: d.label, country: d.country, since: timeAgo(d.createdAt), active: timeAgo(d.lastSeenAt), current: d.id === sid }));
  const gcalOn = await gcalFor();
  const [arc, arcUsers] = await Promise.all([arcnirState(), arcnirOn ? arcnirUsers().catch(() => []) : Promise.resolve([])]);
  const arcUser = arc.userId ?? arcUsers.find((u) => /^ridwan/i.test(u.name))?.id ?? null;
  const digest = process.env.DIGEST_TIME || "08:00";

  return (
    <div className="mx-auto mt-4 flex max-w-3xl flex-col gap-8">
      <h1 className="font-display text-4xl font-extrabold">Settings</h1>

      <section id="help" className="rounded-card border border-line p-5">
        <h2 className="text-lg font-semibold">Help</h2>
        <p className="mt-1 mb-3 text-sm text-fg-muted">New here, or forgot where something is?</p>
        <div className="flex flex-wrap gap-2">
          <RestartTour className="rounded-btn bg-accent px-4 py-2 text-sm font-semibold text-ink" />
          <a href="/help" className="rounded-btn border border-line-strong px-4 py-2 text-sm hover:border-accent">
            📖 Open the manual
          </a>
        </div>
      </section>

      <section id="account" className="rounded-card border border-line p-5">
        <h2 className="mb-3 text-lg font-semibold">Account</h2>
        <AccountSettings name={user.name} username={user.username} owner={owner} />
        <div className="mt-6">
          <DeviceList devices={deviceRows} />
        </div>
      </section>

      <section className="rounded-card border border-line p-5">
        <h2 className="text-lg font-semibold">Home screen</h2>
        <p className="mt-1 mb-4 text-sm text-fg-muted">Same tasks, different look. Switch any time.</p>
        <ViewPicker current={settings.view} />
      </section>

      <section className="rounded-card border border-line p-5">
        <h2 className="text-lg font-semibold">Bottom bar (phone)</h2>
        <p className="mt-1 mb-4 text-sm text-fg-muted">Pick up to {MAX_TABS} pages for the bar at the bottom of the phone screen, and their order. Everything else stays under Me.</p>
        <TabsPicker current={settings.tabs} />
      </section>

      <section className="rounded-card border border-line p-5">
        <h2 className="text-lg font-semibold">Spaces</h2>
        <p className="mt-1 mb-4 text-sm text-fg-muted">Keep personal and work apart. Pick one at the top of any screen, or “All”.</p>
        <SpacesEditor spaces={spaces.map((s) => ({ id: s.id, slug: s.slug, name: s.name, color: s.color, workHoursOnly: s.workHoursOnly, count: s._count.tasks }))} />
      </section>

      <section className="rounded-card border border-line p-5">
        <h2 className="text-lg font-semibold">Work hours</h2>
        <p className="mt-1 mb-4 text-sm text-fg-muted">Spaces marked “only during work hours” hide from “All” outside these times, so evenings and weekends stay yours.</p>
        <WorkHoursEditor settings={settings} />
      </section>

      <section className="rounded-card border border-line p-5">
        <h2 className="text-lg font-semibold">Notifications</h2>
        <p className="mt-1 mb-4 text-sm text-fg-muted">
          Tasks with a time (“call dentist at 3pm”, “in 20 min”) ping you at that time with Done, Start and Snooze buttons. Every morning at {digest} you get a summary of the day.
        </p>
        <PushSettings vapidKey={vapidPublicKey()} />
      </section>

      <section className="rounded-card border border-line p-5">
        <h2 className="text-lg font-semibold">Devices receiving notifications</h2>
        {devices.length === 0 ? (
          <p className="mt-2 text-sm text-fg-faint">None yet. Open HQ on your phone and tap “Turn on notifications”.</p>
        ) : (
          <ul className="mt-3 flex flex-col gap-2">
            {devices.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-3 rounded-btn border border-line bg-base-2 px-3 py-2 text-sm">
                <span>{d.device ?? "Unknown device"}</span>
                <span className="font-mono text-[11px] text-fg-faint">
                  {d.failCount > 0 ? <span className="text-warn">{d.failCount} failed · </span> : null}
                  {d.lastOkAt ? `last ok ${d.lastOkAt.toISOString().slice(0, 10)}` : `added ${d.createdAt.toISOString().slice(0, 10)}`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-card border border-line p-5">
        <h2 className="text-lg font-semibold">Reminders</h2>
        <p className="mt-1 mb-4 text-sm text-fg-muted">How hard HQ pushes when you don’t answer.</p>
        <RemindersEditor value={settings.reminders} telegram={!!tg} />
      </section>

      <section id="phrases" className="rounded-card border border-line p-5">
        <h2 className="mb-3 text-lg font-semibold">Key phrases</h2>
        <PhrasesEditor value={settings.phrases} spaces={spaces.map((s) => ({ slug: s.slug, name: s.name }))} />
      </section>

      <section id="rewards" className="rounded-card border border-line p-5">
        <h2 className="mb-3 text-lg font-semibold">Reward menu</h2>
        <RewardsEditor value={settings.rewards} />
      </section>

      <section className="rounded-card border border-line p-5">
        <h2 className="mb-3 text-lg font-semibold">Streak</h2>
        <Toggle k="streakFreeze" value={settings.streakFreeze} title="Streak freeze" body="Miss one day in any seven and the streak survives (🧊). One bad day shouldn’t wipe weeks of effort." />
      </section>

      {owner && (
        <section id="arcnir" className="rounded-card border border-line p-5">
          <h2 className="mb-3 text-lg font-semibold">ARCNIR</h2>
          <ArcnirSettings connected={arcnirOn} users={arcUsers} userId={arcUser} auto={arc.auto !== false} last={lastImportLabel(arc)} lastResult={arc.lastResult ?? null} />
        </section>
      )}

      {owner && (
        <section id="calendar" className="rounded-card border border-line p-5">
          <h2 className="mb-3 text-lg font-semibold">Google Calendar</h2>
          <CalendarSettings
            configured={gcalOn}
            accounts={calAccounts.map((a) => ({ id: a.id, email: a.email, calendars: a.calendars as never, writeCalendarId: a.writeCalendarId, synced: ago(a.syncedAt), lastError: a.lastError }))}
            flash={q.gcal ? { ok: q.gcal === "ok", msg: q.msg ?? "" } : null}
          />
        </section>
      )}

      <section id="telegram" className="rounded-card border border-line p-5">
        <h2 className="mb-3 text-lg font-semibold">Telegram</h2>
        <TelegramSetup status={{ source: tg?.source ?? null, chatId: tg?.chatId ?? null }} />
      </section>

      <section id="android" className="rounded-card border border-line p-5">
        <h2 className="mb-3 text-lg font-semibold">Android app</h2>
        <AndroidApp lockdown={settings.lockdown} />
      </section>

      <section className="rounded-card border border-line p-5">
        <h2 className="text-lg font-semibold">Install on your phone</h2>
        <ol className="mt-2 list-decimal pl-5 text-sm text-fg-muted">
          <li>Open hq.ridwansharif.com in Chrome on Android.</li>
          <li>Tap ⋮ → <b>Install app</b> (or “Add to Home screen”).</li>
          <li>Open HQ from the new icon and turn on notifications above.</li>
        </ol>
        <p className="mt-2 text-xs text-fg-faint">Long-press the HQ icon for “Add a task” and “All tasks” shortcuts. A home-screen widget comes with the Android app later.</p>
      </section>
    </div>
  );
}

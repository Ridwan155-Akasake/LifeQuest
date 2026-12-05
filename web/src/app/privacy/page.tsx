import Link from "next/link";

export const metadata = { title: "Privacy", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/** Public privacy page (linked from sign in, join, Settings, and the Google sign-in screen). Plain and short. */
export default function PrivacyPage() {
  const app = process.env.APP_NAME || "HQ";
  return (
    <main className="mx-auto max-w-2xl px-4 py-12 leading-relaxed">
      <Link href="/" className="font-display text-xl font-extrabold">
        {app}
        <span className="text-accent">.</span>
      </Link>
      <h1 className="mt-8 font-display text-4xl font-extrabold">Privacy</h1>
      <p className="mt-2 text-sm text-fg-faint">Last updated 1 December 2026</p>

      <div className="mt-8 flex flex-col gap-5 text-fg-muted">
        <p>
          {app} is a small task and habit app run by Ridwan Sharif on his own server at home (in the United States). It is not a commercial service: there are no ads, nothing is sold, and accounts are by personal invitation only.
        </p>

        <h2 className="mt-2 font-display text-xl font-bold text-fg">What is stored</h2>
        <p>
          Your account (name, username, and a one-way hash of your password — never the password itself) and what you put in: tasks, notes, routines, clipboard text, photos you attach, settings, and the history that powers XP and streaks. If you connect your own Telegram bot, its token is stored so {app} can message you; if you turn on phone notifications, your browser’s push address is stored. For each device you sign in on, {app} keeps the browser/device name your browser reports, the country Cloudflare sees (not your IP address), and when it was last used — so you can see your devices and sign one out.
        </p>

        <h2 className="mt-2 font-display text-xl font-bold text-fg">Who can see it</h2>
        <p>
          Only you, when signed in. Every account is separated in the database, and other people on {app} can’t see anything of yours. The admin page shows the admin only names, usernames, when you last visited and how many tasks you have — not what they say. As with any app someone runs on their own server, the person who runs it has technical access to the database and the backups; Ridwan doesn’t read people’s data and will only touch it to fix a problem you ask him to fix.
        </p>

        <h2 className="mt-2 font-display text-xl font-bold text-fg">Where it goes</h2>
        <p>
          Your data stays on the server and its nightly backups (kept for a few weeks). It is never sold, shared, used for advertising, or used to train AI models. The only outside services involved are the ones you turn on yourself: your own Telegram bot, and your phone’s or browser’s push notification service. Traffic reaches the server through Cloudflare.
        </p>

        <h2 className="mt-2 font-display text-xl font-bold text-fg">Your controls</h2>
        <p>
          Settings → Account lets you download everything as a file, change your password, see every device you’re signed in on and sign any of them out, or sign out on all devices. To delete your account and all its data, ask the admin — it is removed from the live database straight away and drops out of the backups as they rotate.
        </p>

        <h2 className="mt-2 font-display text-xl font-bold text-fg">Google Calendar (owner only)</h2>
        <p>
          When the owner connects a Google account, {app} reads events from the calendars he chooses so they can be shown next to his tasks, and creates, updates and deletes events for his own tasks in the one calendar he chooses. It asks for the Google Calendar permission and the account’s email address and nothing else. Calendar data and Google tokens are stored only in the app’s own database. They are never sold, shared, used for advertising, or used to train AI models. Use of information received from Google APIs adheres to the{" "}
          <a className="text-accent underline" href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">
            Google API Services User Data Policy
          </a>
          , including the Limited Use requirements. Disconnecting deletes the tokens and events and revokes access at Google (also possible from your Google Account → Security → Third-party apps).
        </p>

        <h2 className="mt-2 font-display text-xl font-bold text-fg">Contact</h2>
        <p>Questions or deletion requests: ask Ridwan directly, or through ridwansharif.com.</p>
      </div>
    </main>
  );
}

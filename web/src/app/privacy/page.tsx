import Link from "next/link";

export const metadata = { title: "Privacy", robots: { index: false, follow: false } };

/** Public privacy page (linked from the Google sign-in screen). Plain and short. */
export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-12 leading-relaxed">
      <Link href="/" className="font-display text-xl font-extrabold">
        HQ<span className="text-accent">.</span>
      </Link>
      <h1 className="mt-8 font-display text-4xl font-extrabold">Privacy</h1>
      <p className="mt-2 text-sm text-fg-faint">Last updated 29 November 2026</p>

      <div className="mt-8 flex flex-col gap-5 text-fg-muted">
        <p>
          HQ is a personal task and habit app run by Ridwan Sharif for his own use, on his own server. It is not a public service and has no other users.
        </p>
        <h2 className="mt-2 font-display text-xl font-bold text-fg">Google Calendar</h2>
        <p>
          When the owner connects a Google account, HQ reads events from the calendars he chooses so they can be shown next to his tasks, and creates, updates and deletes events for his own HQ tasks in the one calendar he chooses. HQ asks for the Google Calendar permission, the account’s email address (to tell accounts apart) and nothing else.
        </p>
        <p>
          Calendar data and Google sign-in tokens are stored only in HQ’s own database on the owner’s server. They are never sold, shared with anyone, used for advertising, or used to train AI models. HQ’s use of information received from Google APIs adheres to the{" "}
          <a className="text-accent underline" href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">
            Google API Services User Data Policy
          </a>
          , including the Limited Use requirements.
        </p>
        <h2 className="mt-2 font-display text-xl font-bold text-fg">Removing access</h2>
        <p>
          Disconnecting an account in HQ’s settings deletes its tokens and events from HQ and revokes HQ’s access at Google. Access can also be removed at any time from the Google Account page under Security → Third-party apps.
        </p>
        <h2 className="mt-2 font-display text-xl font-bold text-fg">Contact</h2>
        <p>Questions: through ridwansharif.com.</p>
      </div>
    </main>
  );
}

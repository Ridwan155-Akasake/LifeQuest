# Connect Google Calendar (both accounts)

HQ shows events from your Google calendars, and every HQ task with a date **and** a time
appears as an event in the calendar you pick. Free; about 10 minutes, done once.

## 1. Google Cloud project (once, with either account)

1. Open <https://console.cloud.google.com> → project picker → **New project** → name `HQ` → Create.
2. **APIs & Services → Library** → search **Google Calendar API** → **Enable**.
3. **Google Auth Platform** (or "OAuth consent screen") → **Get started**:
   - App name `HQ`, support email: yours → Next
   - Audience: **External** → Next → contact email → Finish.
   - **Branding** (needed before you can publish), fill in and **Save**:
     - App name: `HQ` · User support email: yours
     - App logo: leave empty (a logo forces a Google review)
     - Application home page: `https://hq.ridwansharif.com`
     - Application privacy policy link: `https://hq.ridwansharif.com/privacy`
     - Application terms of service link: leave empty
     - Authorized domains: `ridwansharif.com`
     - Developer contact email: yours
4. **Data access → Add or remove scopes** → tick
   `.../auth/calendar`, `openid`, `.../auth/userinfo.email` → Update → Save.
5. **Audience → Publish app** (switch "Testing" to "In production").
   Why: in Testing, Google logs HQ out every 7 days. In production it stays connected.
   Google won't review it (it's just you), so when you connect you'll see
   "Google hasn't verified this app" → **Advanced → Go to HQ (unsafe)**. That's expected.
6. **Clients → Create client** → type **Web application**, name `HQ`
   - Authorized redirect URI: `https://hq.ridwansharif.com/api/calendar/callback`
   - Create → copy the **Client ID** and **Client secret**.

## 2. Give them to HQ (on Kali)

```bash
cd ~/hq
nano .env      # add these two lines at the end, save (Ctrl+O, Enter, Ctrl+X)
GOOGLE_CLIENT_ID=xxxxxxxx.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=GOCSPX-xxxxxxxx
docker compose up -d web
```

## 3. Connect

HQ → **Settings → Google Calendar → Connect Google account** → pick your personal account → Allow.
Then **+ Connect another Google account** → pick the ARCNIR account → Allow.

- **Show in HQ:** tick the calendars you want to see.
- **Put HQ's timed tasks in:** pick the one calendar HQ writes to (the first account's main
  calendar is chosen to start with).

## How it behaves

- Pulls events every 15 minutes (last week → next 60 days). **Sync now** in Settings forces it.
- HQ task with a date + time → event (length = "Takes about", else 30 min). Changes follow
  within a minute; finished → "✓ title"; deleted or time removed → event removed.
- Those events have **no Google reminder**: HQ does the reminding, so no double pings.
- Events HQ created aren't pulled back in (no duplicates).

## Undo

Settings → Google Calendar → **Disconnect** (also revokes HQ's access at Google). To remove
everything, delete the two lines from `.env` and `docker compose up -d web`.

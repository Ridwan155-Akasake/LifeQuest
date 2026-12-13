# HQ — product log

A running record of how HQ grew: what was asked for, what was decided, what shipped, and
what's next. Kept for the project's history and as raw material for a case study.

**HQ** is a personal task tracker built for an ADHD brain: it shows *one thing to do now*,
makes starting easy, rewards finishing, and pushes (alarms, nags, lockdown) when it has to.
It is the "early version" of a bigger idea, **LifeQuest** (a life-as-an-RPG system kept in an
Obsidian vault). Live at **hq.ridwansharif.com**, self-hosted on a home server, with an
Android app. Built by Ridwan with Claude (Claude Code).

Status legend: ✅ shipped · 🧪 built, not yet used for real · ⬜ planned · 💡 idea

---

## Timeline

| Date | Round | What shipped | Why |
|---|---|---|---|
| 2026-10-06 | **Plan** | Data model + plan, cherry-picking the task board from the ARCNIR agency site and quests/habits from the LifeQuest vault | Reuse what already exists instead of starting from zero |
| 2026-11-21 | **Rescope → simple tracker** | Quick capture ("call dentist tomorrow 3pm" → dated, timed task), Inbox, repeating tasks, Today list, habits, Quests board, renamed **HQ** | The full LifeQuest vision was too big to start with; a tracker you actually use comes first |
| 2026-11-21 | **Reminders** | Timed reminders, web push notifications, installable web app | A task list you have to remember to open doesn't help ADHD |
| 2026-11-27 | **Live** | Self-hosted on the home server (Docker: web + Postgres + backups + ticker), public through Cloudflare Tunnel, 73 quests imported from the LifeQuest vault, ARCNIR work tasks imported | Own the data; no monthly cloud bill |
| 2026-11-28 | **Redesign R1–R3** | Personal / Work **spaces** (Work rests after hours), full-screen **focus timer**, XP + levels + reward screen, overdue tasks as **bosses**, three home views (Hybrid default, Quest, Cockpit), switchable in Settings | First version "worked but didn't motivate". Asked for something ADHD-friendly that makes you *want* to use it and sometimes forces you forward |
| 2026-11-28 | **R4 + R5** | Reminders that **nag until answered** (Done / Start / limited Snooze), focus check-ins, Telegram ✅ receipt for every finished task, Telegram settings in-app, full **Feed** of everything HQ did and said | "The app itself should push me, Telegram is the backup and the double-validation" |
| 2026-11-28 | **Features** | **ARCNIR import** (my open agency tasks, read-only, hourly), **weekly review** (+30 XP, picks ⭐ focus tasks), 🎤 voice + 📷 photo capture, **Google Calendar** both ways (built; setup with Google pending), privacy page | Work tasks and calendar shouldn't live in a second place |
| 2026-11-28 | **R6 Android app** | Native app: reminders ring like an **alarm clock over the lock screen**, **focus lock** blocks chosen apps during a focus timer, Now widget | A website can't wake a locked phone or block YouTube |
| 2026-11-29 | **ADHD round** | Expandable **Details** on every task (first tiny step, why, what I need, energy, reward, heads-up), **tick lists** + ✨ Break it down, **Routines**, shared **Clipboard** (phone ⇄ PC), **key phrases** (`~30m`, `@low`, `now!`, `list:`, your own words), **energy matching**, **waiting mode**, "In 15 min…" **heads-ups**, shrinking-disk timer, **reward menu**, **streak freeze**, brighter board, PC **mini window**; Android 1.1: **Today** + **Quick add** widgets, opt-in **full-phone lockdown** with an instant **EMERGENCY** button | Asked for: widgets, more detail per task, checklists, readable status, safe lockdown, a clipboard between devices, and research-backed ADHD helpers |
| 2026-11-30 | **First real-phone use** | Widgets on the home screen, app installed | Feedback below became the next round |
| 2026-11-30 | **Widgets & voice** (Android 1.2, deployed same day) | **Search-bar Quick add** (tap → floating box, keyboard up, app never opens), **Clipboard** widget (bar + latest clips, tap to copy), **Feed** widget, **Today tabs** All · Personal · Work, real widget previews, **listening orb** that follows your voice (app + browser), fields grow while typing; in-app mic fixed | First round where the user directed the design after living with v1.1 |
| 2026-12-05 | **Accounts + outcomes + trackers** (deployed) | Multi-user foundation for the beta (every row owned, invite links, admin, export), "How did it go?" outcomes with abandon-reason and next steps, quest editing, the Track page (mood check-ins, water/meals/meds, custom + private trackers with reminders) | Beta prep + the user's list items 2–4 |
| 2026-12-05 | **Beta live: lifequest.arcnir.com** | Second copy on the same home server with its own database, secrets, backups and Cloudflare tunnel; invite-only accounts | Friends & family can start using it (Rakib first) |
| 2026-12-05 | **Watch bridge** (Android 1.3, APK published) | Fitbit Versa 4 support without an SDK: a **Today card** on the watch (reply done / done 2 / skip / snooze), a **media remote** for whatever plays on the phone (⏯ next back ±30 louder, "play spotify"), replies on HQ alarms; ⌚ Watch setup screen | The Versa 4 can't run apps and drops notification buttons — but it keeps **replies**, so replies became commands |
| 2026-12-05 | **Guided tour + Help manual** | First-run spotlight tour (per account, redo from Settings → Help) + a full plain-language manual at /help | A friend testing the beta couldn't tell what was what |
| 2026-12-06 | **Device list** | Settings → Account → **Signed in on**: every phone/computer on your account ("Chrome on Windows", "Pixel 7 · app"), last active, country; rename, or sign out a lost phone remotely. Existing sign-ins join the list automatically — nobody is logged out. Also closed a gap: a signed-out device is now refused everywhere, not just on page loads | From the multi-user explainer: sessions lived only in cookies, so there was no way to see or end one device |

## Decisions that shaped it

| Decision | Choice | Reason |
|---|---|---|
| Scope | Simple tracker first, LifeQuest later | Use it daily before building the dream version |
| Hosting | Own server, own Postgres, Cloudflare Tunnel | No recurring cost, data stays home |
| Source of truth | HQ database; the LifeQuest vault is a mirror | One place to edit |
| Home screen | Three views, Hybrid default (one thing now + bosses) | User picked "all of them, switchable" |
| Pushiness | Nag until answered, full-screen alarm, focus lock; Telegram as receipt + backup | User: "sometimes force me to move forward" |
| Android | Native WebView app (no Play Store, sideloaded) | Free; alarms/lock need native code |
| Lockdown | Allow-list + red EMERGENCY button, off by default | Must never block a real emergency; Android's own SOS always works |
| AI features | Free templates first (Break it down) | Avoid new recurring costs |
| Beta | Friends & family at lifequest.arcnir.com, own Telegram bot each | Deferred: "let me use it first" |
| Watch | Reply-as-command through the existing Android app (no ntfy, no server relay, no Telegram hop) | Versa 4 has no SDK; replies are the only way back from the watch, and they reach the phone directly |

---

## Round — "Widgets & voice" (requested + built 2026-11-30, from real-phone use)

User picked: **orb + strings** for voice, **floating box** for widget typing, **tabs** in the Today widget.

User's note: *"I didn't say what widgets I wanted — I wanted to see what you'd come up with.
Now I'll direct what I personally need."*

| # | Request | Design notes | Status |
|---|---|---|---|
| 1 | **Quick add = a search-bar-looking widget you type into** — capture a reminder the moment you remember it, without opening the app | Android widgets can't hold a real text box (a platform limit). Same trick as Google's search widget: the bar *looks* like a text field; tapping it pops up a small floating box over the home screen with the keyboard already up, type, Add, gone. The full app never opens. Mic button on the bar for voice | 🧪 |
| 2 | **Clear "I'm listening" feedback for voice** instead of a glowing button + red text | Two options from the user: **(1) sound waves** — 3+ strings vibrating; **(2) a ChatGPT-voice-style orb** that glows and changes size, with the strings. Can be driven by the real microphone level (Android reports it live), not just a looping animation | ⬜ Picked: orb + strings |
| 3 | **Text fields get bigger while you type** (app and the widget pop-up) | Focused field grows (larger text, taller box, soft glow) so typing feels emphasised | 🧪 |
| 4 | **Feed widget** — latest from the Telegram bot side: Seafile updates, last finished task, reminders | Uses HQ's Feed. Seafile/homelab messages arrive only after the SecondBrain bot hook is switched on (`deploy/secondbrain-bot-feed.md`, prepared, not applied yet) | 🧪 |
| 5 | **Clipboard widget** — one bar to add a clip + the last 2–3 clips, tap to copy | Bar works like #1 (pop-up box). Grows to show more clips when resized | 🧪 |
| 6 | **Swap between Personal and Work task lists, like a widget stack** | Two ways, can do both: tabs in the Today widget header (Personal · Work · All), and a per-widget space choice so two copies can sit in the launcher's own widget stack | 🧪 |
| 7 | (found) **Widget picker shows blank previews** | Add real preview pictures so you can see each widget before adding it | 🧪 |

### Bugs found on the real phone

| Bug | Cause | Fix | Status |
|---|---|---|---|
| 🎤 in the app says "Allow the microphone for HQ to dictate" and doesn't record | Inside the app, HQ used the browser's speech feature, which the app never gave microphone access | Use the phone's own speech recognizer in the app (it also gives the live sound level for #2) | 🧪 |

---

## Round — "Open to friends & family" (started 2026-12-01)

User: *"Make the app available to others, but the database still needs to be my server."*

| Decision | Choice | Why |
|---|---|---|
| Where | Separate beta copy at **lifequest.arcnir.com**, own database, same Kali server | A bug in the beta can never expose Ridwan's personal/ARCNIR data |
| Who | Invite links only | Home server; friends & family first (Rakib) |
| What | Core app + own Telegram bot; private integrations hidden | Keep it simple; Calendar later |

| Phase | What | Status |
|---|---|---|
| B1 | Accounts in the code: every row has an owner, every query limited to the signed-in person, cross-user leak tests | 🧪 30/30 isolation tests |
| B2 | Admin page + invite links, /join (pick own password), change password, data export, privacy note | 🧪 browser + 15/15 account tests |
| B3 | Beta copy on the server + Cloudflare tunnel for lifequest.arcnir.com + beta Android app | ✅ beta live 2026-12-05 (web); beta Android app ⬜ |
| B4 | Invite Rakib, collect feedback | ⬜ |

## Round — "Outcomes, trackers, ARCNIR write-back" (requested 2026-12-05)

User's list (in their order), with the design:

| # | Request | Design | Status |
|---|---|---|---|
| 1 | **Send tasks and task updates from HQ to ARCNIR** | Today HQ only *reads* ARCNIR (read-only login, on purpose). Writing back changes a live client system, so scope + access need the user's call first (what to send; a write-capable login on Neon or an ARCNIR API) | ⬜ needs decision |
| 2 | **Abandoned / not doing** for quests and tasks, **with a short reason**; **quest editing** | Outcome "abandoned" closes it with a required reason (shown on the item, in the Feed and the weekly review as "let go of"). Quests get an edit mode: title, description, campaign, priority; steps can be renamed, deleted, reordered. Also "Not doing it" right on the Now screen | 🧪 16/16 tests |
| 3 | **Outcomes:** complete · failed · alternative result · add next step · abandoned / no longer needed | One "how did it end?" control on tasks *and* quests. Done = full XP; **done differently** = full XP + what happened; **didn't work out** = small XP for trying + note; **abandoned** = 0 XP, reason required. Any outcome can add a **next step** (same quest/space). Reopen undoes it (XP reversed) | 🧪 |
| 4 | **Mood & energy log** (every change) + more metrics: mood, anger, sadness, anxiety, low mood, irritability, productivity… **Food & water** logger with reminders; **pee / poop**; a private personal tracker; **custom loggers** for others; **med reminders** | A general *Trackers* feature: scale (1–5 faces), count (+1), amount (with unit + daily target) and yes/no types, optional reminders (every N min in a window, or at set times; meds repeat until logged). Presets: a quick **Check-in** (all mood metrics in one sheet), Water, Meals, Pee, Poop, Meds. The energy picker logs to Energy each time it changes. The personal private tracker is a preset only on the owner's account; anyone can make their own private custom trackers. Private trackers never show in the Feed, widgets or anywhere shared | 🧪 18/18 tests + browser |

## Round — "Guided tour + manual" (requested + built 2026-12-05)

Trigger: the first beta tester (a friend) was confused — what is what, where things are, how to use it.

| Piece | What | Status |
|---|---|---|
| **Guided tour** | Starts by itself the first time anyone (owner or new invitee) opens the home screen. Dims the page and spotlights one thing at a time: add box, Details, 🎤, Personal/Work, level/XP, energy, the Now card, START, Not now / Not doing it, then each menu item. Phone layout skips sidebar-only items (14 steps vs 18). Skip anytime (Esc); keyboard ← → Enter. Remembered per account | 🧪 browser, desktop + phone size |
| **Help & manual** (`/help`) | Plain-language manual for the current version: Now screen, adding tasks + typing shortcuts table, finishing (outcomes), focus timer, XP/levels/bosses, Plan/Quests, Personal & Work, reminders, Track, Routines, Clipboard, Feed + weekly review, phone app, account & privacy, troubleshooting. Public (works signed out) | 🧪 |
| **Redo it later** | Settings → Help → "Take the guided tour again"; also in the Help page, Me page and a "Help & tour" sidebar item | 🧪 |

## Round — "Small fixes + screen time" (requested 2026-12-09)

User's list, worked in parts (budget: stop at 40% of the 5-hour meter):

| # | Request | Status |
|---|---|---|
| 1 | **Tomorrow** section in Plan, between Today and Next 7 days | 🧪 browser |
| 2 | **Edit daily habits** (rename, which days, space, delete) | 🧪 new Habits page + editor on a habit's page + "edit" on the home habit strip |
| 3 | **Customizable bottom bar** (phone): pick up to 4 pages + order, Me always last | 🧪 Settings → Bottom bar |
| 4 | **Bug:** after the last snooze, Start/Done didn't stop the alarm | 🛠 fixed (Android 1.5 + server): phone now silences alarms answered anywhere; not yet tested on a phone |
| 5 | **Remove the smart-watch stuff** from HQ | 🛠 Android 1.5 (builds; emulator not re-run) |
| 6 | **Screen time** judged against other apps | ⬜ next part — needs Android usage-access permission + new table + Track card |
| 7 | **HQ → ARCNIR write-back** (send/update tasks) | ⬜ not built — still needs your decision on scope + access |
| 8 | **Random reminders** (carried over from the Telegram bot): "randomly 5 times over 7 days" on any task + Settings → **Surprise nudges** (N a day, HQ picks something open) | 🧪 32 tests + browser (2026-12-12) |
| 9 | **In-app update popup** for the Android app | ⬜ designed, not built |

## Future plans

### Next up (decided, not built yet)

- **Beta Android app** — a second app build that points at lifequest.arcnir.com and installs next to HQ (own icon/name), downloadable from the beta's Settings.
- **Invite Rakib** to the beta and collect feedback (B4).
- ~~**Device list for sign-ins**~~ — ✅ built 2026-12-06 (see timeline).

### Waiting on a decision from you

- **Send tasks/updates from HQ to ARCNIR** (#1 of the 2026-12-05 list): what to send (status + subtask ticks / also create tasks / also comments) and how (a limited second Neon login, or ARCNIR's API).
- **Pi-hole flush** so lifequest.arcnir.com opens on home Wi-Fi now (`pihole reloaddns`), or just wait for the cache to expire.
- **Google Calendar setup** — Google Cloud branding + publish + OAuth client (you, when ready).
- **SecondBrain bot hook** (`deploy/secondbrain-bot-feed.md`) — prepared; feeds Seafile/homelab messages into the Feed widget once applied.

### Still to check on a real phone

- Alarm over the lock screen, heads-up notifications, tracker reminders, lockdown + 30 s early exit, voice orb with real speech, Fitbit watch bridge (Android 1.3).

### Ideas 💡

- **Per-person time zones** — today everyone shares Texas time (APP_TIMEZONE); matters if a beta friend lives elsewhere.
- **Time-guess check** — compare estimates with real focus minutes ("you usually take 1.5× your guess").
- **Brain-dump mode** — full-screen rapid capture, sort later.
- **Focus with a friend** (body doubling) — shared focus room; fits the beta.
- **NFC sticker** to end lockdown early (tap a sticker kept in another room).
- **Smart Break it down** with Claude (costs a little per use — only if wanted).
- **Telegram → HQ capture** and the full SecondBrain bot takeover (PLAN.md §6b).
- **Tracker widgets / watch** — log water or a mood check-in from the home screen or the Fitbit.
- **Cloudflare Access** in front of HQ before any "Ask Claude" page.

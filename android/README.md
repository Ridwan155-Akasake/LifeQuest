# HQ for Android

HQ in an app, plus what a website can't do on a phone:

| | What it does | Needs on the phone |
|---|---|---|
| **Full-screen alarms** | A reminder rings like an alarm clock over the lock screen, with Start / Done / Snooze. Unanswered → rings again every few minutes (HQ → Settings → Reminders). | Notifications, Full-screen alarms, Alarms & reminders, no battery limits |
| **Focus lock** | While a focus timer runs, the apps you pick (YouTube, games…) show a lock screen instead of opening. | Accessibility → **HQ focus lock** → On |
| **Lockdown** (1.1, opt-in) | While focusing, EVERY app is locked except an allow list (Phone, Messages, emergency/safety, keyboard, Settings, home screen always allowed). Red **EMERGENCY** button = instant unlock; quitting early otherwise = 30 s wait. Android's own emergency call / SOS always work. | Focus lock on + Settings → Android app → Lockdown |
| **Widgets** | **Now** (task + START), **Today** (✓ to finish, tap to open, tabs All · Personal · Work), **Quick add** (a search bar: tap → floating box to type or 🎤), **Clipboard** (bar + latest clips, tap to copy), **Feed** (done, reminders, Telegram/homelab). |
| **Voice** (1.2) | 🎤 in HQ or the floating box shows a glowing orb that follows your voice; words appear live. | Microphone (asked the first time) | Settings → Android app → Home-screen widgets (or long-press home → Widgets → HQ) |
| **Dictate / photo** | 🎤 uses the phone's speech recognizer; 📷 the camera or gallery. | — |

HQ → **Settings → Android app** (inside the app) shows each permission with a **Turn on** button,
the app picker for the focus lock, a **Test alarm** and **Sync alarms now**.

## Install / update

1. On the phone, signed in to HQ in Chrome: **Settings → Android app → download link**
   (`https://hq.ridwansharif.com/api/app/android`, owner only).
2. Open `hq.apk` → allow installs from Chrome once → Install. Updates install over it.
3. Open HQ from its icon, sign in, then Settings → Android app → turn everything on.

## How it works

- A WebView of `https://hq.ridwansharif.com`; the page talks to the phone through
  `window.HQNative` (`web/src/lib/native.ts`). Native code reuses the WebView's login cookie.
- Alarms: `GET /api/native/alarms` (reminders in the next 48 h) → exact alarms
  (`USE_EXACT_ALARM`, `setAlarmClock`). Synced on app start, when you leave the app, and every
  15 min (WorkManager). Done / Snooze / Start call `POST /api/push/action`, same as notifications.
- Widget: `GET /api/native/now`.
- Focus lock: an Accessibility service that only listens for "an app came to the front".

## Build (Windows)

The SDK comes from Android Studio; Java is **Amazon Corretto 21** (already this PC's `JAVA_HOME`).
Don't use Android Studio's bundled Java: since Rabbit 2 (2026.2) it is Java 25, and Gradle 8.7
only runs on Java ≤ 21. If you open this project in Android Studio, set
Settings → Build Tools → Gradle → **Gradle JDK = JAVA_HOME (Corretto 21)**.
Java on this PC chokes on the space in "Ridwan Sharif", so builds use a space-free temp folder:

```powershell
$env:JAVA_HOME = "C:\Program Files\Amazon Corretto\jdk21.0.8_9"
$t = "C:\Users\Public\hq-gradle-tmp"; $env:TEMP = $t; $env:TMP = $t
$env:JAVA_TOOL_OPTIONS = "-Djdk.net.unixdomain.tmpdir=$t -Djava.io.tmpdir=$t"
.\gradlew.bat assembleRelease          # → app/build/outputs/apk/release/app-release.apk
```

Then publish it: `scp app\build\outputs\apk\release\app-release.apk kali:hq/data/downloads/hq.apk`
and bump `versionCode` / `versionName` in `app/build.gradle.kts` first.

- Test against a dev server on this PC from the emulator: `-PhqUrl=http://10.0.2.2:3210`
  (use `next start`, not `next dev`: the dev server blocks scripts for non-localhost origins).
- Signed with this PC's debug key (`~/.android/debug.keystore`). Keep that file: an APK signed
  with a different key can't update the installed app.

## Tested (emulator, Android 14, 2026-11-28)

- ✅ Login + HQ inside the app, bridge status/permissions, app picker
- ✅ Exact alarm scheduled from HQ → phone locked & asleep → woke + full-screen alarm → **Done**
  completed the task in HQ (+XP) and cancelled the repeat
- ✅ Focus lock: START in HQ → opening YouTube showed the lock screen with time left
- ⚠️ Not yet on a real phone; dictation needs a phone with Google speech.

## Tested 1.2 (emulator, Android 14, 2026-11-30)

- ✅ In-app 🎤 → mic permission prompt → listening orb with the phone's recognizer running (green mic
  dot); silence ends cleanly back to the box (no real speech on the emulator)
- ✅ Widget picker shows real previews; Clipboard + Feed widgets pinned and drawn with data
- ✅ Clipboard bar → floating box (keyboard up) → Save → clip at the top of the widget; tap → "Copied"
- ✅ Today tabs: Work shows only Work tasks
- ✅ Quick add bar → "call mom tomorrow 6pm" → saved tomorrow 18:00, Personal, key phrase applied
- ⚠️ Not tested: real speech → words (emulator has no mic input), the orb on a real phone

## Tested 1.1 (emulator, Android 14, 2026-11-29)

- ✅ Settings → Android app → widget buttons → launcher "Add to home screen" dialog → Today +
  Quick add widgets drawn with real data
- ✅ Today widget ✓ → task done in HQ, row disappeared; tap a row → opens that task in the app
- ✅ Lockdown toggle (saves in HQ + phone) → START → Chrome locked (not on the block list), Phone
  dialer allowed; EMERGENCY → focus ended instantly, Chrome opens normally
- ⚠️ Not clicked through: the 30-second early exit, Quick add 🎤 (no speech on the emulator)
- Gotcha: `adb shell settings put secure enabled_accessibility_services …` is dropped when the
  app is force-stopped — run it again after (a real toggle in Settings stays on).

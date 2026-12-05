package com.ridwansharif.hq

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.RemoteInput
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.media.AudioManager
import android.media.MediaMetadata
import android.media.browse.MediaBrowser
import android.media.session.MediaController
import android.media.session.MediaSessionManager
import android.media.session.PlaybackState
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.service.notification.NotificationListenerService
import android.view.KeyEvent
import org.json.JSONArray
import org.json.JSONObject
import java.util.Calendar
import java.util.concurrent.Executors

/**
 * Fitbit watch bridge (Versa 4 has no SDK — see android/README "Watch").
 *
 * The Fitbit phone app forwards notifications to the watch but keeps only two actions: Reply
 * and Open on phone. Every other button (Done, Pause…) is dropped. So HQ posts notifications
 * that carry a Reply action, and treats the reply text (quick reply, emoji or voice) as a command:
 *   • Today card   — "done", "done 2", "skip", "snooze", "list", "open"
 *   • Media remote — "⏯", "next", "back", "+30", "-30", "louder", "quieter", "play spotify"
 *   • Alarms       — the alarm notification also takes "done" / "snooze" / "start"
 * Replies come straight back to this app on the phone: no server relay, no extra service.
 */
object Watch {
    const val CHANNEL = "watch_v1"
    const val TODAY_ID = 7101
    const val MEDIA_ID = 7102
    const val KEY = "cmd"
    const val EXTRA_TARGET = "target"
    const val ACTION_REPLY = "hq.watch.REPLY"
    const val ACTION_MORNING = "hq.watch.MORNING"
    const val IDLE = "🎵 Nothing playing"

    private val main = Handler(Looper.getMainLooper())

    fun channels(c: Context) {
        val nm = c.getSystemService(NotificationManager::class.java)
        if (nm.getNotificationChannel(CHANNEL) != null) return
        // Default importance: Fitbit skips silent / low-importance notifications.
        nm.createNotificationChannel(
            NotificationChannel(CHANNEL, "Watch cards", NotificationManager.IMPORTANCE_DEFAULT).apply {
                description = "Today card and media remote for your Fitbit — reply from the watch to control them"
                setShowBadge(false)
            },
        )
    }

    // ---------- settings ----------

    fun mediaAuto(c: Context) = Hq.prefs(c).getBoolean("watchMediaAuto", true)
    fun setMediaAuto(c: Context, on: Boolean) = Hq.prefs(c).edit().putBoolean("watchMediaAuto", on).apply()

    /** Minutes after midnight for the morning Today card, or -1 = off. */
    fun morningMin(c: Context) = Hq.prefs(c).getInt("watchMorning", 8 * 60)
    fun setMorningMin(c: Context, m: Int) {
        Hq.prefs(c).edit().putInt("watchMorning", m).apply()
        scheduleMorning(c)
    }

    fun listenerOn(c: Context): Boolean =
        android.provider.Settings.Secure.getString(c.contentResolver, "enabled_notification_listeners")
            ?.contains(ComponentName(c, WatchListener::class.java).flattenToString()) == true

    // ---------- the Reply action ----------

    /** A Reply action Fitbit will show quick replies for. `choices` = suggestions (phones / Wear OS). */
    fun reply(c: Context, target: String, choices: Array<CharSequence>, title: String? = null): Notification.Action {
        val pi = PendingIntent.getBroadcast(
            c,
            ("reply:$target").hashCode(),
            Intent(c, WatchReplyReceiver::class.java).setAction("$ACTION_REPLY.$target").putExtra(EXTRA_TARGET, target).putExtra(Alarms.EXTRA_TITLE, title),
            // Mutable: the system writes the reply text into the intent.
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE,
        )
        val input = RemoteInput.Builder(KEY).setLabel("Command").setChoices(choices).build()
        val b = Notification.Action.Builder(null, "Reply", pi).addRemoteInput(input).setAllowGeneratedReplies(false)
        if (Build.VERSION.SDK_INT >= 28) b.setSemanticAction(Notification.Action.SEMANTIC_ACTION_REPLY)
        return b.build()
    }

    private fun openApp(c: Context, code: Int, path: String = "/"): PendingIntent =
        PendingIntent.getActivity(
            c,
            code,
            Intent(c, MainActivity::class.java).putExtra("path", path).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

    private fun card(c: Context, title: String, lines: List<String>, target: String, choices: Array<CharSequence>, quiet: Boolean, open: PendingIntent): Notification {
        channels(c)
        val text = lines.joinToString("\n")
        return Notification.Builder(c, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat)
            .setContentTitle(title)
            .setContentText(lines.firstOrNull() ?: "")
            .setStyle(Notification.BigTextStyle().bigText(text))
            .setCategory(Notification.CATEGORY_MESSAGE)
            .setContentIntent(open)
            .setAutoCancel(false)
            .setOnlyAlertOnce(quiet)
            .addAction(reply(c, target, choices))
            .build()
    }

    // ---------- Today card ----------

    private val TODAY_CHOICES: Array<CharSequence> = arrayOf("done", "skip", "snooze", "list", "open")

    /** Fetch today's list from HQ and post / update the Today card. Off the main thread. */
    fun postToday(c: Context, status: String = "", quiet: Boolean = false) {
        val nm = c.getSystemService(NotificationManager::class.java)
        val r = Hq.request("/api/native/now")
        val lines = mutableListOf<String>()
        if (status.isNotBlank()) lines += status
        var title = "HQ · Today"
        when {
            r == null -> lines += "HQ is offline — try \"list\" again soon."
            r.first == 401 -> lines += "Open HQ on your phone and sign in."
            r.first != 200 -> lines += "HQ error ${r.first}."
            else -> {
                Hq.prefs(c).edit().putString("now", r.second).apply()
                val all = JSONObject(r.second).optJSONArray("list") ?: JSONArray()
                val skip = Hq.prefs(c).getInt("watchSkip", 0)
                val items = (0 until all.length()).map { all.getJSONObject(it) }.let { l ->
                    if (l.isEmpty()) l else { val k = skip % l.size; l.drop(k) + l.take(k) }
                }.take(5)
                Hq.prefs(c).edit().putString("watchIds", JSONArray(items.map { JSONObject().put("id", it.getString("id")).put("title", it.optString("title")) }).toString()).apply()
                if (items.isEmpty()) {
                    title = "HQ · All clear ✨"
                    lines += "Nothing left for now. Breathe."
                } else {
                    title = "▶ ${items[0].optString("title")}"
                    items[0].optString("reason").takeIf { it.isNotBlank() }?.let { lines += it }
                    items.drop(1).forEachIndexed { i, t -> lines += "${i + 2}. ${t.optString("title")}" }
                }
            }
        }
        lines += "↩ done · done 2 · skip · snooze · list"
        nm.notify(TODAY_ID, card(c, title, lines, "today", TODAY_CHOICES, quiet, openApp(c, TODAY_ID)))
    }

    private fun idAt(c: Context, n: Int): Pair<String, String>? = try {
        val a = JSONArray(Hq.prefs(c).getString("watchIds", "[]"))
        if (n in 1..a.length()) a.getJSONObject(n - 1).let { it.getString("id") to it.optString("title") } else null
    } catch (_: Exception) {
        null
    }

    private fun apiMsg(r: Pair<Int, String>?, ok: String): String = when {
        r == null -> "Offline — try again."
        r.first == 401 -> "Sign in to HQ on the phone first."
        r.first == 409 -> "No snoozes left — do it or start it."
        r.first !in 200..299 -> "HQ: ${r.second.take(60)}"
        else -> ok
    }

    fun todayCommand(c: Context, raw: String) {
        val s = Cmd.norm(raw)
        val num = Regex("\\d+").find(s)?.value?.toIntOrNull()
        val word = s.replace(Regex("\\d+"), "").trim()
        val status: String = when {
            word in Cmd.DONE || (word.isEmpty() && num != null) -> {
                val t = idAt(c, num ?: 1)
                if (t == null) "No task #${num ?: 1}." else {
                    val r = Hq.action("done", t.first)
                    if (r?.first in 200..299) Hq.prefs(c).edit().putInt("watchSkip", 0).apply()
                    Widget.refresh(c)
                    apiMsg(r, "✓ Done: ${t.second}")
                }
            }
            word in Cmd.SNOOZE -> idAt(c, num ?: 1)?.let { apiMsg(Hq.action("snooze", it.first), "⏰ Snoozed 15 min: ${it.second}") } ?: "Nothing to snooze."
            word in Cmd.SKIP -> {
                Hq.prefs(c).edit().putInt("watchSkip", Hq.prefs(c).getInt("watchSkip", 0) + 1).apply()
                "⏭ Skipped for now."
            }
            word in Cmd.START -> idAt(c, num ?: 1)?.let { t ->
                val r = Hq.action("start", t.first)
                Launch.app(c, Intent(c, MainActivity::class.java).putExtra("path", "/?start=${java.net.URLEncoder.encode(t.first, "UTF-8")}&t=${java.net.URLEncoder.encode(t.second, "UTF-8")}"))
                apiMsg(r, "▶ Started: ${t.second} — timer on phone")
            } ?: "Nothing to start."
            word in Cmd.OPEN -> {
                Launch.app(c, Intent(c, MainActivity::class.java))
                if (Launch.allowed(c)) "📱 Opening HQ on the phone." else "📱 Tap \"Open on phone\" on the watch (or allow HQ to display over other apps)."
            }
            word in Cmd.LIST || word.isEmpty() -> ""
            else -> "? \"${raw.take(20)}\" — try done, skip, snooze, list"
        }
        postToday(c, status, quiet = true)
    }

    // ---------- media remote ----------

    private val MEDIA_CHOICES: Array<CharSequence> = arrayOf("⏯", "next", "back", "+30", "-30")

    fun controllers(c: Context): List<MediaController> = try {
        c.getSystemService(MediaSessionManager::class.java).getActiveSessions(ComponentName(c, WatchListener::class.java))
    } catch (_: SecurityException) {
        emptyList()
    }

    private val PAUSEDISH = setOf(PlaybackState.STATE_PAUSED, PlaybackState.STATE_BUFFERING, PlaybackState.STATE_CONNECTING, PlaybackState.STATE_SKIPPING_TO_NEXT, PlaybackState.STATE_SKIPPING_TO_PREVIOUS, PlaybackState.STATE_FAST_FORWARDING, PlaybackState.STATE_REWINDING)

    /**
     * The session the lock screen would show: the playing one, else a paused one that still has
     * a track. Skips system placeholders (Bluetooth / phone-call sessions in ERROR or NONE).
     */
    fun current(c: Context): MediaController? {
        val l = controllers(c).filter { it.packageName != "com.android.server.telecom" && !it.packageName.endsWith(".bluetooth") }
        return l.firstOrNull { it.playbackState?.state == PlaybackState.STATE_PLAYING }
            ?: l.firstOrNull { it.playbackState?.state in PAUSEDISH && it.metadata?.getString(MediaMetadata.METADATA_KEY_TITLE) != null }
    }

    private fun appName(c: Context, pkg: String): String = try {
        c.packageManager.getApplicationLabel(c.packageManager.getApplicationInfo(pkg, 0)).toString()
    } catch (_: Exception) {
        pkg
    }

    private fun clock(ms: Long): String {
        val s = (ms / 1000).coerceAtLeast(0)
        return if (s >= 3600) "%d:%02d:%02d".format(s / 3600, s / 60 % 60, s % 60) else "%d:%02d".format(s / 60, s % 60)
    }

    private fun position(st: PlaybackState?): Long {
        if (st == null) return 0
        if (st.state != PlaybackState.STATE_PLAYING) return st.position
        return st.position + ((SystemClock.elapsedRealtime() - st.lastPositionUpdateTime) * st.playbackSpeed).toLong()
    }

    /** Post / update the media remote. `force` = post even when nothing is playing (shows how to start). */
    fun postMedia(c: Context, status: String = "", quiet: Boolean = true, force: Boolean = false) {
        val nm = c.getSystemService(NotificationManager::class.java)
        if (!listenerOn(c)) {
            if (force) nm.notify(MEDIA_ID, card(c, "🎵 Media remote", listOf("Turn on Notification access for HQ:", "phone → HQ → ⌚ Watch → Media access"), "media", MEDIA_CHOICES, false, openWatch(c)))
            return
        }
        val m = current(c)
        if (m == null && !force && status.isBlank()) {
            nm.cancel(MEDIA_ID)
            return
        }
        val lines = mutableListOf<String>()
        if (status.isNotBlank()) lines += status
        val title: String
        if (m == null) {
            title = IDLE
            lines += "↩ play · play <app> · players"
        } else {
            val md = m.metadata
            val st = m.playbackState
            val playing = st?.state == PlaybackState.STATE_PLAYING
            title = "${if (playing) "▶" else "⏸"} ${md?.getString(MediaMetadata.METADATA_KEY_TITLE) ?: appName(c, m.packageName)}"
            val who = md?.getString(MediaMetadata.METADATA_KEY_ARTIST) ?: md?.getString(MediaMetadata.METADATA_KEY_ALBUM)
            val dur = md?.getLong(MediaMetadata.METADATA_KEY_DURATION) ?: 0L
            lines += listOfNotNull(who, appName(c, m.packageName)).joinToString(" · ")
            if (dur > 0) lines += "${clock(position(st))} / ${clock(dur)}"
            lines += "↩ ⏯ · next · back · +30 · -30 · louder"
        }
        Hq.prefs(c).edit().putString("watchMediaKey", title).apply()
        nm.notify(MEDIA_ID, card(c, title, lines, "media", MEDIA_CHOICES, quiet, openWatch(c)))
    }

    fun openWatch(c: Context): PendingIntent = PendingIntent.getActivity(
        c,
        MEDIA_ID,
        Intent(c, WatchActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )

    private fun key(c: Context, code: Int) {
        val am = c.getSystemService(AudioManager::class.java)
        am.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, code))
        am.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_UP, code))
    }

    private fun seek(m: MediaController, deltaMs: Long) {
        val st = m.playbackState
        if (st != null && st.actions and PlaybackState.ACTION_SEEK_TO != 0L) {
            m.transportControls.seekTo((position(st) + deltaMs).coerceAtLeast(0))
        } else if (deltaMs > 0) m.transportControls.fastForward() else m.transportControls.rewind()
    }

    /** Returns true when the reply needs a little time (a player starting) before the card refreshes. */
    fun mediaCommand(c: Context, raw: String): Boolean {
        val s = Cmd.norm(raw)
        val m = current(c)
        var later = false
        val num = Regex("[+-]?\\d+").find(s)?.value?.toLongOrNull()
        val word = s.replace(Regex("[+-]?\\d+"), "").trim()
        val status: String = when {
            s.startsWith("play ") || s.startsWith("open ") || s.startsWith("start ") -> {
                later = true
                Players.start(c, s.substringAfter(' ').trim())
            }
            word in Cmd.PLAYERS -> "Players: " + Players.list(c).joinToString(", ") { it.second }.ifBlank { "none found" }
            word in Cmd.TOGGLE || word == "play" || word == "pause" -> {
                if (m == null) {
                    key(c, KeyEvent.KEYCODE_MEDIA_PLAY)
                    later = true
                    "▶ Resuming the last player…"
                } else {
                    val playing = m.playbackState?.state == PlaybackState.STATE_PLAYING
                    when {
                        word == "pause" || (word != "play" && playing) -> { m.transportControls.pause(); "⏸ Paused" }
                        else -> { m.transportControls.play(); "▶ Playing" }
                    }
                }
            }
            m == null -> "Nothing playing. ↩ play · play <app>"
            word in Cmd.NEXT -> { m.transportControls.skipToNext(); "⏭ Next" }
            word in Cmd.BACK -> { m.transportControls.skipToPrevious(); "⏮ Back" }
            word in Cmd.FWD || (word.isEmpty() && num != null && num > 0) -> { val n = (num ?: 30).coerceIn(1, 3600); seek(m, n * 1000); "⏩ +${n}s" }
            word in Cmd.RWD || (word.isEmpty() && num != null && num < 0) -> { val n = kotlin.math.abs(num ?: 30).coerceIn(1, 3600); seek(m, -n * 1000); "⏪ -${n}s" }
            word in Cmd.LOUDER -> { repeat(2) { m.adjustVolume(AudioManager.ADJUST_RAISE, 0) }; "🔊 Louder" }
            word in Cmd.QUIETER -> { repeat(2) { m.adjustVolume(AudioManager.ADJUST_LOWER, 0) }; "🔉 Quieter" }
            word == "stop" -> { m.transportControls.stop(); "⏹ Stopped" }
            else -> "? \"${raw.take(20)}\" — try ⏯ next back +30 -30"
        }
        // Let the player apply it, then show the new state.
        Thread.sleep(if (later) 4500 else 600)
        val hint = if (later && current(c)?.playbackState?.state != PlaybackState.STATE_PLAYING && !Launch.allowed(c))
            "\nDidn't start? Allow HQ to display over other apps (phone → HQ → ⌚ Watch)." else ""
        postMedia(c, status + hint, quiet = true, force = true)
        return later
    }

    /** Alarm notifications take replies too: done / snooze / start. */
    fun alarmCommand(c: Context, taskId: String, title: String, raw: String) {
        val w = Cmd.norm(raw).replace(Regex("\\d+"), "").trim()
        val action = when (w) {
            in Cmd.DONE -> "done"
            in Cmd.SNOOZE -> "snooze"
            in Cmd.START -> "start"
            else -> null
        }
        if (action == null) {
            postToday(c, "? \"${raw.take(20)}\" on \"$title\" — reply done / snooze / start", quiet = false)
            return
        }
        Answer.run(c, taskId, title, action) {}
    }

    // ---------- morning card ----------

    fun scheduleMorning(c: Context) {
        val am = c.getSystemService(AlarmManager::class.java)
        val pi = PendingIntent.getBroadcast(
            c,
            ACTION_MORNING.hashCode(),
            Intent(c, WatchReplyReceiver::class.java).setAction(ACTION_MORNING),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        am.cancel(pi)
        val m = morningMin(c)
        if (m < 0) return
        val cal = Calendar.getInstance().apply {
            set(Calendar.HOUR_OF_DAY, m / 60)
            set(Calendar.MINUTE, m % 60)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
            if (timeInMillis <= System.currentTimeMillis() + 30_000) add(Calendar.DAY_OF_YEAR, 1)
        }
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, cal.timeInMillis, pi)
    }

    fun runAsync(block: () -> Unit) = io.execute(block)

    fun later(ms: Long, block: () -> Unit) = main.postDelayed(block, ms)
}

private val io = Executors.newSingleThreadExecutor()

/** Words (and the emojis Fitbit offers) that mean each command. Lower-case, trimmed. */
object Cmd {
    val DONE = setOf("done", "d", "did it", "did", "yes", "y", "ok", "okay", "finished", "complete", "✅", "✔", "✔️", "☑️", "👍", "👌", "💪", "🎉")
    val SNOOZE = setOf("snooze", "later", "z", "zz", "not now", "⏰", "😴", "💤", "⏳")
    val SKIP = setOf("skip", "next", "n", "⏭", "⏭️", "👉", "➡️", "🙈")
    val START = setOf("start", "go", "begin", "focus", "▶", "▶️", "🚀", "🏃")
    val OPEN = setOf("open", "app", "phone", "📱")
    val LIST = setOf("list", "refresh", "today", "?", "hi", "hey", "show", "tasks", "🔄", "📋")
    val TOGGLE = setOf("⏯", "⏯️", "pp", "p", "toggle", "play pause", "playpause", "👍", "⏸", "⏸️", "▶", "▶️", "resume")
    val NEXT = setOf("next", "n", "skip", "⏭", "⏭️", "👉", "➡️", ">")
    val BACK = setOf("back", "b", "prev", "previous", "⏮", "⏮️", "👈", "⬅️", "<")
    val FWD = setOf("forward", "fwd", "ff", "⏩", "+")
    val RWD = setOf("rewind", "rw", "⏪", "-", "replay")
    val LOUDER = setOf("louder", "vol up", "volume up", "up", "🔊", "🔼")
    val QUIETER = setOf("quieter", "vol down", "volume down", "down", "softer", "🔉", "🔈", "🔽")
    val PLAYERS = setOf("players", "apps", "list", "?")

    /** "  Done!! " → "done", "+ 30" → "+30". Keeps emojis. */
    fun norm(s: String): String = s.lowercase().trim()
        .replace(Regex("[.!,;:\"']+"), "")
        .replace(Regex("([+-])\\s+(\\d)"), "$1$2")
        .replace(Regex("\\s+"), " ")
        .trim()
}

/** Starting a particular media app from the watch ("play spotify"). */
object Players {
    /** (package, label) of apps that offer playback to other apps (lock screen, car, watch). */
    fun list(c: Context): List<Pair<String, String>> = try {
        c.packageManager.queryIntentServices(Intent("android.media.browse.MediaBrowserService"), 0)
            .map { it.serviceInfo.packageName }
            .distinct()
            .filter { !it.endsWith(".bluetooth") && it != c.packageName }
            .map { it to c.packageManager.getApplicationLabel(c.packageManager.getApplicationInfo(it, 0)).toString() }
            .sortedBy { it.second.lowercase() }
    } catch (_: Exception) {
        emptyList()
    }

    private fun find(c: Context, name: String): Pair<String, String>? {
        val n = name.lowercase().replace(" ", "")
        if (n.isEmpty()) return null
        val all = list(c)
        val alias = mapOf("yt" to "youtube music", "ytm" to "youtube music", "music" to "youtube music", "pod" to "podcast", "book" to "audible")
        val want = alias[n]?.replace(" ", "") ?: n
        return all.firstOrNull { it.second.lowercase().replace(" ", "") == want }
            ?: all.firstOrNull { it.second.lowercase().replace(" ", "").startsWith(want) }
            ?: all.firstOrNull { it.second.lowercase().replace(" ", "").contains(want) }
    }

    /** Ask the app to resume playing without opening it; fall back to a media key + opening it. */
    fun start(c: Context, name: String): String {
        val p = find(c, name) ?: return "No player \"$name\". ↩ players"
        val (pkg, label) = p
        val svc = c.packageManager.queryIntentServices(Intent("android.media.browse.MediaBrowserService").setPackage(pkg), 0).firstOrNull()?.serviceInfo
        Watch.later(0) {
            if (svc == null) {
                fallback(c, pkg)
                return@later
            }
            var mb: MediaBrowser? = null
            mb = MediaBrowser(c, ComponentName(pkg, svc.name), object : MediaBrowser.ConnectionCallback() {
                override fun onConnected() {
                    try {
                        MediaController(c, mb!!.sessionToken).transportControls.play()
                    } catch (_: Exception) {
                        fallback(c, pkg)
                    }
                    Watch.later(4000) { try { mb?.disconnect() } catch (_: Exception) {} }
                }

                override fun onConnectionFailed() = fallback(c, pkg)
            }, null)
            try {
                mb.connect()
            } catch (_: Exception) {
                fallback(c, pkg)
            }
        }
        return "▶ Starting $label…"
    }

    /**
     * Many players (YouTube Music, Spotify) only let approved apps connect, and Android 12+ won't
     * let a player wake itself up from the background. So: bring the app to the front (needs
     * Launch.allowed), then press Play through the system — which Android does let players obey.
     */
    private fun fallback(c: Context, pkg: String) {
        val i = c.packageManager.getLaunchIntentForPackage(pkg) ?: return
        Launch.app(c, i)
        Watch.later(2500) {
            val am = c.getSystemService(AudioManager::class.java)
            am.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_MEDIA_PLAY))
            am.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_UP, KeyEvent.KEYCODE_MEDIA_PLAY))
        }
    }
}

/**
 * Opening an app from a watch reply. Android blocks background app launches unless HQ is
 * exempt: "Display over other apps" allowed, or HQ's Focus lock (accessibility) on. Otherwise
 * it silently doesn't open, and the card says how to fix it.
 */
object Launch {
    /** Can HQ open apps from the background? ("Display over other apps", or Focus lock on.) */
    fun allowed(c: Context): Boolean = android.provider.Settings.canDrawOverlays(c) || FocusLockService.enabled(c)

    fun app(c: Context, i: Intent) {
        try {
            c.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP))
        } catch (_: Exception) {}
    }
}

/** Every reply from the watch (and the morning card alarm) lands here. */
class WatchReplyReceiver : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) {
        val app = c.applicationContext
        if (i.action == Watch.ACTION_MORNING) {
            val p = goAsync()
            Watch.runAsync {
                try {
                    Watch.postToday(app, "☀️ Good morning", quiet = false)
                    Watch.scheduleMorning(app)
                } finally {
                    p.finish()
                }
            }
            return
        }
        val target = i.getStringExtra(Watch.EXTRA_TARGET) ?: return
        val text = RemoteInput.getResultsFromIntent(i)?.getCharSequence(Watch.KEY)?.toString().orEmpty()
        val p = goAsync()
        Watch.runAsync {
            try {
                when {
                    target == "today" -> Watch.todayCommand(app, text)
                    target == "media" -> Watch.mediaCommand(app, text)
                    target.startsWith("alarm:") -> Watch.alarmCommand(app, target.removePrefix("alarm:"), i.getStringExtra(Alarms.EXTRA_TITLE) ?: "", text)
                }
            } catch (e: Exception) {
                try { Watch.postToday(app, "Couldn't do that: ${e.message?.take(60)}", quiet = true) } catch (_: Exception) {}
            } finally {
                p.finish()
            }
        }
    }
}

/**
 * Notification access is how Android lets an app see and control what's playing (the same
 * sessions the lock screen shows). HQ reads no one's notifications — it only watches media.
 */
class WatchListener : NotificationListenerService() {
    private var sessions: MediaSessionManager? = null
    private val callbacks = mutableMapOf<MediaController, MediaController.Callback>()
    private val main = Handler(Looper.getMainLooper())
    private val update = Runnable { refresh() }

    private val changed = MediaSessionManager.OnActiveSessionsChangedListener { list -> watch(list.orEmpty()) }

    override fun onListenerConnected() {
        sessions = getSystemService(MediaSessionManager::class.java)
        try {
            sessions?.addOnActiveSessionsChangedListener(changed, ComponentName(this, WatchListener::class.java))
            watch(sessions?.getActiveSessions(ComponentName(this, WatchListener::class.java)).orEmpty())
        } catch (_: SecurityException) {}
    }

    override fun onListenerDisconnected() {
        try { sessions?.removeOnActiveSessionsChangedListener(changed) } catch (_: Exception) {}
        callbacks.forEach { (m, cb) -> m.unregisterCallback(cb) }
        callbacks.clear()
    }

    private fun watch(list: List<MediaController>) {
        callbacks.keys.filter { k -> list.none { it.sessionToken == k.sessionToken } }.forEach { k -> callbacks.remove(k)?.let { k.unregisterCallback(it) } }
        list.filter { m -> callbacks.keys.none { it.sessionToken == m.sessionToken } }.forEach { m ->
            val cb = object : MediaController.Callback() {
                override fun onMetadataChanged(metadata: MediaMetadata?) = soon()
                override fun onPlaybackStateChanged(state: PlaybackState?) = soon()
                override fun onSessionDestroyed() = soon()
            }
            m.registerCallback(cb, main)
            callbacks[m] = cb
        }
        soon()
    }

    /** Players fire many events in a burst — wait for them to settle. */
    private fun soon() {
        main.removeCallbacks(update)
        main.postDelayed(update, 1500)
    }

    /**
     * Auto mode: keep the remote on the watch while something is playing or paused, and drop it
     * when the player closes. Only re-posts when the title or play/pause changes, so the watch
     * isn't buzzed by position updates.
     */
    private fun refresh() {
        if (!Watch.mediaAuto(this)) return
        val c = applicationContext
        Watch.runAsync {
            val m = Watch.current(c)
            val shown = Hq.prefs(c).getString("watchMediaKey", null)
            if (m == null) {
                // Player closed: keep the remote on the watch (so "play <app>" still works), quietly.
                if (shown != null && shown != Watch.IDLE) Watch.postMedia(c, quiet = true, force = true)
                return@runAsync
            }
            val playing = m.playbackState?.state == PlaybackState.STATE_PLAYING
            val key = "${if (playing) "▶" else "⏸"} ${m.metadata?.getString(MediaMetadata.METADATA_KEY_TITLE) ?: m.packageName}"
            // First time something plays → alert once so it reaches the watch; after that, quiet updates.
            if (key != shown) Watch.postMedia(c, quiet = shown != null)
        }
    }
}

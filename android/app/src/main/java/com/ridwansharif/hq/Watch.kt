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
 *   • Alarms       — the alarm notification also takes "done" / "snooze" / "start"
 * Replies come straight back to this app on the phone: no server relay, no extra service.
 * (The media remote moved to the separate WristLink app in HQ 1.4.)
 */
object Watch {
    const val CHANNEL = "watch_v1"
    const val TODAY_ID = 7101
    const val OLD_MEDIA_ID = 7102 // 1.3's media card; cancelled on update
    const val KEY = "cmd"
    const val EXTRA_TARGET = "target"
    const val ACTION_REPLY = "hq.watch.REPLY"
    const val ACTION_MORNING = "hq.watch.MORNING"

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


    /** Minutes after midnight for the morning Today card, or -1 = off. */
    fun morningMin(c: Context) = Hq.prefs(c).getInt("watchMorning", 8 * 60)
    fun setMorningMin(c: Context, m: Int) {
        Hq.prefs(c).edit().putInt("watchMorning", m).apply()
        scheduleMorning(c)
    }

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

    /** "  Done!! " → "done", "+ 30" → "+30". Keeps emojis. */
    fun norm(s: String): String = s.lowercase().trim()
        .replace(Regex("[.!,;:\"']+"), "")
        .replace(Regex("([+-])\\s+(\\d)"), "$1$2")
        .replace(Regex("\\s+"), " ")
        .trim()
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

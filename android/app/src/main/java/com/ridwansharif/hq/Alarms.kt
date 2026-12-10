package com.ridwansharif.hq

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.os.Build
import org.json.JSONObject

/**
 * Alarm-style reminders. HQ's server says which tasks have a reminder coming up
 * (/api/native/alarms); each becomes an exact alarm. When it fires the phone rings over the
 * lock screen (AlarmActivity) and keeps re-ringing every few minutes until Done, Start or
 * Snooze — the same rules as HQ's web reminders, but impossible to miss.
 */
object Alarms {
    const val CHANNEL = "alarms_v1"
    const val MAX_NAGS = 24
    const val EXTRA_TASK = "taskId"
    const val EXTRA_TITLE = "title"
    const val EXTRA_BODY = "body"
    const val EXTRA_NAG = "nag"

    fun channels(c: Context) {
        val nm = c.getSystemService(NotificationManager::class.java)
        if (nm.getNotificationChannel(CHANNEL) != null) return
        val ch = NotificationChannel(CHANNEL, "Task alarms", NotificationManager.IMPORTANCE_HIGH).apply {
            description = "Reminders that ring like an alarm clock until you answer them"
            setSound(
                RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM),
                AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build(),
            )
            enableVibration(true)
            vibrationPattern = longArrayOf(0, 600, 300, 600, 300, 900)
            lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        }
        nm.createNotificationChannel(ch)
    }

    private fun alarmIntent(c: Context, taskId: String, title: String, body: String, nag: Int) =
        Intent(c, AlarmReceiver::class.java)
            .setAction(if (nag > 0) "hq.NAG.$taskId" else "hq.ALARM.$taskId")
            .putExtra(EXTRA_TASK, taskId)
            .putExtra(EXTRA_TITLE, title)
            .putExtra(EXTRA_BODY, body)
            .putExtra(EXTRA_NAG, nag)

    private fun code(taskId: String, nag: Boolean) = (if (nag) "$taskId#nag" else taskId).hashCode()

    /** Ring at `at` (epoch ms). nag > 0 = a repeat of an unanswered alarm. */
    fun schedule(c: Context, taskId: String, title: String, body: String, at: Long, nag: Int = 0) {
        if (at < System.currentTimeMillis() - 60_000) return
        val am = c.getSystemService(AlarmManager::class.java)
        val pi = PendingIntent.getBroadcast(c, code(taskId, nag > 0), alarmIntent(c, taskId, title, body, nag), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val show = PendingIntent.getActivity(c, 1, Intent(c, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        if (Build.VERSION.SDK_INT >= 31 && !am.canScheduleExactAlarms()) {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
        } else {
            am.setAlarmClock(AlarmManager.AlarmClockInfo(at, show), pi)
        }
    }

    private fun cancel(c: Context, taskId: String, nag: Boolean) {
        val am = c.getSystemService(AlarmManager::class.java)
        val i = Intent(c, AlarmReceiver::class.java).setAction(if (nag) "hq.NAG.$taskId" else "hq.ALARM.$taskId")
        PendingIntent.getBroadcast(c, code(taskId, nag), i, PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE)?.let {
            am.cancel(it)
            it.cancel()
        }
    }

    /** Answered (Done / Start / Snooze): stop ringing, no more repeats. */
    fun answered(c: Context, taskId: String) {
        cancel(c, taskId, nag = true)
        val prefs = Hq.prefs(c)
        prefs.edit().putStringSet("ringing", prefs.getStringSet("ringing", emptySet()).orEmpty() - taskId).apply()
        c.getSystemService(NotificationManager::class.java).cancel(taskId.hashCode())
        AlarmActivity.stopIfShowing(taskId)
    }

    /** Pull upcoming reminders from HQ and (re)schedule them. Off the main thread. */
    fun sync(c: Context): Boolean {
        val r = Hq.request("/api/native/alarms") ?: return false
        if (r.first != 200) return false
        val j = JSONObject(r.second)
        val prefs = Hq.prefs(c)
        prefs.edit().putInt("everyMin", j.optInt("everyMin", 5)).putBoolean("nag", j.optBoolean("nag", true)).apply()
        val arr = j.getJSONArray("alarms")
        val now = mutableSetOf<String>()
        for (i in 0 until arr.length()) {
            val a = arr.getJSONObject(i)
            val id = a.getString("taskId")
            schedule(c, id, a.getString("title"), a.optString("body"), a.getLong("at"))
            now += id
        }
        // Reminders that were moved off, finished or deleted in HQ: drop their alarm.
        (prefs.getStringSet("scheduled", emptySet()).orEmpty() - now).forEach { cancel(c, it, nag = false) }
        // Alarms this phone keeps re-ringing that were answered elsewhere (done/started in the app,
        // on the web, by Telegram): silence them. Older servers don't send "nagging" → skip.
        j.optJSONArray("nagging")?.let { arr2 ->
            val waiting = (0 until arr2.length()).map { arr2.getString(it) }.toSet()
            (prefs.getStringSet("ringing", emptySet()).orEmpty() - waiting - now).forEach { answered(c, it) }
        }
        prefs.edit().putStringSet("scheduled", now).putLong("syncedAt", System.currentTimeMillis()).apply()
        return true
    }

    /** Show the alarm: full-screen over the lock screen, heads-up otherwise. Then arm the next repeat. */
    fun ring(c: Context, taskId: String, title: String, body: String, nag: Int) {
        channels(c)
        val full = PendingIntent.getActivity(
            c,
            code(taskId, false),
            Intent(c, AlarmActivity::class.java).putExtra(EXTRA_TASK, taskId).putExtra(EXTRA_TITLE, title).putExtra(EXTRA_BODY, body).putExtra(EXTRA_NAG, nag)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_USER_ACTION),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        fun act(action: String, label: String) = Notification.Action.Builder(
            null,
            label,
            PendingIntent.getBroadcast(
                c,
                (taskId + action).hashCode(),
                Intent(c, ActionReceiver::class.java).setAction("hq.$action.$taskId").putExtra(EXTRA_TASK, taskId).putExtra("action", action).putExtra(EXTRA_TITLE, title),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            ),
        ).build()
        val n = Notification.Builder(c, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat)
            .setContentTitle(title)
            .setContentText(if (nag > 0) "Reminder ${nag + 1} — still waiting" else body.ifBlank { "HQ reminder" })
            .setCategory(Notification.CATEGORY_ALARM)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setFullScreenIntent(full, true)
            .setContentIntent(full)
            .setOngoing(true)
            .setAutoCancel(false)
            .addAction(act("done", "✓ Done"))
            .addAction(act("start", "▶ Start"))
            .addAction(act("snooze", "Snooze"))
            .build()
        c.getSystemService(NotificationManager::class.java).notify(taskId.hashCode(), n)

        val prefs = Hq.prefs(c)
        if (taskId != "test-alarm" && prefs.getBoolean("nag", true) && nag < MAX_NAGS) {
            val every = prefs.getInt("everyMin", 5).coerceIn(2, 60)
            schedule(c, taskId, title, body, System.currentTimeMillis() + every * 60_000L, nag + 1)
            prefs.edit().putStringSet("ringing", prefs.getStringSet("ringing", emptySet()).orEmpty() + taskId).apply()
        }
    }

    /** Fire a test alarm in a few seconds (Settings → Android app → Test). */
    fun test(c: Context) = schedule(c, "test-alarm", "HQ test alarm", "If this rang over your lock screen, alarms work.", System.currentTimeMillis() + 5_000)
}

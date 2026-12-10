package com.ridwansharif.hq

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.widget.Toast
import java.util.concurrent.Executors

private val io = Executors.newSingleThreadExecutor()

/** An alarm time arrived → ring. */
class AlarmReceiver : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) {
        val id = i.getStringExtra(Alarms.EXTRA_TASK) ?: return
        Alarms.ring(c, id, i.getStringExtra(Alarms.EXTRA_TITLE) ?: "HQ", i.getStringExtra(Alarms.EXTRA_BODY) ?: "", i.getIntExtra(Alarms.EXTRA_NAG, 0))
    }
}

/** Buttons on the alarm notification: done / start / snooze. */
class ActionReceiver : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) {
        val id = i.getStringExtra(Alarms.EXTRA_TASK) ?: return
        val action = i.getStringExtra("action") ?: return
        val title = i.getStringExtra(Alarms.EXTRA_TITLE) ?: ""
        Answer.run(c.applicationContext, id, title, action) { msg -> Toast.makeText(c.applicationContext, msg, Toast.LENGTH_LONG).show() }
    }
}

/** After a reboot or an app update, alarms are gone: fetch and set them again. */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) {
        SyncWorker.schedule(c)
        SyncWorker.now(c)
        clearOldWatch(c)
    }
}

/**
 * One way to answer an alarm, wherever the tap came from (alarm screen or notification).
 * Calls HQ, then stops the ringing. Snooze can be refused (none left) → keeps ringing.
 */
object Answer {
    fun run(c: Context, taskId: String, title: String, action: String, done: (String) -> Unit) {
        val main = android.os.Handler(android.os.Looper.getMainLooper())
        if (taskId == "test-alarm") {
            Alarms.answered(c, taskId)
            main.post { done("Test alarm: $action works.") }
            if (action == "start") open(c, "/")
            return
        }
        if (action == "start") {
            Alarms.answered(c, taskId)
            open(c, "/?start=${java.net.URLEncoder.encode(taskId, "UTF-8")}&t=${java.net.URLEncoder.encode(title, "UTF-8")}")
        }
        io.execute {
            val r = Hq.action(action, taskId)
            val msg = when {
                r == null -> "Offline — try again in a moment."
                r.first == 401 -> "Open HQ and sign in first."
                r.first == 409 -> "No snoozes left. Start it or finish it."
                r.first !in 200..299 -> "HQ said: ${r.second.take(120)}"
                action == "done" -> "Done ✓  Nice."
                action == "snooze" -> "Snoozed 15 min."
                else -> ""
            }
            if (r != null && r.first in 200..299 && action != "start") {
                Alarms.answered(c, taskId)
                if (action == "snooze") Alarms.schedule(c, taskId, title, "Snoozed reminder", System.currentTimeMillis() + 15 * 60_000L)
            }
            Widget.refresh(c)
            if (msg.isNotEmpty()) main.post { done(msg) }
        }
    }

    fun open(c: Context, path: String) {
        c.startActivity(Intent(c, MainActivity::class.java).putExtra("path", path).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP))
    }
}

/** 1.3–1.4 had a Fitbit watch bridge (Today card 7101, media card 7102, channel watch_v1); removed in 1.5. */
fun clearOldWatch(c: Context) {
    val nm = c.getSystemService(android.app.NotificationManager::class.java)
    nm.cancel(7101)
    nm.cancel(7102)
    nm.deleteNotificationChannel("watch_v1")
}

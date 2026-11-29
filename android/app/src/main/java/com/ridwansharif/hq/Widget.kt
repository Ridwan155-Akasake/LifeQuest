package com.ridwansharif.hq

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.RemoteViews
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import org.json.JSONObject
import java.net.URLEncoder
import java.util.concurrent.TimeUnit

/** Home-screen widget: your NOW task and a START button. */
class NowWidget : AppWidgetProvider() {
    override fun onUpdate(c: Context, m: AppWidgetManager, ids: IntArray) {
        Widget.render(c, m, ids)
        SyncWorker.now(c)
    }
}

object Widget {
    /** Fetch the NOW task from HQ, store it, redraw. Off the main thread. */
    fun refresh(c: Context) {
        val r = Hq.request("/api/native/now")
        if (r != null && r.first == 200) Hq.prefs(c).edit().putString("now", r.second).apply()
        val m = AppWidgetManager.getInstance(c)
        render(c, m, m.getAppWidgetIds(ComponentName(c, NowWidget::class.java)))
        TodayWidgets.refreshAll(c)
    }

    private fun open(c: Context, path: String, code: Int): PendingIntent =
        PendingIntent.getActivity(
            c,
            code,
            Intent(c, MainActivity::class.java).setData(Uri.parse("hq://open$path")).putExtra("path", path).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

    fun render(c: Context, m: AppWidgetManager, ids: IntArray) {
        if (ids.isEmpty()) return
        val j = try {
            JSONObject(Hq.prefs(c).getString("now", "{}") ?: "{}")
        } catch (_: Exception) {
            JSONObject()
        }
        val now = j.optJSONObject("now")
        val v = RemoteViews(c.packageName, R.layout.widget_now)
        if (now != null) {
            v.setTextViewText(R.id.label, "NOW · LV ${j.optInt("level", 1)} · 🔥${j.optInt("streak", 0)}")
            v.setTextViewText(R.id.title, now.optString("title"))
            v.setTextViewText(R.id.reason, now.optString("reason"))
            val path = "/?start=${URLEncoder.encode(now.optString("id"), "UTF-8")}&t=${URLEncoder.encode(now.optString("title"), "UTF-8")}"
            v.setOnClickPendingIntent(R.id.start, open(c, path, 2))
        } else {
            v.setTextViewText(R.id.label, "NOW")
            v.setTextViewText(R.id.title, if (j.has("now")) "All clear. Breathe." else "Open HQ to sync")
            v.setTextViewText(R.id.reason, "")
            v.setOnClickPendingIntent(R.id.start, open(c, "/", 3))
        }
        v.setOnClickPendingIntent(R.id.root, open(c, "/", 4))
        m.updateAppWidget(ids, v)
    }
}

/** Every 15 min (and on demand): refresh alarms + the widget. */
class SyncWorker(c: Context, p: WorkerParameters) : Worker(c, p) {
    override fun doWork(): Result {
        val ok = Alarms.sync(applicationContext)
        Widget.refresh(applicationContext)
        return if (ok) Result.success() else Result.retry()
    }

    companion object {
        private val net = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()

        fun schedule(c: Context) {
            WorkManager.getInstance(c).enqueueUniquePeriodicWork(
                "hq-sync",
                ExistingPeriodicWorkPolicy.KEEP,
                PeriodicWorkRequestBuilder<SyncWorker>(15, TimeUnit.MINUTES).setConstraints(net).build(),
            )
        }

        fun now(c: Context) {
            WorkManager.getInstance(c).enqueueUniqueWork("hq-sync-now", ExistingWorkPolicy.REPLACE, OneTimeWorkRequestBuilder<SyncWorker>().setConstraints(net).build())
        }
    }
}

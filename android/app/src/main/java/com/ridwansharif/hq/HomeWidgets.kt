package com.ridwansharif.hq

import android.app.Activity
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.BroadcastReceiver
import android.content.ClipData
import android.content.ClipboardManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.widget.RemoteViews
import android.widget.RemoteViewsService
import android.widget.Toast
import org.json.JSONArray
import org.json.JSONObject
import java.net.URLEncoder

/**
 * Home-screen widgets (besides NowWidget in Widget.kt). All read the same cached JSON from
 * /api/native/now (refreshed every 15 min, after every change made from a widget, and when
 * the app goes to the background).
 *  - TodayWidget: next tasks with ✓, tabs All · Personal · Work (per widget)
 *  - QuickWidget: a search bar → floating box to type or say a reminder
 *  - ClipWidget: a bar to share text + the latest clips (tap = copy)
 *  - FeedWidget: the latest Feed entries (done, reminders, Telegram / homelab messages)
 */
class TodayWidget : AppWidgetProvider() {
    override fun onUpdate(c: Context, m: AppWidgetManager, ids: IntArray) {
        HomeWidgets.renderToday(c, m, ids)
        SyncWorker.now(c)
    }
}

class QuickWidget : AppWidgetProvider() {
    override fun onUpdate(c: Context, m: AppWidgetManager, ids: IntArray) {
        val v = RemoteViews(c.packageName, R.layout.widget_quick)
        v.setOnClickPendingIntent(R.id.bar, HomeWidgets.capture(c, "task", false, 21))
        v.setOnClickPendingIntent(R.id.mic, HomeWidgets.capture(c, "task", true, 22))
        m.updateAppWidget(ids, v)
    }
}

class ClipWidget : AppWidgetProvider() {
    override fun onUpdate(c: Context, m: AppWidgetManager, ids: IntArray) {
        HomeWidgets.renderList(c, m, ids, "clips")
        SyncWorker.now(c)
    }
}

class FeedWidget : AppWidgetProvider() {
    override fun onUpdate(c: Context, m: AppWidgetManager, ids: IntArray) {
        HomeWidgets.renderList(c, m, ids, "feed")
        SyncWorker.now(c)
    }
}

/** Today widget tab tap: remember the tab for that widget and redraw it. */
class WidgetTabReceiver : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) {
        val id = i.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, -1)
        val tab = i.getStringExtra("tab") ?: return
        if (id < 0) return
        Hq.prefs(c).edit().putString("tab_$id", tab).apply()
        HomeWidgets.renderToday(c, AppWidgetManager.getInstance(c), intArrayOf(id))
    }
}

object HomeWidgets {
    fun data(c: Context): JSONObject = try {
        JSONObject(Hq.prefs(c).getString("now", "{}") ?: "{}")
    } catch (_: Exception) {
        JSONObject()
    }

    fun openApp(c: Context, path: String, code: Int): PendingIntent =
        PendingIntent.getActivity(
            c,
            code,
            Intent(c, MainActivity::class.java).setData(Uri.parse("hq://open$path")).putExtra("path", path).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

    fun capture(c: Context, mode: String, voice: Boolean, code: Int): PendingIntent =
        PendingIntent.getActivity(
            c,
            code,
            Intent(c, QuickCaptureActivity::class.java).putExtra("mode", mode).putExtra("voice", voice).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

    /** One mutable template per list; rows fill in what to do (done / open / copy). */
    private fun template(c: Context, code: Int): PendingIntent =
        PendingIntent.getActivity(c, code, Intent(c, WidgetActionActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE)

    private fun adapter(c: Context, v: RemoteViews, id: Int, type: String) {
        val svc = Intent(c, ListWidgetService::class.java).putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id).putExtra("type", type)
        svc.data = Uri.parse(svc.toUri(Intent.URI_INTENT_SCHEME))
        v.setRemoteAdapter(R.id.list, svc)
        v.setEmptyView(R.id.list, R.id.empty)
    }

    fun tabOf(c: Context, id: Int) = Hq.prefs(c).getString("tab_$id", "all") ?: "all"

    fun renderToday(c: Context, m: AppWidgetManager, ids: IntArray) {
        if (ids.isEmpty()) return
        val j = data(c)
        val counts = j.optJSONObject("counts")
        val spaces = j.optJSONArray("spaces") ?: JSONArray()
        val tabIds = intArrayOf(R.id.tab0, R.id.tab1, R.id.tab2, R.id.tab3)
        for (id in ids) {
            val v = RemoteViews(c.packageName, R.layout.widget_today)
            val tab = tabOf(c, id)
            val overdue = counts?.optInt("overdue", 0) ?: 0
            v.setTextViewText(R.id.header, "${counts?.optInt("today", 0) ?: 0} due${if (overdue > 0) " · ⚔ $overdue" else ""}")
            // Tabs: All + up to 3 spaces.
            val keys = mutableListOf("all" to "All")
            for (i in 0 until minOf(3, spaces.length())) spaces.optJSONObject(i)?.let { keys += it.optString("slug") to it.optString("name") }
            for ((n, tid) in tabIds.withIndex()) {
                if (n >= keys.size) {
                    v.setViewVisibility(tid, View.GONE)
                    continue
                }
                val (key, name) = keys[n]
                v.setViewVisibility(tid, View.VISIBLE)
                v.setTextViewText(tid, name)
                v.setInt(tid, "setBackgroundResource", if (key == tab) R.drawable.tab_on else R.drawable.tab_off)
                v.setTextColor(tid, if (key == tab) 0xFF1B0D00.toInt() else 0xFF9AA6D6.toInt())
                val pi = PendingIntent.getBroadcast(
                    c,
                    id * 10 + n,
                    Intent(c, WidgetTabReceiver::class.java).setAction("hq.TAB.$id.$key").putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id).putExtra("tab", key),
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
                )
                v.setOnClickPendingIntent(tid, pi)
            }
            adapter(c, v, id, "today")
            v.setPendingIntentTemplate(R.id.list, template(c, 30))
            v.setOnClickPendingIntent(R.id.add, capture(c, "task", false, 32))
            m.updateAppWidget(id, v)
        }
        m.notifyAppWidgetViewDataChanged(ids, R.id.list)
    }

    fun renderList(c: Context, m: AppWidgetManager, ids: IntArray, type: String) {
        if (ids.isEmpty()) return
        for (id in ids) {
            val v = RemoteViews(c.packageName, if (type == "feed") R.layout.widget_feed else R.layout.widget_clip)
            adapter(c, v, id, type)
            v.setPendingIntentTemplate(R.id.list, template(c, if (type == "feed") 40 else 50))
            if (type == "feed") v.setOnClickPendingIntent(R.id.header, openApp(c, "/feed", 41))
            else {
                v.setOnClickPendingIntent(R.id.bar, capture(c, "clip", false, 51))
                v.setOnClickPendingIntent(R.id.mic, capture(c, "clip", true, 52))
            }
            m.updateAppWidget(id, v)
        }
        m.notifyAppWidgetViewDataChanged(ids, R.id.list)
    }

    fun refreshAll(c: Context) {
        val m = AppWidgetManager.getInstance(c)
        renderToday(c, m, m.getAppWidgetIds(ComponentName(c, TodayWidget::class.java)))
        renderList(c, m, m.getAppWidgetIds(ComponentName(c, ClipWidget::class.java)), "clips")
        renderList(c, m, m.getAppWidgetIds(ComponentName(c, FeedWidget::class.java)), "feed")
    }

    private val ICON = mapOf(
        "task.completed" to "✅", "receipt" to "✅", "boss.defeated" to "⚔️", "reminder" to "⏰", "nag" to "🔔",
        "focus.ended" to "🎯", "checkin" to "🎯", "telegram.in" to "💬", "telegram.out" to "📤", "alert" to "🚨",
        "digest" to "☀️", "routine.done" to "☑", "review.done" to "🗓", "habit.checked" to "🔁", "task.created" to "＋",
    )

    fun icon(type: String) = ICON[type] ?: "•"
}

class ListWidgetService : RemoteViewsService() {
    override fun onGetViewFactory(intent: Intent): RemoteViewsFactory =
        Factory(applicationContext, intent.getStringExtra("type") ?: "today", intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, -1))

    private class Factory(private val c: Context, private val type: String, private val widgetId: Int) : RemoteViewsFactory {
        private var rows = JSONArray()

        override fun onCreate() {}

        override fun onDataSetChanged() {
            val j = HomeWidgets.data(c)
            rows = when (type) {
                "feed" -> j.optJSONArray("feed")
                "clips" -> j.optJSONArray("clips")
                else -> j.optJSONObject("lists")?.optJSONArray(HomeWidgets.tabOf(c, widgetId)) ?: j.optJSONArray("list")
            } ?: JSONArray()
        }

        override fun onDestroy() {}

        override fun getCount() = minOf(rows.length(), if (type == "today") 8 else 6)

        override fun getViewAt(i: Int): RemoteViews {
            val r = rows.optJSONObject(i) ?: return RemoteViews(c.packageName, R.layout.widget_today_row)
            return when (type) {
                "feed" -> RemoteViews(c.packageName, R.layout.widget_feed_row).apply {
                    setTextViewText(R.id.icon, HomeWidgets.icon(r.optString("type")))
                    setTextViewText(R.id.title, r.optString("text"))
                    setTextViewText(R.id.reason, listOf(r.optString("time"), if (r.isNull("body")) "" else r.optString("body").lineSequence().firstOrNull().orEmpty()).filter { it.isNotBlank() }.joinToString(" · "))
                    setOnClickFillInIntent(R.id.row, Intent().putExtra("op", "open").putExtra("path", "/feed"))
                }
                "clips" -> RemoteViews(c.packageName, R.layout.widget_clip_row).apply {
                    setTextViewText(R.id.title, r.optString("text"))
                    setOnClickFillInIntent(R.id.row, Intent().putExtra("op", "copy").putExtra("text", r.optString("text")))
                }
                else -> RemoteViews(c.packageName, R.layout.widget_today_row).apply {
                    setTextViewText(R.id.title, r.optString("title"))
                    setTextViewText(R.id.reason, r.optString("reason"))
                    val id = r.optString("id")
                    setOnClickFillInIntent(R.id.done, Intent().putExtra("op", "done").putExtra("taskId", id).putExtra("title", r.optString("title")))
                    setOnClickFillInIntent(R.id.text, Intent().putExtra("op", "open").putExtra("taskId", id).putExtra("kind", r.optString("kind")))
                }
            }
        }

        override fun getLoadingView(): RemoteViews? = null

        override fun getViewTypeCount() = 3

        override fun getItemId(i: Int) = i.toLong()

        override fun hasStableIds() = false
    }
}

/**
 * Runs a widget tap and closes at once (invisible): ✓ = mark done in HQ, a row = open it in
 * the app, a clip = copy it to the phone's clipboard.
 */
class WidgetActionActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val id = intent.getStringExtra("taskId")
        when (intent.getStringExtra("op")) {
            "done", "habit" -> if (id != null) {
                val title = intent.getStringExtra("title") ?: "Task"
                Toast.makeText(applicationContext, "✓ $title", Toast.LENGTH_SHORT).show()
                Thread {
                    val r = Hq.action("done", id)
                    if (r == null || r.first !in 200..299) {
                        android.os.Handler(mainLooper).post { Toast.makeText(applicationContext, "Couldn't reach HQ — open the app and try again", Toast.LENGTH_LONG).show() }
                    }
                    Widget.refresh(applicationContext)
                }.start()
            }
            "copy" -> {
                val t = intent.getStringExtra("text").orEmpty()
                getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("HQ clip", t))
                Toast.makeText(applicationContext, "📋 Copied", Toast.LENGTH_SHORT).show()
            }
            "open" -> {
                val path = intent.getStringExtra("path")
                    ?: if (id != null && intent.getStringExtra("kind") != "habit") "/task/${URLEncoder.encode(id, "UTF-8")}" else "/"
                startActivity(Intent(this, MainActivity::class.java).putExtra("path", path).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP))
            }
        }
        finish()
    }
}

package com.ridwansharif.hq

import android.app.Activity
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.widget.RemoteViews
import android.widget.RemoteViewsService
import android.widget.Toast
import org.json.JSONArray
import org.json.JSONObject
import java.net.URLEncoder

/** Home-screen widget: today's list (next 6) with a ✓ on each row. Tap a row to open it. */
class TodayWidget : AppWidgetProvider() {
    override fun onUpdate(c: Context, m: AppWidgetManager, ids: IntArray) {
        TodayWidgets.render(c, m, ids)
        SyncWorker.now(c)
    }
}

/** 1×1-ish widget: "+ Add" and 🎤 straight into HQ's capture box. */
class QuickWidget : AppWidgetProvider() {
    override fun onUpdate(c: Context, m: AppWidgetManager, ids: IntArray) {
        val v = RemoteViews(c.packageName, R.layout.widget_quick)
        v.setOnClickPendingIntent(R.id.add, TodayWidgets.openApp(c, "/?capture=1", 21))
        v.setOnClickPendingIntent(R.id.mic, TodayWidgets.openApp(c, "/?capture=1&dictate=1", 22))
        m.updateAppWidget(ids, v)
    }
}

object TodayWidgets {
    fun openApp(c: Context, path: String, code: Int): PendingIntent =
        PendingIntent.getActivity(
            c,
            code,
            Intent(c, MainActivity::class.java).setData(Uri.parse("hq://open$path")).putExtra("path", path).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

    fun items(c: Context): JSONArray = try {
        JSONObject(Hq.prefs(c).getString("now", "{}") ?: "{}").optJSONArray("list") ?: JSONArray()
    } catch (_: Exception) {
        JSONArray()
    }

    fun render(c: Context, m: AppWidgetManager, ids: IntArray) {
        if (ids.isEmpty()) return
        val j = try {
            JSONObject(Hq.prefs(c).getString("now", "{}") ?: "{}")
        } catch (_: Exception) {
            JSONObject()
        }
        val counts = j.optJSONObject("counts")
        for (id in ids) {
            val v = RemoteViews(c.packageName, R.layout.widget_today)
            v.setTextViewText(R.id.header, "TODAY · ${counts?.optInt("today", 0) ?: 0} due${if ((counts?.optInt("overdue", 0) ?: 0) > 0) " · ⚔ ${counts!!.optInt("overdue")}" else ""}")
            val svc = Intent(c, TodayWidgetService::class.java).putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id)
            svc.data = Uri.parse(svc.toUri(Intent.URI_INTENT_SCHEME))
            v.setRemoteAdapter(R.id.list, svc)
            v.setEmptyView(R.id.list, R.id.empty)
            // One template for every row; each row fills in op + taskId. Mutable so fill-ins apply.
            val template = PendingIntent.getActivity(
                c,
                30,
                Intent(c, WidgetActionActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE,
            )
            v.setPendingIntentTemplate(R.id.list, template)
            v.setOnClickPendingIntent(R.id.header, openApp(c, "/", 31))
            v.setOnClickPendingIntent(R.id.add, openApp(c, "/?capture=1", 32))
            m.updateAppWidget(id, v)
        }
        m.notifyAppWidgetViewDataChanged(ids, R.id.list)
    }

    fun refreshAll(c: Context) {
        val m = AppWidgetManager.getInstance(c)
        render(c, m, m.getAppWidgetIds(ComponentName(c, TodayWidget::class.java)))
    }
}

class TodayWidgetService : RemoteViewsService() {
    override fun onGetViewFactory(intent: Intent): RemoteViewsFactory = Factory(applicationContext)

    private class Factory(private val c: Context) : RemoteViewsFactory {
        private var rows = JSONArray()

        override fun onCreate() {}

        override fun onDataSetChanged() {
            rows = TodayWidgets.items(c)
        }

        override fun onDestroy() {}

        override fun getCount() = minOf(rows.length(), 6)

        override fun getViewAt(i: Int): RemoteViews {
            val r = rows.optJSONObject(i) ?: return RemoteViews(c.packageName, R.layout.widget_today_row)
            val v = RemoteViews(c.packageName, R.layout.widget_today_row)
            v.setTextViewText(R.id.title, r.optString("title"))
            v.setTextViewText(R.id.reason, r.optString("reason"))
            val id = r.optString("id")
            v.setOnClickFillInIntent(R.id.done, Intent().putExtra("op", if (r.optString("kind") == "habit") "habit" else "done").putExtra("taskId", id).putExtra("title", r.optString("title")))
            v.setOnClickFillInIntent(R.id.text, Intent().putExtra("op", "open").putExtra("taskId", id).putExtra("kind", r.optString("kind")))
            return v
        }

        override fun getLoadingView(): RemoteViews? = null

        override fun getViewTypeCount() = 1

        override fun getItemId(i: Int) = i.toLong()

        override fun hasStableIds() = false
    }
}

/**
 * Runs a widget tap and closes at once (invisible). ✓ = mark done in HQ (same endpoint as the
 * notification buttons) then refresh the widgets; a row tap opens that task in the app.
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
            "open" -> {
                val path = if (id != null && intent.getStringExtra("kind") != "habit") "/task/${URLEncoder.encode(id, "UTF-8")}" else "/"
                startActivity(Intent(this, MainActivity::class.java).putExtra("path", path).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP))
            }
        }
        finish()
    }
}

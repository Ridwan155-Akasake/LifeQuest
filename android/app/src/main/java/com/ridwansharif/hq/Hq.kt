package com.ridwansharif.hq

import android.content.Context
import android.content.SharedPreferences
import android.webkit.CookieManager
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/**
 * Talking to HQ from native code. The app's WebView holds the login cookie, so native
 * requests just reuse it — no second login, no extra tokens.
 */
object Hq {
    val base: String get() = BuildConfig.HQ_URL.trimEnd('/')

    fun prefs(c: Context): SharedPreferences = c.getSharedPreferences("hq", Context.MODE_PRIVATE)

    private fun cookie(): String? = try {
        CookieManager.getInstance().getCookie(base)
    } catch (_: Exception) {
        null
    }

    /** (status, body), or null when offline. Never call on the main thread. */
    fun request(path: String, method: String = "GET", json: JSONObject? = null): Pair<Int, String>? = try {
        val conn = URL(base + path).openConnection() as HttpURLConnection
        conn.requestMethod = method
        conn.connectTimeout = 10_000
        conn.readTimeout = 15_000
        conn.instanceFollowRedirects = false
        cookie()?.let { conn.setRequestProperty("Cookie", it) }
        conn.setRequestProperty("User-Agent", "HQAndroid/${BuildConfig.VERSION_NAME}")
        if (json != null) {
            conn.doOutput = true
            conn.setRequestProperty("Content-Type", "application/json")
            conn.outputStream.use { it.write(json.toString().toByteArray()) }
        }
        val code = conn.responseCode
        val stream = if (code in 200..299) conn.inputStream else conn.errorStream
        val body = stream?.bufferedReader()?.use { it.readText() } ?: ""
        conn.disconnect()
        code to body
    } catch (_: Exception) {
        null
    }

    /** Same buttons as a notification: done | snooze | start. */
    fun action(action: String, taskId: String): Pair<Int, String>? =
        request("/api/push/action", "POST", JSONObject().put("action", action).put("taskId", taskId))
}

/** Focus-lock state, shared by the web page (via Bridge), the lock service and the lock screen. */
object Focus {
    fun start(c: Context, title: String, endsAt: Long) =
        Hq.prefs(c).edit().putString("focusTitle", title).putLong("focusEnd", endsAt).apply()

    fun stop(c: Context) = Hq.prefs(c).edit().remove("focusEnd").remove("focusTitle").apply()

    fun endsAt(c: Context): Long = Hq.prefs(c).getLong("focusEnd", 0L)

    fun active(c: Context): Boolean = endsAt(c) > System.currentTimeMillis()

    fun title(c: Context): String = Hq.prefs(c).getString("focusTitle", "your task") ?: "your task"

    fun blocked(c: Context): Set<String> = Hq.prefs(c).getStringSet("blocked", emptySet()) ?: emptySet()

    fun setBlocked(c: Context, pkgs: Set<String>) = Hq.prefs(c).edit().putStringSet("blocked", pkgs).apply()
}

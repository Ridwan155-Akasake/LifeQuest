package com.ridwansharif.hq

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.NotificationManager
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.provider.Settings
import android.speech.RecognizerIntent
import android.view.View
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.core.content.FileProvider
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.concurrent.Executors

/**
 * HQ in a full-screen WebView, plus the native parts the website can't do. The page talks to
 * them through window.HQNative (see Bridge below).
 */
class MainActivity : Activity() {
    lateinit var web: WebView
    private var fileCallback: ValueCallback<Array<Uri>>? = null
    private var cameraUri: Uri? = null
    private val io = Executors.newSingleThreadExecutor()

    companion object {
        const val REQ_FILE = 11
        const val REQ_SPEECH = 12
        const val REQ_PERMS = 13
        const val REQ_MIC = 14
    }

    // ── Live voice (1.2): the phone's recognizer streams words + loudness to the page orb ──
    var voice: Voice? = null
    private var voicePending = false

    private fun voiceJs(o: JSONObject) = web.evaluateJavascript("window.__hqVoice && window.__hqVoice($o)", null)

    fun voiceStart() {
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            voicePending = true
            requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), REQ_MIC)
            return
        }
        voice?.cancel()
        voice = Voice(this, object : Voice.Listener {
            override fun level(v: Float) = voiceJs(JSONObject().put("t", "level").put("v", v.toDouble()))
            override fun partial(text: String) = voiceJs(JSONObject().put("t", "partial").put("text", text))
            override fun final(text: String) = voiceJs(JSONObject().put("t", "final").put("text", text))
            override fun error(msg: String) = voiceJs(JSONObject().put("t", "error").put("msg", msg))
            override fun end() {
                voice = null
                voiceJs(JSONObject().put("t", "end"))
            }
        })
        voice?.start()
    }

    override fun onRequestPermissionsResult(code: Int, perms: Array<out String>, results: IntArray) {
        super.onRequestPermissionsResult(code, perms, results)
        if (code != REQ_MIC || !voicePending) return
        voicePending = false
        if (results.firstOrNull() == PackageManager.PERMISSION_GRANTED) voiceStart()
        else {
            voiceJs(JSONObject().put("t", "error").put("msg", "HQ needs the microphone to listen (Settings → Apps → HQ → Permissions)."))
            voiceJs(JSONObject().put("t", "end"))
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        Alarms.channels(this)
        web = WebView(this)
        setContentView(web)
        web.setBackgroundColor(0xFF0B1020.toInt())
        CookieManager.getInstance().setAcceptCookie(true)
        with(web.settings) {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            userAgentString = "$userAgentString HQAndroid/${BuildConfig.VERSION_NAME}"
        }
        web.addJavascriptInterface(Bridge(this), "HQNative")
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, req: WebResourceRequest): Boolean {
                val url = req.url
                if (url.host == Uri.parse(Hq.base).host) return false
                // Google sign-in for Calendar must happen in a real browser (Google blocks WebViews).
                try {
                    startActivity(Intent(Intent.ACTION_VIEW, url))
                } catch (_: ActivityNotFoundException) {
                }
                return true
            }
        }
        web.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(view: WebView, cb: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                fileCallback?.onReceiveValue(null)
                fileCallback = cb
                openPhotoPicker()
                return true
            }
        }
        if (savedInstanceState != null) web.restoreState(savedInstanceState) else load(intent)
        askNotificationPermission()
        SyncWorker.schedule(this)
        SyncWorker.now(this)
    }

    private fun load(i: Intent?) {
        val path = i?.getStringExtra("path") ?: "/"
        web.loadUrl(Hq.base + (if (path.startsWith("/")) path else "/$path"))
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        if (intent.hasExtra("path")) load(intent)
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
    }

    override fun onPause() {
        super.onPause()
        if (!voicePending) voice?.cancel()
        // Save the login cookie and pick up any reminder you just set.
        CookieManager.getInstance().flush()
        SyncWorker.now(this)
    }

    @Deprecated("Back walks the page history first.")
    override fun onBackPressed() {
        if (web.canGoBack()) web.goBack() else super.onBackPressed()
    }

    private fun askNotificationPermission() {
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), REQ_PERMS)
        }
    }

    // ── Photo: camera or gallery for <input type=file> ──────────────────────
    private fun openPhotoPicker() {
        val dir = File(cacheDir, "photos").apply { mkdirs() }
        val file = File(dir, "hq-${System.currentTimeMillis()}.jpg")
        cameraUri = FileProvider.getUriForFile(this, "$packageName.files", file)
        val camera = Intent("android.media.action.IMAGE_CAPTURE").putExtra("output", cameraUri).addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
        val gallery = Intent(Intent.ACTION_GET_CONTENT).setType("image/*").addCategory(Intent.CATEGORY_OPENABLE)
        val chooser = Intent.createChooser(gallery, "Add a photo").putExtra(Intent.EXTRA_INITIAL_INTENTS, arrayOf(camera))
        try {
            @Suppress("DEPRECATION")
            startActivityForResult(chooser, REQ_FILE)
        } catch (_: ActivityNotFoundException) {
            fileCallback?.onReceiveValue(null)
            fileCallback = null
        }
    }

    // ── Dictation: Android's own speech recognizer ──────────────────────────
    fun startDictation() {
        val i = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_PROMPT, "Say the task")
        try {
            @Suppress("DEPRECATION")
            startActivityForResult(i, REQ_SPEECH)
        } catch (_: ActivityNotFoundException) {
            Toast.makeText(this, "No speech recognizer on this phone", Toast.LENGTH_LONG).show()
        }
    }

    @Deprecated("Fine for a two-request app.")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        @Suppress("DEPRECATION")
        super.onActivityResult(requestCode, resultCode, data)
        when (requestCode) {
            REQ_FILE -> {
                val picked = data?.data
                val result = when {
                    resultCode != RESULT_OK -> null
                    picked != null -> arrayOf(picked)
                    cameraUri != null -> arrayOf(cameraUri!!)
                    else -> null
                }
                fileCallback?.onReceiveValue(result)
                fileCallback = null
            }
            REQ_SPEECH -> {
                val said = data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull() ?: return
                web.evaluateJavascript("window.__hqDictation && window.__hqDictation(${JSONObject.quote(said)})", null)
            }
        }
    }

    fun runIo(block: () -> Unit) = io.execute(block)
}

/** What the HQ page can ask the phone to do: window.HQNative.* */
class Bridge(private val a: MainActivity) {
    private val c: Context get() = a.applicationContext

    @JavascriptInterface fun version(): String = BuildConfig.VERSION_NAME

    /** Focus timer started/changed: lock picked apps until endsAt (epoch ms), keep the screen on. */
    @JavascriptInterface fun focusStart(title: String, endsAt: Double) {
        Focus.start(c, title, endsAt.toLong())
        a.runOnUiThread { a.window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) }
    }

    @JavascriptInterface fun focusStop() {
        Focus.stop(c)
        a.runOnUiThread { a.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) }
    }

    /** Which phone permissions are on, for HQ → Settings → Android app. */
    @JavascriptInterface fun status(): String {
        val nm = c.getSystemService(NotificationManager::class.java)
        val pm = c.getSystemService(PowerManager::class.java)
        val am = c.getSystemService(android.app.AlarmManager::class.java)
        return JSONObject()
            .put("version", BuildConfig.VERSION_NAME)
            .put("notifications", nm.areNotificationsEnabled())
            .put("fullScreen", if (Build.VERSION.SDK_INT >= 34) nm.canUseFullScreenIntent() else true)
            .put("exactAlarms", if (Build.VERSION.SDK_INT >= 31) am.canScheduleExactAlarms() else true)
            .put("focusLock", FocusLockService.enabled(c))
            .put("battery", pm.isIgnoringBatteryOptimizations(c.packageName))
            .put("blocked", Focus.blocked(c).size)
            .put("syncedAt", Hq.prefs(c).getLong("syncedAt", 0L))
            .toString()
    }

    /** Open the right system screen to turn a permission on. */
    @SuppressLint("BatteryLife")
    @JavascriptInterface fun openSetting(name: String) {
        val pkg = Uri.parse("package:${c.packageName}")
        val i = when (name) {
            "notifications" -> Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, c.packageName)
            "fullScreen" -> if (Build.VERSION.SDK_INT >= 34) Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, pkg) else Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg)
            "exactAlarms" -> if (Build.VERSION.SDK_INT >= 31) Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, pkg) else Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg)
            "focusLock" -> Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)
            "battery" -> Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, pkg)
            else -> Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg)
        }
        try {
            a.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        } catch (_: ActivityNotFoundException) {
            a.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        }
    }

    /** Apps on the phone (to pick which ones the focus lock blocks). */
    @JavascriptInterface fun apps(): String {
        val pm = c.packageManager
        val main = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        val blocked = Focus.blocked(c)
        val out = JSONArray()
        pm.queryIntentActivities(main, 0)
            .map { it.activityInfo.packageName to it.loadLabel(pm).toString() }
            .distinctBy { it.first }
            .filter { it.first != c.packageName }
            .sortedBy { it.second.lowercase() }
            .forEach { (p, l) -> out.put(JSONObject().put("pkg", p).put("label", l).put("blocked", p in blocked)) }
        return out.toString()
    }

    @JavascriptInterface fun setBlocked(json: String) {
        val arr = JSONArray(json)
        Focus.setBlocked(c, (0 until arr.length()).map { arr.getString(it) }.toSet())
    }

    @JavascriptInterface fun setLockdown(on: Boolean) = Focus.setLockdown(c, on)

    @JavascriptInterface fun setAllowed(json: String) {
        val arr = JSONArray(json)
        Focus.setAllowed(c, (0 until arr.length()).map { arr.getString(it) }.toSet())
    }

    /** Apps for the lockdown allow list; the always-allowed system ones come back locked. */
    @JavascriptInterface fun allowApps(): String {
        val pm = c.packageManager
        val main = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        val allowed = Focus.allowed(c)
        val safe = Focus.alwaysAllowed(c)
        val out = JSONArray()
        pm.queryIntentActivities(main, 0)
            .map { it.activityInfo.packageName to it.loadLabel(pm).toString() }
            .distinctBy { it.first }
            .filter { it.first != c.packageName }
            .sortedBy { it.second.lowercase() }
            .forEach { (p, l) -> out.put(JSONObject().put("pkg", p).put("label", l).put("allowed", p in allowed || p in safe).put("locked", p in safe)) }
        return out.toString()
    }

    /** Ask the launcher to put a widget on the home screen: now | today | quick. */
    @JavascriptInterface fun pinWidget(name: String): Boolean {
        val m = android.appwidget.AppWidgetManager.getInstance(c)
        if (!m.isRequestPinAppWidgetSupported) return false
        val cls = when (name) {
            "today" -> TodayWidget::class.java
            "quick" -> QuickWidget::class.java
            "clip" -> ClipWidget::class.java
            "feed" -> FeedWidget::class.java
            else -> NowWidget::class.java
        }
        SyncWorker.now(c)
        return m.requestPinAppWidget(android.content.ComponentName(c, cls), null, null)
    }

    @JavascriptInterface fun syncNow() = SyncWorker.now(c)

    /** ⌚ Fitbit bridge setup screen (Watch.kt). */
    @JavascriptInterface fun openWatch() = a.startActivity(Intent(c, WatchActivity::class.java))

    @JavascriptInterface fun dictate() = a.runOnUiThread { a.startDictation() }

    @JavascriptInterface fun voiceStart() = a.runOnUiThread { a.voiceStart() }

    @JavascriptInterface fun voiceStop() = a.runOnUiThread { a.voice?.stop() }

    @JavascriptInterface fun voiceCancel() = a.runOnUiThread {
        a.voice?.cancel()
        a.voice = null
    }

    @JavascriptInterface fun testAlarm() {
        Alarms.channels(c)
        Alarms.test(c)
        a.runOnUiThread { Toast.makeText(c, "Test alarm in 5 seconds. Lock the phone to see it full screen.", Toast.LENGTH_LONG).show() }
    }
}

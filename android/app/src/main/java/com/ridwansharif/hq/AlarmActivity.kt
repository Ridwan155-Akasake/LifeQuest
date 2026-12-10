package com.ridwansharif.hq

import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.media.AudioAttributes
import android.media.Ringtone
import android.media.RingtoneManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.VibrationEffect
import android.os.Vibrator
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import java.lang.ref.WeakReference
import java.text.DateFormat
import java.util.Date

/**
 * The full-screen alarm. Rings (alarm sound, loud, looping) and vibrates over the lock
 * screen until you pick Start, Done or Snooze. Stops by itself after 90 s; the notification
 * stays, and it rings again after the repeat interval if still unanswered.
 */
class AlarmActivity : Activity() {
    private var ringtone: Ringtone? = null
    private var vibrator: Vibrator? = null
    private val handler = Handler(Looper.getMainLooper())
    private lateinit var taskId: String
    private lateinit var status: TextView

    companion object {
        private var current: WeakReference<AlarmActivity>? = null

        fun stopIfShowing(taskId: String) {
            val a = current?.get() ?: return
            a.runOnUiThread { if (a.taskId == taskId) a.finishQuietly() }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        current = WeakReference(this)
        setShowWhenLocked(true)
        setTurnScreenOn(true)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        taskId = intent.getStringExtra(Alarms.EXTRA_TASK) ?: run { finish(); return }
        val title = intent.getStringExtra(Alarms.EXTRA_TITLE) ?: "HQ"
        val body = intent.getStringExtra(Alarms.EXTRA_BODY) ?: ""
        val nag = intent.getIntExtra(Alarms.EXTRA_NAG, 0)
        setContentView(build(title, body, nag))
        startRinging()
        handler.postDelayed({ stopRinging() }, 90_000)
    }

    /** singleInstance: a newer alarm arrives while this screen is up → show that one instead. */
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        val id = intent.getStringExtra(Alarms.EXTRA_TASK) ?: return
        setIntent(intent)
        taskId = id
        stopRinging()
        handler.removeCallbacksAndMessages(null)
        setContentView(build(intent.getStringExtra(Alarms.EXTRA_TITLE) ?: "HQ", intent.getStringExtra(Alarms.EXTRA_BODY) ?: "", intent.getIntExtra(Alarms.EXTRA_NAG, 0)))
        startRinging()
        handler.postDelayed({ stopRinging() }, 90_000)
    }

    private fun build(title: String, body: String, nag: Int): View {
        val dp = resources.displayMetrics.density
        fun px(v: Int) = (v * dp).toInt()
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(px(28), px(72), px(28), px(36))
            background = GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, intArrayOf(Color.parseColor("#FF7A45"), Color.parseColor("#C2185B"), Color.parseColor("#5E0B3A")))
        }
        fun text(s: String, size: Float, bold: Boolean = false, alpha: Float = 1f) = TextView(this).apply {
            text = s
            textSize = size
            setTextColor(Color.WHITE)
            this.alpha = alpha
            gravity = Gravity.CENTER
            if (bold) typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        }
        root.addView(text(if (nag > 0) "REMINDER ${nag + 1} · WON'T STOP UNTIL YOU ANSWER" else "HQ REMINDER", 12f, alpha = 0.85f))
        root.addView(text(DateFormat.getTimeInstance(DateFormat.SHORT).format(Date()), 64f).apply { setPadding(0, px(18), 0, px(8)) })
        root.addView(text(title, 30f, bold = true))
        if (body.isNotBlank()) root.addView(text(body, 15f, alpha = 0.85f).apply { setPadding(0, px(8), 0, 0) })
        root.addView(View(this), LinearLayout.LayoutParams(1, 0, 1f))
        status = text("", 14f).apply { setPadding(0, 0, 0, px(12)) }
        root.addView(status)

        fun button(label: String, bg: String, fg: String, action: String) = Button(this).apply {
            text = label
            isAllCaps = false
            textSize = 18f
            setTextColor(Color.parseColor(fg))
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            background = GradientDrawable().apply { setColor(Color.parseColor(bg)); cornerRadius = px(20).toFloat() }
            setOnClickListener { answer(title, action) }
        }
        val lp = { LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, px(62)).apply { topMargin = px(10) } }
        root.addView(button("▶  Start now", "#FFFFFF", "#C2185B", "start"), lp())
        root.addView(button("✓  Done", "#33FFFFFF", "#FFFFFF", "done"), lp())
        root.addView(button("Snooze 15 min", "#00000000", "#FFFFFF", "snooze"), lp())
        return root
    }

    private fun answer(title: String, action: String) {
        stopRinging()
        status.text = "…"
        Answer.run(applicationContext, taskId, title, action) { msg ->
            status.text = msg
            if (action == "snooze" && msg.startsWith("No snoozes")) {
                startRinging()
                handler.postDelayed({ stopRinging() }, 90_000) // the repeat alarm rings again later
            } else if (msg.startsWith("Offline") || msg.startsWith("HQ said") || msg.startsWith("Open HQ")) {
                // Couldn't reach HQ: stop the noise anyway; the repeat alarm tries again later.
                handler.postDelayed({ finishQuietly() }, 2500)
            } else handler.postDelayed({ finishQuietly() }, 900)
        }
        if (action == "start") finishQuietly()
    }

    @Suppress("DEPRECATION")
    private fun startRinging() {
        try {
            val uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM) ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)
            ringtone = RingtoneManager.getRingtone(this, uri)?.apply {
                audioAttributes = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()
                if (Build.VERSION.SDK_INT >= 28) isLooping = true
                play()
            }
        } catch (_: Exception) {
        }
        vibrator = getSystemService(Vibrator::class.java)
        vibrator?.vibrate(VibrationEffect.createWaveform(longArrayOf(0, 700, 400, 700, 400, 1200), 0))
    }

    private fun stopRinging() {
        ringtone?.stop()
        ringtone = null
        vibrator?.cancel()
    }

    private fun finishQuietly() {
        stopRinging()
        if (!isFinishing) finish()
    }

    override fun onDestroy() {
        stopRinging()
        handler.removeCallbacksAndMessages(null)
        super.onDestroy()
    }
}

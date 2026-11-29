package com.ridwansharif.hq

import android.accessibilityservice.AccessibilityService
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.view.Gravity
import android.view.View
import android.view.accessibility.AccessibilityEvent
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

/**
 * Focus lock. While an HQ focus timer runs, opening one of the blocked apps (picked in HQ →
 * Settings → Android app) shows LockActivity instead. Uses the accessibility "an app came to
 * the front" event only — it never reads screen content.
 */
class FocusLockService : AccessibilityService() {
    private var last = 0L

    override fun onAccessibilityEvent(e: AccessibilityEvent?) {
        if (e?.eventType != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return
        val pkg = e.packageName?.toString() ?: return
        if (pkg == packageName || !Focus.shouldBlock(this, pkg)) return
        val now = System.currentTimeMillis()
        if (now - last < 800) return
        last = now
        startActivity(Intent(this, LockActivity::class.java).putExtra("pkg", pkg).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP))
    }

    override fun onInterrupt() {}

    companion object {
        fun enabled(c: Context): Boolean {
            val on = Settings.Secure.getString(c.contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES) ?: return false
            return on.split(':').any { it.equals("${c.packageName}/${FocusLockService::class.java.name}", true) || it.equals("${c.packageName}/.FocusLockService", true) }
        }
    }
}

/** "YouTube is locked — 18:42 left on <task>". Back to the task, or an emergency unlock. */
class LockActivity : Activity() {
    private val handler = Handler(Looper.getMainLooper())
    private lateinit var left: TextView
    private var confirm = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val pkg = intent.getStringExtra("pkg") ?: ""
        val label = try {
            packageManager.getApplicationLabel(packageManager.getApplicationInfo(pkg, 0)).toString()
        } catch (_: Exception) {
            "That app"
        }
        val dp = resources.displayMetrics.density
        fun px(v: Int) = (v * dp).toInt()
        fun text(s: String, size: Float, color: String = "#DFE5FF", bold: Boolean = false) = TextView(this).apply {
            text = s
            textSize = size
            gravity = Gravity.CENTER
            setTextColor(Color.parseColor(color))
            if (bold) typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        }
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setBackgroundColor(Color.parseColor("#05070D"))
            setPadding(px(28), px(96), px(28), px(36))
        }
        root.addView(text("🔒", 56f))
        root.addView(text("$label is locked", 26f, bold = true).apply { setPadding(0, px(12), 0, px(6)) })
        root.addView(text("You're in focus on\n${Focus.title(this)}", 15f, "#9AA6D6"))
        left = text("", 34f, "#FFB547").apply { setPadding(0, px(20), 0, 0) }
        root.addView(left)
        root.addView(View(this), LinearLayout.LayoutParams(1, 0, 1f))
        val back = Button(this).apply {
            text = "Back to my task"
            isAllCaps = false
            textSize = 18f
            setTextColor(Color.parseColor("#1B0D00"))
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            background = GradientDrawable().apply { setColor(Color.parseColor("#FFB547")); cornerRadius = px(20).toFloat() }
            setOnClickListener { Answer.open(this@LockActivity, "/"); finish() }
        }
        root.addView(back, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, px(62)))
        val lockdown = Focus.lockdown(this)
        if (lockdown) {
            // Lockdown: a real emergency must never wait. One tap, everything unlocks.
            val sos = Button(this).apply {
                text = "🚨 EMERGENCY — unlock everything now"
                isAllCaps = false
                textSize = 16f
                setTextColor(Color.WHITE)
                typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
                background = GradientDrawable().apply { setColor(Color.parseColor("#D7263D")); cornerRadius = px(20).toFloat() }
                setOnClickListener {
                    Focus.stop(this@LockActivity)
                    Hq.prefs(this@LockActivity).edit().putLong("emergencyAt", System.currentTimeMillis()).apply()
                    startActivity(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                    finish()
                }
            }
            root.addView(sos, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, px(62)).apply { topMargin = px(12) })
        }
        val unlock = Button(this).apply {
            text = if (lockdown) "End focus early (30-second wait)" else "Emergency unlock"
            isAllCaps = false
            setTextColor(Color.parseColor("#7D88B8"))
            setBackgroundColor(Color.TRANSPARENT)
            setOnClickListener {
                if (lockdown) {
                    // Not an emergency: a short wait on purpose, so quitting is a choice, not a reflex.
                    if (waitLeft < 0) {
                        waitLeft = 30
                        countdown(this)
                    } else if (waitLeft == 0) {
                        Focus.stop(this@LockActivity)
                        finish()
                    }
                } else if (!confirm) {
                    confirm = true
                    text = "Tap again: ends your focus timer"
                } else {
                    Focus.stop(this@LockActivity)
                    finish()
                }
            }
        }
        root.addView(unlock, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, px(52)).apply { topMargin = px(8) })
        setContentView(root)
        tick()
    }

    private var waitLeft = -1

    private fun countdown(b: Button) {
        if (waitLeft <= 0) {
            waitLeft = 0
            b.text = "Tap to end focus now"
            b.setTextColor(Color.parseColor("#FFB547"))
            return
        }
        b.text = "Still want to stop? Wait ${waitLeft}s…"
        waitLeft--
        handler.postDelayed({ countdown(b) }, 1000)
    }

    private fun tick() {
        val ms = Focus.endsAt(this) - System.currentTimeMillis()
        if (ms <= 0) {
            finish()
            return
        }
        val s = ms / 1000
        left.text = String.format("%d:%02d left", s / 60, s % 60)
        handler.postDelayed({ tick() }, 1000)
    }

    @Deprecated("Back goes home, not into the blocked app.")
    override fun onBackPressed() {
        startActivity(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        finish()
    }

    override fun onDestroy() {
        handler.removeCallbacksAndMessages(null)
        super.onDestroy()
    }
}

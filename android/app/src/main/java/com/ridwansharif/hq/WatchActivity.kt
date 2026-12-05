package com.ridwansharif.hq

import android.Manifest
import android.app.Activity
import android.app.NotificationManager
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.Switch
import android.widget.TextView
import android.widget.Toast

/**
 * ⌚ Watch — set up the Fitbit bridge. Opened from the launcher shortcut (long-press HQ),
 * from Settings → Android app (bridge openWatch) or by tapping a watch card on the phone.
 */
class WatchActivity : Activity() {
    private lateinit var col: LinearLayout
    private val fg = Color.parseColor("#EEF1FF")
    private val muted = Color.parseColor("#9AA6D6")
    private val accent = Color.parseColor("#FFB547")
    private val live = Color.parseColor("#5BE3B5")
    private val surface = Color.parseColor("#141B33")

    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        col = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(28), dp(20), dp(40))
        }
        setContentView(ScrollView(this).apply { addView(col) })
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 7)
        }
    }

    override fun onResume() {
        super.onResume()
        render()
    }

    private fun text(s: String, size: Float = 15f, color: Int = fg, bold: Boolean = false, top: Int = 0) = TextView(this).apply {
        text = s
        textSize = size
        setTextColor(color)
        if (bold) typeface = Typeface.DEFAULT_BOLD
        setLineSpacing(0f, 1.15f)
        setPadding(0, dp(top), 0, 0)
        col.addView(this)
    }

    private fun box(): LinearLayout = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(16), dp(14), dp(16), dp(14))
        background = GradientDrawable().apply { setColor(surface); cornerRadius = dp(14).toFloat() }
        layoutParams = LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(14) }
        col.addView(this)
    }

    private fun LinearLayout.line(s: String, color: Int = fg, size: Float = 14f, bold: Boolean = false) = addView(TextView(this@WatchActivity).apply {
        text = s
        textSize = size
        setTextColor(color)
        if (bold) typeface = Typeface.DEFAULT_BOLD
        setLineSpacing(0f, 1.2f)
        setPadding(0, dp(3), 0, dp(3))
    })

    private fun LinearLayout.button(label: String, primary: Boolean = false, onClick: () -> Unit) = addView(Button(this@WatchActivity).apply {
        text = label
        isAllCaps = false
        setTextColor(if (primary) Color.parseColor("#1B0D00") else fg)
        background = GradientDrawable().apply {
            setColor(if (primary) accent else Color.parseColor("#1E2747"))
            cornerRadius = dp(12).toFloat()
        }
        layoutParams = LinearLayout.LayoutParams(-1, dp(46)).apply { topMargin = dp(8) }
        setOnClickListener { onClick() }
    })

    private fun check(ok: Boolean, label: String) = "${if (ok) "✅" else "⬜"}  $label"

    private fun render() {
        col.removeAllViews()
        val nm = getSystemService(NotificationManager::class.java)
        val notifOn = nm.areNotificationsEnabled()
        val mediaOn = Watch.listenerOn(this)

        text("⌚ Watch", 26f, bold = true)
        text("Your Fitbit can't run apps, but it can reply to notifications. HQ turns your replies into commands: finish tasks, snooze, and control whatever is playing.", 14f, muted, top = 6)

        box().apply {
            line("1 · On this phone", accent, 13f, true)
            line(check(notifOn, "HQ notifications allowed"))
            if (!notifOn) button("Allow notifications") {
                startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, packageName))
            }
            line(check(mediaOn, "Media access (Notification access) — for the media remote"))
            line("Android calls it \"notification access\": it's how apps see what's playing. HQ only looks at media.", muted, 12f)
            if (!mediaOn) button("Turn on media access") {
                try {
                    startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
                } catch (_: Exception) {
                    startActivity(Intent(Settings.ACTION_SETTINGS))
                }
            }
            val canOpen = Launch.allowed(this@WatchActivity)
            line(check(canOpen, "Open apps from the watch (\"play spotify\", \"open\")"))
            line("Android only lets an app open other apps in the background with \"Display over other apps\" (HQ never draws over anything).", muted, 12f)
            if (!canOpen) button("Allow display over other apps") {
                startActivity(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, android.net.Uri.parse("package:$packageName")))
            }
        }

        box().apply {
            line("2 · In the Fitbit app", accent, 13f, true)
            line("• Versa 4 → Notifications → App notifications → turn on HQ.")
            line("• Quick replies → (HQ, or Default replies) → set short ones you'll tap a lot, e.g.:")
            line("   done · skip · list · ⏯ · next", live, 14f, true)
            line("• Voice replies work too (\"done 2\", \"play spotify\", \"plus 30\").", muted, 13f)
        }

        box().apply {
            line("3 · Try it", accent, 13f, true)
            button("Send Today card to watch", primary = true) {
                Watch.runAsync { Watch.postToday(applicationContext, "👋 From HQ — reply to this", quiet = false) }
                Toast.makeText(this@WatchActivity, "Sent — check your watch", Toast.LENGTH_SHORT).show()
            }
            button("Send media remote to watch") {
                Watch.runAsync { Watch.postMedia(applicationContext, "🎵 Remote ready", quiet = false, force = true) }
                Toast.makeText(this@WatchActivity, "Sent — check your watch", Toast.LENGTH_SHORT).show()
            }
        }

        box().apply {
            line("Options", accent, 13f, true)
            addView(Switch(this@WatchActivity).apply {
                text = "Media remote follows what's playing (pops up when a player starts, updates on track change, stays as \"Nothing playing\" so you can start one)"
                setTextColor(fg)
                textSize = 14f
                isChecked = Watch.mediaAuto(this@WatchActivity)
                setPadding(0, dp(8), 0, dp(8))
                setOnCheckedChangeListener { _, on -> Watch.setMediaAuto(this@WatchActivity, on) }
            })
            line("Morning Today card at (HH:MM, empty = off)", fg, 14f)
            val m = Watch.morningMin(this@WatchActivity)
            val time = EditText(this@WatchActivity).apply {
                setText(if (m < 0) "" else "%02d:%02d".format(m / 60, m % 60))
                setTextColor(fg)
                setHintTextColor(muted)
                hint = "08:00"
                inputType = InputType.TYPE_CLASS_DATETIME or InputType.TYPE_DATETIME_VARIATION_TIME
                gravity = Gravity.START
            }
            addView(time)
            button("Save time") {
                val v = time.text.toString().trim()
                val r = Regex("^(\\d{1,2})[:.](\\d{2})$").find(v)
                when {
                    v.isEmpty() -> { Watch.setMorningMin(this@WatchActivity, -1); Toast.makeText(this@WatchActivity, "Morning card off", Toast.LENGTH_SHORT).show() }
                    r != null && r.groupValues[1].toInt() < 24 && r.groupValues[2].toInt() < 60 -> {
                        Watch.setMorningMin(this@WatchActivity, r.groupValues[1].toInt() * 60 + r.groupValues[2].toInt())
                        Toast.makeText(this@WatchActivity, "Morning card at $v", Toast.LENGTH_SHORT).show()
                    }
                    else -> Toast.makeText(this@WatchActivity, "Use HH:MM, e.g. 08:00", Toast.LENGTH_SHORT).show()
                }
            }
        }

        box().apply {
            line("Replies you can send", accent, 13f, true)
            line("Today card", fg, 14f, true)
            line("done · done 2 · skip · snooze · start · list · open\n👍 ✅ = done   😴 ⏰ = snooze   👉 = skip", muted, 13f)
            line("Media remote", fg, 14f, true)
            line("⏯ (or 👍) · next · back · +30 · -30 · +120 · louder · quieter · stop\nplay spotify · play audible · players (lists your media apps)", muted, 13f)
            line("Alarms", fg, 14f, true)
            line("Reply done · snooze · start to a ringing HQ alarm.", muted, 13f)
        }

        text("Every reply goes straight to HQ on this phone — no server in between. The phone needs to be near the watch, and online for task commands.", 12f, muted, top = 16)
        View(this).also { col.addView(it, LinearLayout.LayoutParams(-1, dp(20))) }
    }
}

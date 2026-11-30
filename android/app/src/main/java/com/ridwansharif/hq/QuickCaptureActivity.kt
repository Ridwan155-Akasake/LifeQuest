package com.ridwansharif.hq

import android.Manifest
import android.app.Activity
import android.content.ClipboardManager
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.text.InputType
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.WindowManager
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import org.json.JSONObject

/**
 * The floating box behind the search-bar widgets: tap the bar on the home screen → this card
 * drops in with the keyboard up → type (or 🎤) → Add → gone. The full app never opens.
 * mode "task" = a reminder (same text rules as HQ's capture bar), "clip" = shared clipboard.
 */
class QuickCaptureActivity : Activity() {
    private lateinit var input: EditText
    private lateinit var orb: VoiceOrbView
    private lateinit var heard: TextView
    private lateinit var listen: LinearLayout
    private var voice: Voice? = null
    private var sending = false
    private val main = Handler(Looper.getMainLooper())
    private val mode get() = if (intent.getStringExtra("mode") == "clip") "clip" else "task"

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_VISIBLE or WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)
        val dp = resources.displayMetrics.density
        fun px(v: Int) = (v * dp).toInt()
        fun round(color: String, r: Int, stroke: String? = null) = GradientDrawable().apply {
            setColor(Color.parseColor(color))
            cornerRadius = px(r).toFloat()
            if (stroke != null) setStroke(px(2), Color.parseColor(stroke))
        }

        val root = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#B3050810"))
            setOnClickListener { finish() }
        }
        val card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = round("#141B33", 26, "#FFB547")
            setPadding(px(16), px(14), px(16), px(14))
            elevation = px(12).toFloat()
            isClickable = true // taps inside don't close it
        }
        val label = TextView(this).apply {
            text = if (mode == "clip") "📋  SHARE TO HQ CLIPBOARD" else "＋  QUICK ADD"
            setTextColor(Color.parseColor("#FFB547"))
            textSize = 11f
            letterSpacing = 0.15f
            typeface = Typeface.MONOSPACE
        }
        card.addView(label)

        input = EditText(this).apply {
            hint = if (mode == "clip") "Paste or type to share…" else "Remind me to…  “call mom at 6pm”"
            setHintTextColor(Color.parseColor("#6B76A6"))
            setTextColor(Color.parseColor("#EEF1FF"))
            textSize = 22f // big on purpose: what you type is the focus
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            background = null
            setPadding(0, px(10), 0, px(10))
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES or (if (mode == "clip") InputType.TYPE_TEXT_FLAG_MULTI_LINE else 0)
            imeOptions = EditorInfo.IME_ACTION_SEND
            maxLines = if (mode == "clip") 6 else 3
            setOnEditorActionListener { _, id, ev ->
                if (id == EditorInfo.IME_ACTION_SEND || (ev?.keyCode == KeyEvent.KEYCODE_ENTER && ev.action == KeyEvent.ACTION_DOWN)) {
                    send()
                    true
                } else false
            }
        }
        card.addView(input, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT))

        // Listening view (hidden until 🎤): orb + the words as you say them.
        listen = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            visibility = View.GONE
        }
        orb = VoiceOrbView(this)
        listen.addView(orb, LinearLayout.LayoutParams(px(220), px(220)))
        heard = TextView(this).apply {
            text = "Listening…"
            setTextColor(Color.parseColor("#EEF1FF"))
            textSize = 18f
            gravity = Gravity.CENTER
            setPadding(0, px(6), 0, px(6))
        }
        listen.addView(heard)
        card.addView(listen, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT))

        val row = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(0, px(8), 0, 0)
        }
        fun chip(t: String, bg: String, fg: String, onClick: () -> Unit) = TextView(this).apply {
            text = t
            textSize = 15f
            setTextColor(Color.parseColor(fg))
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            background = round(bg, 999)
            setPadding(px(16), px(10), px(16), px(10))
            setOnClickListener { onClick() }
        }
        row.addView(chip("🎤", "#1B2340", "#EEF1FF") { toggleVoice() })
        if (mode == "clip") {
            row.addView(chip("📋 Paste", "#1B2340", "#EEF1FF") { pastePhone() }, LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { marginStart = px(8) })
        }
        row.addView(View(this), LinearLayout.LayoutParams(0, 1, 1f))
        row.addView(chip(if (mode == "clip") "Save" else "Add", "#FFB547", "#1B0D00") { send() })
        card.addView(row)

        root.addView(card, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.WRAP_CONTENT).apply {
            setMargins(px(12), px(56), px(12), 0)
            gravity = Gravity.TOP
        })
        setContentView(root)

        if (intent.getBooleanExtra("voice", false)) toggleVoice() else focusInput()
    }

    private fun focusInput() {
        input.requestFocus()
        main.postDelayed({ getSystemService(InputMethodManager::class.java).showSoftInput(input, InputMethodManager.SHOW_IMPLICIT) }, 150)
    }

    private fun pastePhone() {
        val t = getSystemService(ClipboardManager::class.java).primaryClip?.getItemAt(0)?.coerceToText(this)?.toString()
        if (t.isNullOrBlank()) Toast.makeText(this, "Nothing copied on this phone", Toast.LENGTH_SHORT).show() else input.setText(t)
    }

    // ── 🎤 ──
    private fun toggleVoice() {
        if (voice != null) {
            voice?.stop()
            return
        }
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), 31)
            return
        }
        getSystemService(InputMethodManager::class.java).hideSoftInputFromWindow(input.windowToken, 0)
        listen.visibility = View.VISIBLE
        heard.text = "Listening…"
        val before = input.text.toString().trim()
        voice = Voice(this, object : Voice.Listener {
            override fun level(v: Float) = orb.setLevel(v)
            override fun partial(text: String) {
                heard.text = text
            }
            override fun final(text: String) {
                input.setText(if (before.isEmpty()) text else "$before $text")
                input.setSelection(input.text.length)
            }
            override fun error(msg: String) = Toast.makeText(this@QuickCaptureActivity, msg, Toast.LENGTH_LONG).show()
            override fun end() {
                voice = null
                listen.visibility = View.GONE
                focusInput()
            }
        })
        voice?.start()
    }

    override fun onRequestPermissionsResult(code: Int, perms: Array<out String>, results: IntArray) {
        super.onRequestPermissionsResult(code, perms, results)
        if (code == 31) {
            if (results.firstOrNull() == PackageManager.PERMISSION_GRANTED) toggleVoice()
            else Toast.makeText(this, "HQ needs the microphone to listen.", Toast.LENGTH_LONG).show()
        }
    }

    // ── Add ──
    private fun send() {
        val text = input.text.toString().trim()
        if (text.isEmpty() || sending) return
        sending = true
        Thread {
            val r = Hq.request("/api/native/capture", "POST", JSONObject().put("mode", mode).put("text", text))
            val msg = when {
                r == null -> null
                r.first in 200..299 -> JSONObject(r.second).optString("message", "Saved ✓")
                r.first == 401 -> "401"
                else -> "ERR:" + (runCatching { JSONObject(r.second).optString("error") }.getOrNull() ?: "Couldn't save")
            }
            if (msg != null && !msg.startsWith("ERR") && msg != "401") Widget.refresh(applicationContext)
            main.post {
                sending = false
                when {
                    msg == null -> Toast.makeText(this, "Offline — couldn't reach HQ. Your text is still here.", Toast.LENGTH_LONG).show()
                    msg == "401" -> {
                        Toast.makeText(this, "Sign in to HQ first", Toast.LENGTH_LONG).show()
                        startActivity(Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                        finish()
                    }
                    msg.startsWith("ERR:") -> Toast.makeText(this, msg.removePrefix("ERR:"), Toast.LENGTH_LONG).show()
                    else -> {
                        Toast.makeText(this, "✓ $msg", Toast.LENGTH_SHORT).show()
                        finish()
                    }
                }
            }
        }.start()
    }

    override fun onPause() {
        super.onPause()
        voice?.cancel()
        voice = null
    }
}

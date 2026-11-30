package com.ridwansharif.hq

import android.content.Context
import android.content.Intent
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RadialGradient
import android.graphics.Shader
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.util.AttributeSet
import android.view.View
import kotlin.math.PI
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

/**
 * Live speech recognition with the phone's own recognizer (no pop-up): words as you speak
 * (partial results) and the loudness (onRmsChanged) that drives the orb. Main thread only.
 */
class Voice(private val c: Context, private val l: Listener) : RecognitionListener {
    interface Listener {
        fun level(v: Float)
        fun partial(text: String)
        fun final(text: String)
        fun error(msg: String)
        fun end()
    }

    private var sr: SpeechRecognizer? = null
    private var lastPartial = ""
    private var finished = false

    fun start() {
        if (!SpeechRecognizer.isRecognitionAvailable(c)) {
            l.error("No speech recognizer on this phone (install or enable Google speech services).")
            l.end()
            return
        }
        sr = SpeechRecognizer.createSpeechRecognizer(c).also {
            it.setRecognitionListener(this)
            it.startListening(
                Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                    .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                    .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                    .putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 2500L)
                    .putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, c.packageName),
            )
        }
    }

    /** "Done": stop listening, the final words still arrive. */
    fun stop() = sr?.stopListening()

    fun cancel() {
        finished = true
        sr?.cancel()
        destroy()
    }

    private fun destroy() {
        sr?.destroy()
        sr = null
    }

    private fun done(text: String?) {
        if (finished) return
        finished = true
        val t = (text ?: lastPartial).trim()
        if (t.isNotEmpty()) l.final(t)
        destroy()
        l.end()
    }

    override fun onRmsChanged(rmsdB: Float) = l.level(((rmsdB + 2f) / 12f).coerceIn(0f, 1f))

    override fun onPartialResults(b: Bundle?) {
        val t = b?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull() ?: return
        if (t.isNotBlank()) {
            lastPartial = t
            l.partial(t)
        }
    }

    override fun onResults(b: Bundle?) = done(b?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull())

    override fun onError(code: Int) {
        if (finished) return
        // Silence after some words: keep what was heard instead of failing.
        if (lastPartial.isNotBlank() && (code == SpeechRecognizer.ERROR_NO_MATCH || code == SpeechRecognizer.ERROR_SPEECH_TIMEOUT)) return done(null)
        finished = true
        destroy()
        l.error(
            when (code) {
                SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "Allow the microphone for HQ (Settings → Apps → HQ → Permissions)."
                SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "Didn't catch that — try again."
                SpeechRecognizer.ERROR_NETWORK, SpeechRecognizer.ERROR_NETWORK_TIMEOUT -> "Speech needs internet right now."
                SpeechRecognizer.ERROR_RECOGNIZER_BUSY -> "The microphone is busy — try again."
                else -> "Voice didn't work (code $code)."
            },
        )
        l.end()
    }

    override fun onReadyForSpeech(p: Bundle?) {}
    override fun onBeginningOfSpeech() {}
    override fun onBufferReceived(b: ByteArray?) {}
    override fun onEndOfSpeech() {}
    override fun onEvent(t: Int, p: Bundle?) {}
}

/**
 * The listening orb (same look as the web one): a glowing ember ball that swells with your
 * voice, five strings vibrating inside, and a slow breathing so it never looks frozen.
 */
class VoiceOrbView @JvmOverloads constructor(c: Context, a: AttributeSet? = null) : View(c, a) {
    private var target = 0f
    private var level = 0f
    private var phase = 0f
    private val ball = Paint(Paint.ANTI_ALIAS_FLAG)
    private val glow = Paint(Paint.ANTI_ALIAS_FLAG)
    private val line = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeCap = Paint.Cap.ROUND
        strokeJoin = Paint.Join.ROUND
        color = Color.parseColor("#1B0D00")
    }
    private val path = Path()

    fun setLevel(v: Float) {
        target = v.coerceIn(0f, 1f)
    }

    override fun onDraw(cv: Canvas) {
        level += (target - level) * 0.35f
        target *= 0.92f
        phase += 0.09f + level * 0.25f
        val w = width.toFloat()
        val h = height.toFloat()
        val cx = w / 2
        val cy = h / 2
        val breathe = (sin(phase * 0.35f) + 1f) * 0.04f
        val base = min(w, h) * 0.32f
        val r = base * (1f + breathe + level * 0.38f)

        glow.shader = RadialGradient(cx, cy, r * 1.7f, intArrayOf(Color.argb((70 + level * 90).toInt(), 255, 150, 70), Color.TRANSPARENT), null, Shader.TileMode.CLAMP)
        cv.drawCircle(cx, cy, r * 1.7f, glow)
        ball.shader = RadialGradient(cx - r * 0.3f, cy - r * 0.4f, r * 1.6f, intArrayOf(Color.parseColor("#FFD59A"), Color.parseColor("#FFB547"), Color.parseColor("#FF7A45"), Color.parseColor("#B8461F")), floatArrayOf(0f, 0.35f, 0.7f, 1f), Shader.TileMode.CLAMP)
        cv.drawCircle(cx, cy, r, ball)

        val span = base * 1.5f
        val left = cx - span / 2
        for (i in 0 until 5) {
            val amp = (3f + level * (18f + i * 4f) + breathe * 40f) * (base / 100f)
            val freq = 1.6f + i * 0.35f
            line.strokeWidth = max(2f, base / 45f)
            line.alpha = (90 + i * 30).coerceAtMost(255)
            path.reset()
            var x = 0f
            while (x <= span) {
                val env = sin((x / span) * PI.toFloat())
                val y = cy + sin(x / (span / (freq * PI.toFloat() * 2f)) + phase * (1f + i * 0.3f) + i) * amp * env
                if (x == 0f) path.moveTo(left + x, y) else path.lineTo(left + x, y)
                x += span / 25f
            }
            cv.drawPath(path, line)
        }
        postInvalidateOnAnimation()
    }
}

package com.pianofundamentals.trainer

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.os.Build
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

// Piano samples are static APK assets. Native code only owns Android audio focus.
@CapacitorPlugin(name = "ScoreAudioFocus")
class ScoreAudioFocusPlugin : Plugin() {
    private val audio get() = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    private var focus: AudioFocusRequest? = null
    private val focusListener = AudioManager.OnAudioFocusChangeListener { gain ->
        if (gain < 0) notifyListeners("focusLost", JSObject())
    }

    override fun handleOnDestroy() {
        releaseAudio()
        super.handleOnDestroy()
    }

    override fun handleOnPause() {
        notifyListeners("focusLost", JSObject())
        releaseAudio()
        super.handleOnPause()
    }

    @Suppress("DEPRECATION")
    @PluginMethod
    fun requestFocus(call: PluginCall) {
        val result = if (Build.VERSION.SDK_INT >= 26) {
            val current = focus ?: AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build())
                .setOnAudioFocusChangeListener(focusListener)
                .setWillPauseWhenDucked(true).build().also { focus = it }
            audio.requestAudioFocus(current)
        } else audio.requestAudioFocus(focusListener, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN)
        call.resolve(JSObject().put("granted", result == AudioManager.AUDIOFOCUS_REQUEST_GRANTED))
    }

    @Suppress("DEPRECATION")
    private fun releaseAudio() {
        if (Build.VERSION.SDK_INT >= 26) focus?.let { audio.abandonAudioFocusRequest(it) }
        else audio.abandonAudioFocus(focusListener)
    }

    @PluginMethod
    fun releaseFocus(call: PluginCall) { releaseAudio(); call.resolve() }
}

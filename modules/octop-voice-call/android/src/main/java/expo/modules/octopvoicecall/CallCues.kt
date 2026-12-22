package expo.modules.octopvoicecall

import android.app.NotificationManager
import android.content.Context
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.SoundPool
import android.os.Handler
import android.os.Looper

/**
 * The call's cue sounds on the call's own (communication) stream through a [SoundPool], so echo
 * cancellation hears them and they follow the speaker/earpiece route. The ringer switch and Do Not
 * Disturb win: no sound then. Haptics stay in JS.
 */
internal class CallCues(context: Context) {
  private val audio = context.getSystemService(AudioManager::class.java)
  private val notifications = context.getSystemService(NotificationManager::class.java)
  private val pool = SoundPool.Builder()
    .setMaxStreams(2)
    .setAudioAttributes(
      AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
        .build(),
    )
    .build()
  private val sounds = HashMap<String, Int>()
  private val loaded = HashSet<Int>()
  private val main = Handler(Looper.getMainLooper())
  private val dialLock = Any()

  @Volatile private var dialing = false
  private var dialingStream = 0

  init {
    pool.setOnLoadCompleteListener { _, id, status ->
      if (status != 0) return@setOnLoadCompleteListener
      synchronized(loaded) { loaded += id }
      // Dialing was asked for before its sound was ready.
      if (id == sounds["dialing"] && dialing) main.post { synchronized(dialLock) { if (dialing) loopDialing() } }
    }
    for ((name, res) in RAW) sounds[name] = pool.load(context, res, 1)
  }

  /** Plays [name]; returns how long it sounds in ms (0 when silent), so the microphone can ignore it. */
  fun play(name: String): Long {
    if (!soundAllowed()) return 0
    val id = sounds[name]?.takeIf { synchronized(loaded) { it in loaded } } ?: return 0
    return if (pool.play(id, VOLUME, VOLUME, 2, 0, 1f) != 0) LENGTHS[name] ?: 0 else 0
  }

  fun startDialing() {
    synchronized(dialLock) {
      if (dialing) return
      dialing = true
      loopDialing()
    }
  }

  fun stopDialing() {
    synchronized(dialLock) {
      dialing = false
      if (dialingStream != 0) pool.stop(dialingStream)
      dialingStream = 0
    }
  }

  private fun loopDialing() {
    if (!soundAllowed()) return
    val id = sounds["dialing"]?.takeIf { synchronized(loaded) { it in loaded } } ?: return
    if (dialingStream != 0) return
    dialingStream = pool.play(id, VOLUME, VOLUME, 1, -1, 1f)
  }

  private fun soundAllowed(): Boolean {
    val filter = notifications.currentInterruptionFilter
    return audio.ringerMode == AudioManager.RINGER_MODE_NORMAL &&
      (filter == NotificationManager.INTERRUPTION_FILTER_ALL || filter == NotificationManager.INTERRUPTION_FILTER_UNKNOWN)
  }

  private companion object {
    const val VOLUME = 0.6f
    val RAW = mapOf(
      "dialing" to R.raw.call_tone_dialing,
      "connected" to R.raw.call_tone_connected,
      "ended" to R.raw.call_tone_ended,
      "mute_on" to R.raw.call_tone_mute_on,
      "mute_off" to R.raw.call_tone_mute_off,
      "reconnecting" to R.raw.call_tone_reconnecting,
      "reconnected" to R.raw.call_tone_reconnected,
      "warning" to R.raw.call_tone_warning,
      "failed" to R.raw.call_tone_failed,
    )
    val LENGTHS = mapOf(
      "connected" to 500L,
      "ended" to 550L,
      "mute_on" to 140L,
      "mute_off" to 140L,
      "reconnecting" to 500L,
      "reconnected" to 350L,
      "warning" to 700L,
      "failed" to 600L,
    )
  }
}

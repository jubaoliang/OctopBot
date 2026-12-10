package expo.modules.octopvoicecall

import android.content.Context
import android.media.AudioManager
import android.util.Base64
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Call audio for JS (`src/platform/voice-call-audio.ts`). Audio crosses the bridge as base64 PCM16LE:
 * `onFrame` carries 40 ms of 16 kHz microphone audio, `play` takes 24 kHz model audio.
 */
class OctopVoiceCallModule : Module() {
  private var audio: CallAudio? = null
  private var cues: CallCues? = null
  private var notice = CallService.Notice("", "", "")

  @Volatile private var lastBotLevel = -1f

  private val context: Context
    get() = appContext.reactContext ?: throw CodedException("ERR_NO_CONTEXT", "React context is gone", null)

  override fun definition() = ModuleDefinition {
    Name("OctopVoiceCall")

    Events("onFrame", "onBotLevel", "onInterrupted", "onRoute")

    AsyncFunction("start") { speaker: Boolean ->
      startAudio(speaker)
    }

    Function("stop") {
      stopAudio()
    }

    /** The ongoing-call notification's text, in the app's language. Android only. */
    Function("setNotice") { title: String, text: String, channel: String ->
      notice = CallService.Notice(title, text, channel)
    }

    Function("play") { base64: String ->
      val bytes = runCatching { Base64.decode(base64, Base64.DEFAULT) }.getOrNull() ?: return@Function
      audio?.play(bytes)
    }

    Function("flush") {
      audio?.clearPlayback()
    }

    Function("setMuted") { muted: Boolean ->
      audio?.muted = muted
    }

    Function("setSpeaker") { on: Boolean ->
      audio?.setSpeaker(on)
    }

    Function("holdMicrophone") { seconds: Double ->
      audio?.quietFor((seconds * 1000).toLong())
    }

    Function("playCue") { name: String ->
      cueSounds().play(name) / 1000.0
    }

    Function("startDialing") {
      cueSounds().startDialing()
    }

    Function("stopDialing") {
      cues?.stopDialing()
    }

    Function("hasExternalOutput") {
      audio?.hasHeadset() ?: headsetConnected()
    }

    Function("usesInjectedMicrophone") {
      false
    }

    OnDestroy {
      stopAudio()
      cues?.stopDialing()
    }
  }

  private fun cueSounds(): CallCues = cues ?: CallCues(context).also { cues = it }

  /** Before the call's audio is up (iOS asks the audio session the same way). */
  private fun headsetConnected(): Boolean {
    val manager = appContext.reactContext?.getSystemService(AudioManager::class.java) ?: return false
    return manager.getDevices(AudioManager.GET_DEVICES_OUTPUTS).any { device ->
      CallRoutes.kindOf(device.type)?.let(CallRoutes::isHeadset) == true
    }
  }

  @Synchronized
  private fun startAudio(speaker: Boolean) {
    stopAudio()
    lastBotLevel = -1f
    val audio = CallAudio(
      context,
      onFrame = { frame, level ->
        sendEvent("onFrame", mapOf("pcm" to Base64.encodeToString(frame, Base64.NO_WRAP), "level" to level.toDouble()))
      },
      onMicFailed = {
        sendEvent("onInterrupted", mapOf("on" to true, "micFailed" to true))
      },
      onRoute = { route ->
        sendEvent(
          "onRoute",
          if (route == null) {
            emptyMap<String, Any>()
          } else {
            mapOf("kind" to route.kindName(), "name" to (route.productName ?: ""), "external" to CallRoutes.isHeadset(route.kind))
          },
        )
      },
      onBotLevel = { level ->
        // Steps of 0.05 are plenty for the ring and keep the bridge quiet.
        val step = Math.round(level * 20) / 20f
        if (step != lastBotLevel) {
          lastBotLevel = step
          sendEvent("onBotLevel", mapOf("level" to step.toDouble()))
        }
      },
      onPaused = { on -> sendEvent("onInterrupted", mapOf("on" to on)) },
    )
    audio.start(speaker)
    this.audio = audio
    CallService.taskRemoved = {
      // The app was swiped away: JS ends the call (and its socket) on a failed microphone.
      stopAudio()
      sendEvent("onInterrupted", mapOf("on" to true, "micFailed" to true))
    }
    CallService.start(context, notice)
  }

  @Synchronized
  private fun stopAudio() {
    val current = audio ?: return
    audio = null
    CallService.taskRemoved = null
    appContext.reactContext?.let(CallService::stop)
    current.stop()
  }

  private fun AudioRoute.kindName(): String = when (kind) {
    RouteKind.Speaker -> "speaker"
    RouteKind.Earpiece -> "receiver"
    RouteKind.Wired, RouteKind.Usb -> "headphones"
    RouteKind.Bluetooth, RouteKind.HearingAid -> "bluetooth"
    RouteKind.Other -> "other"
  }
}

import ExpoModulesCore
import UIKit

/// Call audio for JS (`src/platform/voice-call-audio.ts`). Audio crosses the bridge as base64 PCM16LE:
/// `onFrame` carries 40 ms of 16 kHz microphone audio, `play` takes 24 kHz model audio.
public class OctopVoiceCallModule: Module {
  private var audio: CallAudio?
  private var activeObserver: NSObjectProtocol?
  private var lastBotLevel: Float = -1

  public func definition() -> ModuleDefinition {
    Name("OctopVoiceCall")

    Events("onFrame", "onBotLevel", "onInterrupted", "onRoute")

    AsyncFunction("start") { (speaker: Bool) in
      try self.startAudio(speaker: speaker)
    }

    Function("stop") {
      self.stopAudio()
    }

    Function("play") { (base64: String) in
      guard let data = Data(base64Encoded: base64) else { return }
      self.audio?.play(data)
    }

    Function("flush") {
      self.audio?.flush()
    }

    Function("setMuted") { (muted: Bool) in
      self.audio?.setMuted(muted)
    }

    Function("setSpeaker") { (on: Bool) in
      self.audio?.setSpeaker(on)
    }

    Function("holdMicrophone") { (seconds: Double) in
      self.audio?.holdMicrophone(for: seconds)
    }

    Function("playCue") { (name: String) -> Double in
      CallCuePlayer.shared.play(name)
    }

    Function("startDialing") {
      CallCuePlayer.shared.startDialing()
    }

    Function("stopDialing") {
      CallCuePlayer.shared.stopDialing()
    }

    Function("hasExternalOutput") { () -> Bool in
      CallRoute.hasExternalOutput()
    }

    Function("usesInjectedMicrophone") { () -> Bool in
      Self.injectedAudio != nil
    }

    OnDestroy {
      self.stopAudio()
    }
  }

  private func startAudio(speaker: Bool) throws {
    stopAudio()
    lastBotLevel = -1
    let handlers = CallAudio.Handlers(
      frame: { [weak self] data, level in
        self?.sendEvent("onFrame", ["pcm": data.base64EncodedString(), "level": Double(level)])
      },
      botLevel: { [weak self] level in
        guard let self else { return }
        // Steps of 0.05 are plenty for the ring and keep the bridge quiet.
        let step = (level * 20).rounded() / 20
        guard step != self.lastBotLevel else { return }
        self.lastBotLevel = step
        self.sendEvent("onBotLevel", ["level": Double(step)])
      },
      interrupted: { [weak self] on in
        self?.sendEvent("onInterrupted", ["on": on])
      },
      route: { [weak self] route in
        DispatchQueue.main.async {
          // The earpiece turns the screen off at the ear; any other output keeps it on.
          UIDevice.current.isProximityMonitoringEnabled = self?.audio != nil && route?.kind == .receiver
        }
        self?.sendEvent("onRoute", route?.payload ?? [:])
      }
    )
    let audio = CallAudio(handlers: handlers, injected: Self.injectedAudio, speaker: speaker)
    try audio.start()
    self.audio = audio
    activeObserver = NotificationCenter.default.addObserver(
      forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main
    ) { [weak self] _ in
      self?.audio?.resumeIfNeeded()
    }
  }

  private func stopAudio() {
    if let activeObserver { NotificationCenter.default.removeObserver(activeObserver) }
    activeObserver = nil
    guard let audio else { return }
    self.audio = nil
    audio.stop()
    DispatchQueue.main.async { UIDevice.current.isProximityMonitoringEnabled = false }
  }

  /// DEBUG: the `-VoiceCallInjectWAV <path>` launch argument replaces the microphone (simulator tests).
  static let injectedAudio: [Int16]? = {
    #if DEBUG
    guard let path = UserDefaults.standard.string(forKey: "VoiceCallInjectWAV"), !path.isEmpty else { return nil }
    return CallAudio.loadInjection(URL(fileURLWithPath: path))
    #else
    return nil
    #endif
  }()
}

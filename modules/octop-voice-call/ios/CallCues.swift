import AudioToolbox
import AVFoundation

/// The call's cue sounds. Short cues are system sounds, so the ringer switch silences them. The
/// dialing loop plays before the call's audio starts, in the `ambient` category, which the ringer
/// switch silences too and which stops at once when the call connects. Haptics stay in JS.
final class CallCuePlayer {
  static let shared = CallCuePlayer()

  static let names = ["connected", "ended", "mute_on", "mute_off", "reconnecting", "reconnected", "warning", "failed"]

  private var sounds: [String: SystemSoundID] = [:]
  private var lengths: [String: TimeInterval] = [:]
  private var dialer: AVAudioPlayer?

  private static let bundle: Bundle = {
    for candidate in [Bundle.main, Bundle(for: CallCuePlayer.self)] {
      if let url = candidate.url(forResource: "OctopVoiceCallTones", withExtension: "bundle"),
         let bundle = Bundle(url: url) {
        return bundle
      }
    }
    return Bundle.main
  }()

  private static func url(_ name: String) -> URL? {
    bundle.url(forResource: "call-tone-\(name)", withExtension: "wav")
  }

  private init() {
    for name in Self.names {
      guard let url = Self.url(name) else { continue }
      var id: SystemSoundID = 0
      if AudioServicesCreateSystemSoundID(url as CFURL, &id) == noErr { sounds[name] = id }
      if let file = try? AVAudioFile(forReading: url) {
        lengths[name] = Double(file.length) / file.processingFormat.sampleRate
      }
    }
  }

  /// Plays `name`; returns how long it sounds (the microphone sends silence meanwhile).
  func play(_ name: String) -> TimeInterval {
    guard let id = sounds[name] else { return 0 }
    AudioServicesPlaySystemSound(id)
    return lengths[name] ?? 0
  }

  /// The ring-back loop while the call connects.
  func startDialing() {
    guard dialer == nil, let url = Self.url("dialing") else { return }
    let session = AVAudioSession.sharedInstance()
    // Before the call's own session: `ambient` follows the ringer switch and leaves other audio playing.
    if session.category != .playAndRecord {
      try? session.setCategory(.ambient, options: [.mixWithOthers])
      try? session.setActive(true)
    }
    guard let player = try? AVAudioPlayer(contentsOf: url) else { return }
    player.numberOfLoops = -1
    player.volume = 0.8
    player.play()
    dialer = player
  }

  func stopDialing() {
    guard let dialer else { return }
    self.dialer = nil
    dialer.setVolume(0, fadeDuration: 0.08)
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) { dialer.stop() }
  }
}

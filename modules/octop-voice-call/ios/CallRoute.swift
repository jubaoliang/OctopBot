import AVFoundation

/// Where the model's voice comes out. JS localizes `kind`; `name` is the device's own name, if any.
struct CallRoute: Equatable {
  enum Kind: String { case speaker, receiver, headphones, bluetooth, car, airplay, other }

  var kind: Kind
  var name: String

  /// A headset or another device took over; the speaker toggle no longer applies.
  var isExternal: Bool { kind != .speaker && kind != .receiver }

  var payload: [String: Any?] {
    ["kind": kind.rawValue, "name": name, "external": isExternal]
  }

  static func describe(portType: AVAudioSession.Port, portName: String) -> CallRoute {
    let name = portName.trimmingCharacters(in: .whitespacesAndNewlines)
    switch portType {
    case .builtInSpeaker: return CallRoute(kind: .speaker, name: "")
    case .builtInReceiver: return CallRoute(kind: .receiver, name: "")
    case .headphones, .headsetMic: return CallRoute(kind: .headphones, name: "")
    case .bluetoothHFP, .bluetoothA2DP, .bluetoothLE: return CallRoute(kind: .bluetooth, name: name)
    case .carAudio: return CallRoute(kind: .car, name: name)
    case .airPlay: return CallRoute(kind: .airplay, name: name)
    default: return CallRoute(kind: .other, name: name)
    }
  }

  static func current(_ session: AVAudioSession = .sharedInstance()) -> CallRoute? {
    guard let output = session.currentRoute.outputs.first else { return nil }
    return describe(portType: output.portType, portName: output.portName)
  }

  /// Whether a headset or car is connected (the route picker then lists more than the phone).
  static func hasExternalOutput(_ session: AVAudioSession = .sharedInstance()) -> Bool {
    let external: Set<AVAudioSession.Port> = [.headphones, .headsetMic, .bluetoothHFP, .bluetoothA2DP, .bluetoothLE, .carAudio, .usbAudio]
    return session.currentRoute.outputs.contains { external.contains($0.portType) }
      || (session.availableInputs ?? []).contains { external.contains($0.portType) }
  }
}

/**
 * Small decisions of a voice call, kept apart from the UI, the audio and the
 * socket so they can be tested. Pure TypeScript.
 */

/** Who is talking, as the realtime model reports it. */
export type CallState = 'listening' | 'user_speaking' | 'thinking' | 'bot_speaking';

/** The call as the screen shows it. */
export type CallPhase = 'connecting' | 'live' | 'reconnecting' | 'ended';

/** The shared call cue sounds (`modules/octop-voice-call` ships the files). */
export type CallCue =
  | 'dialing'
  | 'connected'
  | 'ended'
  | 'mute_on'
  | 'mute_off'
  | 'reconnecting'
  | 'reconnected'
  | 'warning'
  | 'failed';

export type CueHaptic = 'light' | 'medium' | 'success' | 'warning' | 'error';

export function cueHaptic(cue: CallCue): CueHaptic {
  switch (cue) {
    case 'connected':
      return 'success';
    case 'warning':
      return 'warning';
    case 'failed':
      return 'error';
    case 'ended':
    case 'reconnecting':
      return 'medium';
    default:
      return 'light';
  }
}

/** A cue never sounds over the model's voice (the haptic still plays). */
export function cueSounds(botSpeaking: boolean): boolean {
  return !botSpeaking;
}

/** Where the model's voice comes out. */
export interface CallRoute {
  kind: 'speaker' | 'receiver' | 'headphones' | 'bluetooth' | 'car' | 'airplay' | 'other';
  /** The device's own name ("AirPods Pro"); empty for built-in outputs. */
  name: string;
  /** A headset or another device took over; the speaker toggle no longer applies. */
  external: boolean;
}

/** "03:07": minutes and seconds, as the call screen and the call card show them. */
export function callClock(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
}

export interface Caption {
  id: string;
  speaker: 'user' | 'bot';
  text: string;
  final: boolean;
}

/** Enough to scroll back through a long call. */
export const CAPTION_LIMIT = 60;

/** Replaces the line with the same id (transcripts arrive whole, not as deltas), else appends. */
export function upsertCaption(captions: readonly Caption[], next: Caption): Caption[] {
  if (!next.text) {
    return [...captions];
  }
  const index = captions.findIndex(line => line.id === next.id);
  if (index !== -1) {
    const copy = [...captions];
    copy[index] = next;
    return copy;
  }
  const appended = [...captions, next];
  return appended.length > CAPTION_LIMIT
    ? appended.slice(appended.length - CAPTION_LIMIT)
    : appended;
}

/** What the status line under the portrait says, as a key the screen localizes. */
export type CallStatus =
  | 'connecting'
  | 'ended'
  | 'reconnecting'
  | 'paused'
  | 'muted'
  | 'listening'
  | 'hearing'
  | 'thinking'
  | 'speaking';

export function callStatus(input: {
  phase: CallPhase;
  state: CallState;
  muted: boolean;
  upstreamReconnecting: boolean;
  audioInterrupted: boolean;
}): CallStatus {
  if (input.phase === 'connecting') {
    return 'connecting';
  }
  if (input.phase === 'ended') {
    return 'ended';
  }
  if (input.phase === 'reconnecting' || input.upstreamReconnecting) {
    return 'reconnecting';
  }
  if (input.audioInterrupted) {
    return 'paused';
  }
  if (input.muted && input.state !== 'bot_speaking' && input.state !== 'thinking') {
    return 'muted';
  }
  switch (input.state) {
    case 'listening':
      return 'listening';
    case 'user_speaking':
      return 'hearing';
    case 'thinking':
      return 'thinking';
    case 'bot_speaking':
      return 'speaking';
  }
}

/** Codes whose fix is the user's own key (shown with a way to the voice-call settings). */
export const KEY_CODES = [
  'VOICE_CALL_KEY_REQUIRED',
  'VOICE_CALL_KEY_INVALID',
  'VOICE_CALL_KEY_NO_BALANCE',
  'LYNXCE_KEY_INVALID',
  'LYNXCE_NO_CREDITS',
] as const;

export function isKeyProblem(code: string | null | undefined): boolean {
  return KEY_CODES.some(item => item === code);
}

/** What tapping the call button does, before any socket opens. */
export type CallPreflight = 'dial' | 'keyRequired' | 'explainMicrophone' | 'microphoneDenied';

export function callPreflight(input: {
  hasKey: boolean;
  microphone: 'granted' | 'denied' | 'undetermined';
  injectedMicrophone: boolean;
}): CallPreflight {
  if (!input.hasKey) {
    return 'keyRequired';
  }
  if (!input.injectedMicrophone) {
    if (input.microphone === 'undetermined') {
      return 'explainMicrophone';
    }
    if (input.microphone === 'denied') {
      return 'microphoneDenied';
    }
  }
  return 'dial';
}

/** The call's motion: the portrait's ring follows whoever is talking. */
export function ringLevel(state: CallState, micLevel: number, botLevel: number): number {
  return state === 'bot_speaking' ? botLevel : micLevel;
}

/** Quantize a 0…1 level to steps of 0.05 (plenty for the ring, fewer renders). */
export function levelStep(level: number): number {
  return Math.round(Math.min(1, Math.max(0, level)) * 20) / 20;
}

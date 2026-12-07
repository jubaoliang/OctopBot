/**
 * Microphone capture for cloud STT uploads (`POST /api/voice/stt`).
 *
 * The ONLY place expo-audio recording APIs are imported (AGENTS.md wrapper
 * hygiene). Native modules are required lazily so a stale native binary
 * (missing ExpoAudio after a JS-only upgrade) cannot redbox the whole app
 * at ChatInput import time — cloud STT simply reports unavailable.
 *
 * Every server STT provider accepts 16 kHz mono 16-bit PCM WAV — the same
 * format the Octop web dashboard converts its recordings to. Tencent ASR
 * runs a `16k_*` engine and Xiaomi MiMo takes only WAV or MP3, so the
 * compressed AAC/M4A that `AudioRecorder` produces is rejected by both.
 * expo-audio's `AudioStream` captures raw PCM on Android (AudioRecord) and
 * iOS (AVAudioEngine, resampled to the requested rate) and writes it into a
 * WAV container natively, so no transcoding happens in JS.
 */

export interface RecordedAudio {
  /** Local file URI; wrap with `localFilePart` before FormData upload. */
  uri: string;
  /** MIME type for the multipart part. */
  mimeType: string;
  /** Suggested filename for the multipart part. */
  filename: string;
}

export interface AudioRecorderHandle {
  /** Request mic permission and begin recording. */
  start: () => Promise<void>;
  /** Stop and return the captured file, or null if nothing was recorded. */
  stop: () => Promise<RecordedAudio | null>;
  /** Discard an in-flight recording without uploading. */
  cancel: () => Promise<void>;
}

export type AudioRecorderErrorCode =
  /** ExpoAudio (or its PCM stream) is not linked in this binary. */
  | 'unavailable'
  /** The user denied microphone access. */
  | 'mic_denied'
  /** Permission is granted but the microphone could not start (busy, no input). */
  | 'start_failed'
  /** `cancel()` ran while `start()` was still in flight. */
  | 'cancelled';

export class AudioRecorderError extends Error {
  constructor(
    readonly code: AudioRecorderErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'AudioRecorderError';
  }
}

/** Upload format shared with the web dashboard: 16 kHz, mono, 16-bit PCM WAV. */
export const STT_SAMPLE_RATE = 16_000;
export const STT_MIME_TYPE = 'audio/wav';
export const STT_FILENAME = 'recording.wav';
/** A WAV file with nothing after its 44-byte header holds no audio. */
const WAV_HEADER_BYTES = 44;

type ExpoAudioModule = typeof import('expo-audio');
type ExpoAudioNativeModule = typeof import('expo-audio/build/AudioModule').default;
type AudioStreamInstance = InstanceType<ExpoAudioNativeModule['AudioStream']>;

interface LoadedAudio {
  audio: ExpoAudioModule;
  native: ExpoAudioNativeModule;
}

let cached: LoadedAudio | null | undefined;

function loadAudio(): LoadedAudio | null {
  if (cached !== undefined) {
    return cached;
  }
  try {
    // Lazy: ExpoAudio is only linked after a native rebuild with the plugin.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const audio = require('expo-audio') as ExpoAudioModule;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const native = require('expo-audio/build/AudioModule').default as ExpoAudioNativeModule;
    // `typeof` guards a binary whose ExpoAudio predates the PCM stream class.
    cached = typeof native.AudioStream === 'function' ? { audio, native } : null;
    return cached;
  } catch {
    cached = null;
    return null;
  }
}

/** True when the native ExpoAudio module is linked in this binary. */
export function isAudioRecorderAvailable(): boolean {
  return loadAudio() !== null;
}

/**
 * Android reports stream files as `file:/data/…` (java.net.URL); expo-file-system
 * and fetch expect the `file:///…` form iOS already returns.
 */
export function normalizeFileUri(uri: string): string {
  return uri.replace(/^file:\/(?!\/)/, 'file:///');
}

/**
 * Stops and frees the stream, then hands the audio session back. On iOS the
 * stream switches the session to the record category and leaves it there;
 * resetting the mode lets playback (and audio from other apps) resume.
 */
async function release(stream: AudioStreamInstance, audio: ExpoAudioModule): Promise<void> {
  try {
    stream.stop();
  } catch {
    // Already stopped.
  }
  stream.release();
  await audio.setAudioModeAsync({ allowsRecording: false }).catch(() => undefined);
}

function describe(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

/**
 * Imperative recorder factory — keeps recording out of React trees so the
 * composer can start/stop without mounting a dedicated recorder component.
 */
export function createAudioRecorder(): AudioRecorderHandle {
  let stream: AudioStreamInstance | null = null;
  let cancelled = false;

  return {
    start: async () => {
      const loaded = loadAudio();
      if (!loaded) {
        throw new AudioRecorderError('unavailable', 'ExpoAudio PCM stream is not linked');
      }
      const permission = await loaded.audio.requestRecordingPermissionsAsync();
      if (cancelled) {
        throw new AudioRecorderError('cancelled', 'recording cancelled before it started');
      }
      if (!permission.granted) {
        throw new AudioRecorderError('mic_denied', 'microphone permission denied');
      }

      const next = new loaded.native.AudioStream({
        sampleRate: STT_SAMPLE_RATE,
        channels: 1,
        encoding: 'int16',
      });
      try {
        await next.start();
        await next.startFileRecordingAsync({ format: 'wav' });
      } catch (cause) {
        await release(next, loaded.audio);
        throw new AudioRecorderError('start_failed', describe(cause));
      }
      if (cancelled) {
        await release(next, loaded.audio);
        throw new AudioRecorderError('cancelled', 'recording cancelled before it started');
      }
      stream = next;
    },

    stop: async () => {
      const current = stream;
      stream = null;
      if (!current) {
        return null;
      }
      try {
        const file = await current.stopFileRecordingAsync();
        if (!file.uri || file.size <= WAV_HEADER_BYTES) {
          return null;
        }
        return { uri: normalizeFileUri(file.uri), mimeType: STT_MIME_TYPE, filename: STT_FILENAME };
      } finally {
        const loaded = loadAudio();
        if (loaded) {
          await release(current, loaded.audio);
        }
      }
    },

    cancel: async () => {
      cancelled = true;
      const current = stream;
      stream = null;
      if (current) {
        await current.stopFileRecordingAsync().catch(() => undefined);
        const loaded = loadAudio();
        if (loaded) {
          await release(current, loaded.audio);
        }
      }
    },
  };
}

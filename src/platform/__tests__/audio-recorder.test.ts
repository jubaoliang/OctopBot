import { requestRecordingPermissionsAsync, setAudioModeAsync } from 'expo-audio';
import AudioModule from 'expo-audio/build/AudioModule';
import type { PermissionResponse } from 'expo-audio';

import {
  AudioRecorderError,
  STT_MIME_TYPE,
  STT_SAMPLE_RATE,
  createAudioRecorder,
  normalizeFileUri,
} from '../audio-recorder';

jest.mock('expo-audio', () => ({
  requestRecordingPermissionsAsync: jest.fn(),
  setAudioModeAsync: jest.fn(() => Promise.resolve()),
}));
jest.mock('expo-audio/build/AudioModule', () => ({
  __esModule: true,
  default: { AudioStream: jest.fn() },
}));

const permission = jest.mocked(requestRecordingPermissionsAsync);
const audioMode = jest.mocked(setAudioModeAsync);
const AudioStream = jest.mocked(AudioModule.AudioStream);

function fakeStream(file = { uri: 'file:/data/cache/AudioStream/stream-1.wav', size: 32_044 }) {
  return {
    start: jest.fn(() => Promise.resolve()),
    stop: jest.fn(),
    release: jest.fn(),
    startFileRecordingAsync: jest.fn(() => Promise.resolve({ uri: file.uri })),
    stopFileRecordingAsync: jest.fn(() => Promise.resolve(file)),
  };
}

function useStream(stream: ReturnType<typeof fakeStream>) {
  AudioStream.mockImplementation(
    () => stream as unknown as InstanceType<typeof AudioModule.AudioStream>,
  );
}

function granted(value: boolean) {
  permission.mockResolvedValue({ granted: value } as PermissionResponse);
}

async function codeOf(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
    return undefined;
  } catch (cause) {
    return cause instanceof AudioRecorderError ? cause.code : 'other';
  }
}

describe('normalizeFileUri', () => {
  it('expands Android single-slash file URLs', () => {
    expect(normalizeFileUri('file:/data/user/0/app/cache/a.wav')).toBe(
      'file:///data/user/0/app/cache/a.wav',
    );
  });

  it('leaves well-formed URIs alone', () => {
    expect(normalizeFileUri('file:///var/mobile/a.wav')).toBe('file:///var/mobile/a.wav');
  });
});

describe('createAudioRecorder', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    audioMode.mockResolvedValue(undefined);
  });

  it('records 16 kHz mono 16-bit PCM into a WAV file', async () => {
    granted(true);
    const stream = fakeStream();
    useStream(stream);

    const recorder = createAudioRecorder();
    await recorder.start();

    expect(AudioStream).toHaveBeenCalledWith({
      sampleRate: STT_SAMPLE_RATE,
      channels: 1,
      encoding: 'int16',
    });
    expect(stream.start).toHaveBeenCalled();
    expect(stream.startFileRecordingAsync).toHaveBeenCalledWith({ format: 'wav' });

    await expect(recorder.stop()).resolves.toEqual({
      uri: 'file:///data/cache/AudioStream/stream-1.wav',
      mimeType: STT_MIME_TYPE,
      filename: 'recording.wav',
    });
    expect(stream.release).toHaveBeenCalled();
    // The iOS session is handed back so playback can resume.
    expect(audioMode).toHaveBeenCalledWith({ allowsRecording: false });
  });

  it('returns null for a header-only recording', async () => {
    granted(true);
    useStream(fakeStream({ uri: 'file:///cache/empty.wav', size: 44 }));
    const recorder = createAudioRecorder();
    await recorder.start();
    await expect(recorder.stop()).resolves.toBeNull();
  });

  it('reports a denied permission as mic_denied without opening the mic', async () => {
    granted(false);
    await expect(codeOf(createAudioRecorder().start())).resolves.toBe('mic_denied');
    expect(AudioStream).not.toHaveBeenCalled();
  });

  it('reports a microphone that cannot start as start_failed, not a permission problem', async () => {
    granted(true);
    const stream = fakeStream();
    stream.start.mockRejectedValue(new Error('microphone is held by another app'));
    useStream(stream);

    await expect(codeOf(createAudioRecorder().start())).resolves.toBe('start_failed');
    expect(stream.release).toHaveBeenCalled();
  });

  it('tears the stream down when cancelled while the permission prompt is open', async () => {
    let answer: (value: PermissionResponse) => void = () => undefined;
    permission.mockReturnValue(
      new Promise<PermissionResponse>(resolve => {
        answer = resolve;
      }),
    );
    const recorder = createAudioRecorder();
    const starting = codeOf(recorder.start());
    await recorder.cancel();
    answer({ granted: true } as PermissionResponse);

    await expect(starting).resolves.toBe('cancelled');
    expect(AudioStream).not.toHaveBeenCalled();
  });

  it('stops a stream that finished starting after cancel()', async () => {
    granted(true);
    const stream = fakeStream();
    let opened: () => void = () => undefined;
    stream.start.mockReturnValue(
      new Promise<void>(resolve => {
        opened = resolve;
      }),
    );
    useStream(stream);

    const recorder = createAudioRecorder();
    const starting = codeOf(recorder.start());
    await Promise.resolve();
    await Promise.resolve();
    await recorder.cancel();
    opened();

    await expect(starting).resolves.toBe('cancelled');
    expect(stream.release).toHaveBeenCalled();
    await expect(recorder.stop()).resolves.toBeNull();
  });
});

import { DEFAULT_REALTIME_MODEL, DEFAULT_REALTIME_URL, LYNXCE_REALTIME_URL } from '../realtime';
import {
  CALL_KEY_STORAGE,
  CALL_LYNXCE_KEY_STORAGE,
  DEFAULT_CALL_ENDPOINT,
  DEFAULT_CALL_PREFS,
  endpointFor,
  keyStorageFor,
  hasOwnVoice,
  isDefaultEndpoint,
  parseCallEndpoint,
  parseCallPrefs,
  serializeCallEndpoint,
  serializeCallPrefs,
  voiceFor,
  withAgentVoice,
} from '../settings';
import { DEFAULT_VOICE } from '../voices';

describe('call preferences', () => {
  it('falls back to the defaults for missing or broken data', () => {
    expect(parseCallPrefs(null)).toEqual(DEFAULT_CALL_PREFS);
    expect(parseCallPrefs('not json')).toEqual(DEFAULT_CALL_PREFS);
    expect(parseCallPrefs('[1]')).toEqual(DEFAULT_CALL_PREFS);
  });

  it('keeps what it understands field by field', () => {
    const prefs = parseCallPrefs(
      JSON.stringify({
        voice: 'Andy_v3.1',
        greeting: false,
        speaker: 'yes',
        agentVoices: { a: 'Emily_v3.1', b: 'gone_v1', c: 3 },
      }),
    );
    expect(prefs).toEqual({
      ...DEFAULT_CALL_PREFS,
      voice: 'Andy_v3.1',
      greeting: false,
      agentVoices: { a: 'Emily_v3.1' },
    });
    expect(parseCallPrefs(JSON.stringify({ voice: 'gone_v1' })).voice).toBe(DEFAULT_VOICE);
  });

  it('round-trips through storage', () => {
    const prefs = { ...DEFAULT_CALL_PREFS, speaker: false, captionsExpanded: true };
    expect(parseCallPrefs(serializeCallPrefs(prefs))).toEqual(prefs);
  });

  it('gives an expert its own voice or lets it follow the default', () => {
    let prefs = withAgentVoice(DEFAULT_CALL_PREFS, 'a', 'Andy_v3.1');
    expect(voiceFor(prefs, 'a')).toBe('Andy_v3.1');
    expect(voiceFor(prefs, 'b')).toBe(DEFAULT_VOICE);
    expect(hasOwnVoice(prefs, 'a')).toBe(true);
    prefs = withAgentVoice(prefs, 'a', null);
    expect(hasOwnVoice(prefs, 'a')).toBe(false);
    expect(DEFAULT_CALL_PREFS.agentVoices).toEqual({});
  });
});

describe('call line', () => {
  it('defaults to the Qwen key and keeps a stored Lynxce choice', () => {
    expect(parseCallPrefs(null).provider).toBe('dashscope');
    expect(parseCallPrefs(JSON.stringify({ provider: 'lynxce' })).provider).toBe('lynxce');
    expect(parseCallPrefs(JSON.stringify({ provider: 'other' })).provider).toBe('dashscope');
  });

  it('keeps one key slot per line', () => {
    expect(keyStorageFor('dashscope')).toBe(CALL_KEY_STORAGE);
    expect(keyStorageFor('lynxce')).toBe(CALL_LYNXCE_KEY_STORAGE);
  });

  it('sends Lynxce calls to the relay and Qwen calls to the saved endpoint', () => {
    const custom = { url: 'wss://own.test/realtime', model: 'm2' };
    expect(endpointFor('lynxce', 'k', custom)).toEqual({
      provider: 'lynxce',
      apiKey: 'k',
      url: LYNXCE_REALTIME_URL,
      model: DEFAULT_REALTIME_MODEL,
    });
    expect(endpointFor('dashscope', 'k', custom)).toEqual({
      provider: 'dashscope',
      apiKey: 'k',
      ...custom,
    });
    expect(endpointFor('dashscope', 'k', DEFAULT_CALL_ENDPOINT).url).toBe(DEFAULT_REALTIME_URL);
  });
});

describe('call endpoint', () => {
  it('defaults to the built-in realtime service', () => {
    const endpoint = parseCallEndpoint(undefined);
    expect(endpoint).toEqual({ url: DEFAULT_REALTIME_URL, model: DEFAULT_REALTIME_MODEL });
    expect(isDefaultEndpoint(endpoint)).toBe(true);
  });

  it('keeps a valid custom endpoint and drops an invalid one', () => {
    const custom = { url: 'wss://example.test/realtime', model: 'm-1' };
    expect(parseCallEndpoint(serializeCallEndpoint(custom))).toEqual(custom);
    expect(isDefaultEndpoint(custom)).toBe(false);
    expect(parseCallEndpoint(JSON.stringify({ url: 'https://x', model: 'bad model' }))).toEqual({
      url: DEFAULT_REALTIME_URL,
      model: DEFAULT_REALTIME_MODEL,
    });
  });
});

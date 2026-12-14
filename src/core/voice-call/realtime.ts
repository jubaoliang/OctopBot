/**
 * The realtime model's side of a call: where to connect, the session
 * settings, and how its refusals map to the codes the call screen explains.
 * Pure TypeScript.
 *
 * The phone connects with a key the user pasted, through one of two routes:
 * - `dashscope`: Alibaba Cloud Model Studio directly, billed by Alibaba Cloud;
 * - `lynxce`: Lynxce's realtime relay with a Lynxce open-gateway key, billed
 *   in Lynxce credits (the relay holds the model key).
 * Nothing goes through the Octop server. Both speak the model's own event
 * protocol (`session.update`, `input_audio_buffer.append`,
 * `response.audio.delta`, …); the relay adds `lynxce.*` events, which the
 * call ignores.
 */

export const DEFAULT_REALTIME_URL = 'wss://dashscope.aliyuncs.com/api-ws/v1/realtime';
export const DEFAULT_REALTIME_MODEL = 'qwen-audio-3.1-realtime-flash';
export const LYNXCE_REALTIME_URL = 'wss://api.lynxce.cn/api/v1/realtime';

/** Whose key a call uses. */
export type CallProvider = 'dashscope' | 'lynxce';
export const CALL_PROVIDERS: readonly CallProvider[] = ['dashscope', 'lynxce'];

export function isCallProvider(value: unknown): value is CallProvider {
  return value === 'dashscope' || value === 'lynxce';
}

/** The relay serves open-gateway keys only for this app id. */
const LYNXCE_APP_HEADER = { 'X-Lynxce-App': 'octopbot' } as const;
const LYNXCE_CALL_ID_HEADER = 'X-Lynxce-Call-Id';

export const INPUT_RATE = 16_000;
export const OUTPUT_RATE = 24_000;
export const MAX_KEY_LENGTH = 256;

export interface RealtimeEndpoint {
  provider: CallProvider;
  apiKey: string;
  /** `wss://…/realtime`; the model goes in the query. */
  url: string;
  model: string;
}

/** The key as pasted, trimmed; null when it cannot be a key. */
export function cleanKey(raw: string): string | null {
  const key = raw.trim();
  if (!key || key.length > MAX_KEY_LENGTH || /\s/.test(key)) {
    return null;
  }
  return key;
}

/** "****ab12": enough to tell keys apart, never the key. */
export function keyHint(key: string): string {
  return key.length > 8 ? `****${key.slice(-4)}` : '****';
}

/** A `wss://` (or `ws://` for a local test) realtime URL; null for anything else. */
export function cleanRealtimeUrl(raw: string): string | null {
  const value = raw.trim();
  if (!value) {
    return DEFAULT_REALTIME_URL;
  }
  if (!/^wss?:\/\/[^\s/?#]+[^\s]*$/i.test(value)) {
    return null;
  }
  return value.replace(/[?#].*$/, '').replace(/\/+$/, '');
}

export function cleanModel(raw: string): string | null {
  const value = raw.trim();
  if (!value) {
    return DEFAULT_REALTIME_MODEL;
  }
  return /^[\w.:-]{1,80}$/.test(value) ? value : null;
}

export function realtimeUrl(endpoint: RealtimeEndpoint): string {
  return `${endpoint.url}?model=${encodeURIComponent(endpoint.model)}`;
}

/** A fresh id for one relay connection; the relay bills and logs by it. */
export function newCallId(random: () => number = Math.random): string {
  let id = '';
  for (let i = 0; i < 24; i += 1) {
    id += Math.floor(random() * 16).toString(16);
  }
  return id;
}

export function realtimeHeaders(
  endpoint: RealtimeEndpoint,
  callId: string = newCallId(),
): Record<string, string> {
  const auth = { Authorization: `Bearer ${endpoint.apiKey}` };
  if (endpoint.provider === 'lynxce') {
    return { ...LYNXCE_APP_HEADER, [LYNXCE_CALL_ID_HEADER]: callId, ...auth };
  }
  return auth;
}

/**
 * The `session.update` body: server VAD turns, built-in transcription, web
 * search on, and the task functions when the call may hand work over.
 */
export function sessionConfig(input: {
  instructions: string;
  voice: string;
  tools?: Record<string, unknown>[] | null;
}): Record<string, unknown> {
  const config: Record<string, unknown> = {
    modalities: ['text', 'audio'],
    voice: input.voice,
    instructions: input.instructions,
    turn_detection: { type: 'server_vad', silence_duration_ms: 500 },
    max_history_turns: 20,
    enable_search: true,
  };
  if (input.tools && input.tools.length > 0) {
    config.tools = input.tools;
  }
  return config;
}

/** Fatal call codes; the call screen explains each (`strings.voiceCall.codes`). */
export type CallErrorCode =
  | 'VOICE_CALL_KEY_REQUIRED'
  | 'VOICE_CALL_KEY_INVALID'
  | 'VOICE_CALL_KEY_NO_BALANCE'
  | 'LYNXCE_KEY_INVALID'
  | 'LYNXCE_NO_CREDITS'
  | 'VOICE_CALL_UNAVAILABLE'
  | 'VOICE_CALL_BUSY'
  | 'NETWORK_ERROR'
  | 'MIC_DENIED'
  | 'MIC_UNAVAILABLE';

export class CallError extends Error {
  constructor(readonly code: CallErrorCode) {
    super(code);
    this.name = 'CallError';
  }
}

function keyInvalid(provider: CallProvider): CallError {
  return new CallError(provider === 'lynxce' ? 'LYNXCE_KEY_INVALID' : 'VOICE_CALL_KEY_INVALID');
}

function noBalance(provider: CallProvider): CallError {
  return new CallError(provider === 'lynxce' ? 'LYNXCE_NO_CREDITS' : 'VOICE_CALL_KEY_NO_BALANCE');
}

/** A refused handshake, by its HTTP status. */
export function statusError(status: number, provider: CallProvider = 'dashscope'): CallError {
  if (status === 401 || status === 403) {
    return keyInvalid(provider);
  }
  if (status === 402) {
    return noBalance(provider);
  }
  if (status === 429) {
    return new CallError('VOICE_CALL_BUSY');
  }
  if (status === 404 || status === 501 || status === 503) {
    return new CallError('VOICE_CALL_UNAVAILABLE');
  }
  return new CallError('NETWORK_ERROR');
}

/**
 * React Native reports a refused WebSocket upgrade only as text ("Expected
 * HTTP 101 response but was '401 Unauthorized'", "Received bad response
 * code from server: 401."); read the status out of it.
 */
export function handshakeStatus(message: string | null | undefined): number | null {
  if (!message) {
    return null;
  }
  const match = /(?:response(?: code)?(?: from server)?|but was)\D{0,6}([1-5]\d\d)\b/i.exec(
    message,
  );
  return match ? Number(match[1]) : null;
}

/** DashScope's error codes for a key it refuses, and for an account in arrears. */
const KEY_INVALID = new Set(['invalidapikey', 'invalid_api_key', 'accessdenied', 'unauthorized']);
const NO_BALANCE = new Set(['arrearage', 'insufficient_quota', 'accessdenied.unpurchased']);

/** An `error` event while the session starts. */
export function eventError(error: unknown, provider: CallProvider = 'dashscope'): CallError {
  if (error !== null && typeof error === 'object') {
    const code = (error as { code?: unknown }).code;
    const normalized = (typeof code === 'string' ? code : '').toLowerCase();
    if (KEY_INVALID.has(normalized)) {
      return keyInvalid(provider);
    }
    if (NO_BALANCE.has(normalized)) {
      return noBalance(provider);
    }
  }
  return new CallError('VOICE_CALL_UNAVAILABLE');
}

/**
 * The relay's own close codes (4401 key refused, 4402 out of credits, 4429
 * busy, 4503 calls switched off); null for any other close.
 */
export function closeError(code: number | null): CallError | null {
  switch (code) {
    case 4401:
      return new CallError('LYNXCE_KEY_INVALID');
    case 4402:
      return new CallError('LYNXCE_NO_CREDITS');
    case 4429:
      return new CallError('VOICE_CALL_BUSY');
    case 4503:
      return new CallError('VOICE_CALL_UNAVAILABLE');
    default:
      return null;
  }
}

/** The model closes a session after a few silent minutes; reconnect without a banner. */
export function isIdleClose(error: unknown): boolean {
  return (
    error !== null &&
    typeof error === 'object' &&
    (error as { code?: unknown }).code === 'response_idle_timeout'
  );
}

/** Parses one text frame; anything but a JSON object is ignored. */
export function parseEvent(raw: unknown): Record<string, unknown> | null {
  if (typeof raw !== 'string') {
    return null;
  }
  try {
    const value: unknown = JSON.parse(raw);
    return value !== null && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/**
 * Voice-call settings kept on this device. Pure: the provider owns storage,
 * this module owns the shape, the defaults and tolerant parsing.
 *
 * The API key is stored on its own (secure storage) and never appears in
 * these preferences; the endpoint (base URL and model) is stored next to it.
 */

import {
  cleanModel,
  cleanRealtimeUrl,
  DEFAULT_REALTIME_MODEL,
  DEFAULT_REALTIME_URL,
  isCallProvider,
  LYNXCE_REALTIME_URL,
  type CallProvider,
  type RealtimeEndpoint,
} from './realtime';
import { DEFAULT_VOICE, knownVoice } from './voices';

/** Storage keys; the key and the endpoint live in secure storage. */
export const CALL_KEY_STORAGE = 'voiceCall.apiKey';
export const CALL_LYNXCE_KEY_STORAGE = 'voiceCall.lynxceKey';
export const CALL_ENDPOINT_STORAGE = 'voiceCall.endpoint';
export const CALL_PREFS_STORAGE = 'voiceCall.preferences';

export interface CallPrefs {
  /** Whose key calls use: the user's own Qwen (DashScope) key or a Lynxce key. */
  provider: CallProvider;
  /** The default voice; an expert without its own voice uses it. */
  voice: string;
  /** The expert speaks first when the call connects. */
  greeting: boolean;
  /** Calls start on the speaker (else the earpiece). */
  speaker: boolean;
  /** An expert's own voice, by agent id. */
  agentVoices: Readonly<Record<string, string>>;
  /** The call screen shows every caption line, not the last two. */
  captionsExpanded: boolean;
  /** The one-time "headphones work best" tip was shown. */
  headphoneTipShown: boolean;
}

export const DEFAULT_CALL_PREFS: CallPrefs = {
  provider: 'dashscope',
  voice: DEFAULT_VOICE,
  greeting: true,
  speaker: true,
  agentVoices: {},
  captionsExpanded: false,
  headphoneTipShown: false,
};

function record(raw: string | null | undefined): Record<string, unknown> | null {
  if (!raw) {
    return null;
  }
  try {
    const data: unknown = JSON.parse(raw);
    return typeof data === 'object' && data !== null && !Array.isArray(data)
      ? (data as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function flag(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

/** Reads stored preferences field by field; unknown voices fall back. */
export function parseCallPrefs(raw: string | null | undefined): CallPrefs {
  const stored = record(raw);
  if (!stored) {
    return DEFAULT_CALL_PREFS;
  }
  const agentVoices: Record<string, string> = {};
  const voices = stored.agentVoices;
  if (typeof voices === 'object' && voices !== null && !Array.isArray(voices)) {
    for (const [agent, voice] of Object.entries(voices as Record<string, unknown>)) {
      if (typeof voice === 'string' && knownVoice(voice) === voice) {
        agentVoices[agent] = voice;
      }
    }
  }
  return {
    provider: isCallProvider(stored.provider) ? stored.provider : DEFAULT_CALL_PREFS.provider,
    voice: typeof stored.voice === 'string' ? knownVoice(stored.voice) : DEFAULT_VOICE,
    greeting: flag(stored.greeting, DEFAULT_CALL_PREFS.greeting),
    speaker: flag(stored.speaker, DEFAULT_CALL_PREFS.speaker),
    agentVoices,
    captionsExpanded: flag(stored.captionsExpanded, DEFAULT_CALL_PREFS.captionsExpanded),
    headphoneTipShown: flag(stored.headphoneTipShown, DEFAULT_CALL_PREFS.headphoneTipShown),
  };
}

export function serializeCallPrefs(prefs: CallPrefs): string {
  return JSON.stringify(prefs);
}

/** The voice a call with this expert uses. */
export function voiceFor(prefs: CallPrefs, agentId: string): string {
  return prefs.agentVoices[agentId] ?? prefs.voice;
}

/** Whether this expert has a voice of its own (not the default). */
export function hasOwnVoice(prefs: CallPrefs, agentId: string): boolean {
  return agentId in prefs.agentVoices;
}

/** Gives an expert its own voice, or (null) lets it follow the default. */
export function withAgentVoice(prefs: CallPrefs, agentId: string, voice: string | null): CallPrefs {
  const agentVoices = { ...prefs.agentVoices };
  if (voice === null) {
    delete agentVoices[agentId];
  } else {
    agentVoices[agentId] = knownVoice(voice);
  }
  return { ...prefs, agentVoices };
}

/** Where calls connect: a realtime WebSocket base URL and a model. */
export interface CallEndpoint {
  url: string;
  model: string;
}

export const DEFAULT_CALL_ENDPOINT: CallEndpoint = {
  url: DEFAULT_REALTIME_URL,
  model: DEFAULT_REALTIME_MODEL,
};

export function parseCallEndpoint(raw: string | null | undefined): CallEndpoint {
  const stored = record(raw);
  if (!stored) {
    return DEFAULT_CALL_ENDPOINT;
  }
  const url = typeof stored.url === 'string' ? cleanRealtimeUrl(stored.url) : null;
  const model = typeof stored.model === 'string' ? cleanModel(stored.model) : null;
  return { url: url ?? DEFAULT_REALTIME_URL, model: model ?? DEFAULT_REALTIME_MODEL };
}

export function serializeCallEndpoint(endpoint: CallEndpoint): string {
  return JSON.stringify(endpoint);
}

/** Whether the endpoint is the built-in one (the advanced fields are empty). */
export function isDefaultEndpoint(endpoint: CallEndpoint): boolean {
  return endpoint.url === DEFAULT_REALTIME_URL && endpoint.model === DEFAULT_REALTIME_MODEL;
}

/** Where each provider's key is kept (secure storage); switching keeps both. */
export function keyStorageFor(provider: CallProvider): string {
  return provider === 'lynxce' ? CALL_LYNXCE_KEY_STORAGE : CALL_KEY_STORAGE;
}

/**
 * What one call connects to. Lynxce calls always go to the relay with the
 * default model; the advanced endpoint applies to the user's own Qwen key.
 */
export function endpointFor(
  provider: CallProvider,
  apiKey: string,
  endpoint: CallEndpoint,
): RealtimeEndpoint {
  return provider === 'lynxce'
    ? { provider, apiKey, url: LYNXCE_REALTIME_URL, model: DEFAULT_REALTIME_MODEL }
    : { provider, apiKey, url: endpoint.url, model: endpoint.model };
}

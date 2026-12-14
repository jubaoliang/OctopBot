import { createContext, useContext } from 'react';

import type { RealtimeEndpoint } from '@/core/voice-call/realtime';
import type { CallEndpoint, CallPrefs } from '@/core/voice-call/settings';

/**
 * Isolated from `voice-call-settings.tsx` so Fast Refresh of provider logic
 * does not recreate the context object (which would make consumers see `null`).
 */
export interface VoiceCallSettingsValue {
  /** Storage has answered; until then the defaults show and no key is known. */
  ready: boolean;
  prefs: CallPrefs;
  /** Merges and persists a change; the screen updates at once. */
  update: (patch: Partial<CallPrefs>) => void;
  /** Gives an expert its own call voice, or (null) lets it follow the default. */
  setAgentVoice: (agentId: string, voice: string | null) => void;
  /** "****ab12" for the saved key of `prefs.provider`; null when there is none. Never the key. */
  keyHint: string | null;
  endpoint: CallEndpoint;
  /** Stores a cleaned key for `prefs.provider` in secure storage. */
  saveKey: (key: string) => Promise<void>;
  removeKey: () => Promise<void>;
  saveEndpoint: (endpoint: CallEndpoint) => Promise<void>;
  /** Reads the key from secure storage for one call; null without a key. */
  readEndpoint: () => Promise<RealtimeEndpoint | null>;
}

export const VoiceCallSettingsContext = createContext<VoiceCallSettingsValue | null>(null);

export function useVoiceCallSettings(): VoiceCallSettingsValue {
  const value = useContext(VoiceCallSettingsContext);
  if (!value) {
    throw new Error('useVoiceCallSettings must be used inside VoiceCallSettingsProvider');
  }
  return value;
}

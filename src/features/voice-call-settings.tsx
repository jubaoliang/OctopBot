import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

import { cleanKey, keyHint as hintFor } from '@/core/voice-call/realtime';
import {
  CALL_ENDPOINT_STORAGE,
  CALL_KEY_STORAGE,
  CALL_PREFS_STORAGE,
  DEFAULT_CALL_ENDPOINT,
  DEFAULT_CALL_PREFS,
  parseCallEndpoint,
  parseCallPrefs,
  serializeCallEndpoint,
  serializeCallPrefs,
  withAgentVoice,
  type CallEndpoint,
  type CallPrefs,
} from '@/core/voice-call/settings';
import {
  VoiceCallSettingsContext,
  type VoiceCallSettingsValue,
} from '@/features/voice-call-settings-context';
import type { SecureStorage } from '@/platform/secure-storage';

/**
 * Voice-call settings on this device: preferences, the realtime endpoint and
 * the user's own API key, all in the platform secure storage. The key is read
 * when a call starts and is never held in React state; only its hint is.
 */
export function VoiceCallSettingsProvider({
  storage,
  children,
}: {
  storage: SecureStorage;
  children: ReactNode;
}) {
  const [ready, setReady] = useState(false);
  const [prefs, setPrefs] = useState<CallPrefs>(DEFAULT_CALL_PREFS);
  const [endpoint, setEndpoint] = useState<CallEndpoint>(DEFAULT_CALL_ENDPOINT);
  const [keyHint, setKeyHint] = useState<string | null>(null);
  const prefsRef = useRef(prefs);
  // Changes made before the stored values arrive are laid over them.
  const pending = useRef<((value: CallPrefs) => CallPrefs)[] | null>([]);

  const commit = useCallback(
    (change: (value: CallPrefs) => CallPrefs) => {
      const next = change(prefsRef.current);
      prefsRef.current = next;
      setPrefs(next);
      if (pending.current) {
        pending.current.push(change);
        return;
      }
      void storage.set(CALL_PREFS_STORAGE, serializeCallPrefs(next)).catch(() => undefined);
    },
    [storage],
  );

  useEffect(() => {
    let cancelled = false;
    const read = (key: string) => storage.get(key).catch(() => null);
    void Promise.all([
      read(CALL_PREFS_STORAGE),
      read(CALL_ENDPOINT_STORAGE),
      read(CALL_KEY_STORAGE),
    ]).then(([rawPrefs, rawEndpoint, key]) => {
      if (cancelled) {
        return;
      }
      const queued = pending.current ?? [];
      pending.current = null;
      let next = parseCallPrefs(rawPrefs);
      for (const change of queued) {
        next = change(next);
      }
      prefsRef.current = next;
      setPrefs(next);
      if (queued.length > 0) {
        void storage.set(CALL_PREFS_STORAGE, serializeCallPrefs(next)).catch(() => undefined);
      }
      setEndpoint(parseCallEndpoint(rawEndpoint));
      setKeyHint(key ? hintFor(key) : null);
      setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [storage]);

  const update = useCallback(
    (patch: Partial<CallPrefs>) => commit(value => ({ ...value, ...patch })),
    [commit],
  );

  const setAgentVoice = useCallback(
    (agentId: string, voice: string | null) =>
      commit(value => withAgentVoice(value, agentId, voice)),
    [commit],
  );

  const saveKey = useCallback(
    async (raw: string) => {
      const key = cleanKey(raw);
      if (!key) {
        throw new Error('invalid key');
      }
      await storage.set(CALL_KEY_STORAGE, key);
      setKeyHint(hintFor(key));
    },
    [storage],
  );

  const removeKey = useCallback(async () => {
    await storage.delete(CALL_KEY_STORAGE);
    setKeyHint(null);
  }, [storage]);

  const saveEndpoint = useCallback(
    async (next: CallEndpoint) => {
      await storage.set(CALL_ENDPOINT_STORAGE, serializeCallEndpoint(next));
      setEndpoint(next);
    },
    [storage],
  );

  const readEndpoint = useCallback(async () => {
    const key = await storage.get(CALL_KEY_STORAGE).catch(() => null);
    const apiKey = key ? cleanKey(key) : null;
    return apiKey ? { apiKey, url: endpoint.url, model: endpoint.model } : null;
  }, [storage, endpoint]);

  const value: VoiceCallSettingsValue = {
    ready,
    prefs,
    update,
    setAgentVoice,
    keyHint,
    endpoint,
    saveKey,
    removeKey,
    saveEndpoint,
    readEndpoint,
  };

  return (
    <VoiceCallSettingsContext.Provider value={value}>{children}</VoiceCallSettingsContext.Provider>
  );
}

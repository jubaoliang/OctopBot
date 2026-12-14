import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

import { cleanKey, keyHint as hintFor, type CallProvider } from '@/core/voice-call/realtime';
import {
  CALL_ENDPOINT_STORAGE,
  CALL_KEY_STORAGE,
  CALL_LYNXCE_KEY_STORAGE,
  CALL_PREFS_STORAGE,
  DEFAULT_CALL_ENDPOINT,
  DEFAULT_CALL_PREFS,
  endpointFor,
  keyStorageFor,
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
 * the user's keys (their own Qwen key and a Lynxce key, one slot each), all in
 * the platform secure storage. A key is read when a call starts and is never
 * held in React state; only its hint is.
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
  const [hints, setHints] = useState<Record<CallProvider, string | null>>({
    dashscope: null,
    lynxce: null,
  });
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
      read(CALL_LYNXCE_KEY_STORAGE),
    ]).then(([rawPrefs, rawEndpoint, key, lynxceKey]) => {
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
      setHints({
        dashscope: key ? hintFor(key) : null,
        lynxce: lynxceKey ? hintFor(lynxceKey) : null,
      });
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

  const provider = prefs.provider;

  const saveKey = useCallback(
    async (raw: string) => {
      const key = cleanKey(raw);
      if (!key) {
        throw new Error('invalid key');
      }
      await storage.set(keyStorageFor(provider), key);
      setHints(current => ({ ...current, [provider]: hintFor(key) }));
    },
    [storage, provider],
  );

  const removeKey = useCallback(async () => {
    await storage.delete(keyStorageFor(provider));
    setHints(current => ({ ...current, [provider]: null }));
  }, [storage, provider]);

  const saveEndpoint = useCallback(
    async (next: CallEndpoint) => {
      await storage.set(CALL_ENDPOINT_STORAGE, serializeCallEndpoint(next));
      setEndpoint(next);
    },
    [storage],
  );

  const readEndpoint = useCallback(async () => {
    const key = await storage.get(keyStorageFor(provider)).catch(() => null);
    const apiKey = key ? cleanKey(key) : null;
    return apiKey ? endpointFor(provider, apiKey, endpoint) : null;
  }, [storage, endpoint, provider]);

  const value: VoiceCallSettingsValue = {
    ready,
    prefs,
    update,
    setAgentVoice,
    keyHint: hints[provider],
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

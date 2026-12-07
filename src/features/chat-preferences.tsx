import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import {
  CHAT_PREFERENCES_KEY,
  DEFAULT_CHAT_PREFERENCES,
  parseChatPreferences,
  serializeChatPreferences,
  type ChatPreferences,
} from '@/core/chat-preferences';
import {
  ChatPreferencesContext,
  type ChatPreferencesValue,
} from '@/features/chat-preferences-context';
import type { SecureStorage } from '@/platform/secure-storage';

/**
 * Chat reader preferences, persisted through the platform storage wrapper
 * (ThemeProvider pattern). Defaults apply until storage answers, and stay if
 * it fails.
 */
export function ChatPreferencesProvider({
  storage,
  children,
}: {
  storage: SecureStorage;
  children: ReactNode;
}) {
  const [preferences, setPreferences] = useState<ChatPreferences>(DEFAULT_CHAT_PREFERENCES);
  // A change made before hydration finishes must not be overwritten by it.
  const touchedRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    void storage
      .get(CHAT_PREFERENCES_KEY)
      .then(raw => {
        if (!cancelled && !touchedRef.current) {
          setPreferences(parseChatPreferences(raw));
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [storage]);

  const update = useCallback(
    (patch: Partial<ChatPreferences>) => {
      touchedRef.current = true;
      setPreferences(prev => {
        const next = { ...prev, ...patch };
        void storage
          .set(CHAT_PREFERENCES_KEY, serializeChatPreferences(next))
          .catch(() => undefined);
        return next;
      });
    },
    [storage],
  );

  const value = useMemo<ChatPreferencesValue>(
    () => ({ ...preferences, update }),
    [preferences, update],
  );

  return (
    <ChatPreferencesContext.Provider value={value}>{children}</ChatPreferencesContext.Provider>
  );
}

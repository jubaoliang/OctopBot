import { useEffect, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { calendarReader } from '@/platform/calendar';
import type { SecureStorage } from '@/platform/secure-storage';
import {
  configureCalendarSyncStore,
  useCalendarSync,
  useCalendarSyncStore,
} from '@/store/calendar-sync-store';

export { useCalendarSync };
export type { DeviceConsent } from '@/store/calendar-sync-store';

function CalendarListSync() {
  const permission = useCalendarSyncStore(s => s.permission);

  useEffect(() => {
    if (permission !== 'granted') {
      useCalendarSyncStore.getState().setCalendars([]);
      return;
    }
    let cancelled = false;
    void calendarReader
      .getReadableCalendars()
      .then(list => {
        if (!cancelled) {
          useCalendarSyncStore.getState().setCalendars(list);
        }
      })
      .catch(() => {
        if (!cancelled) {
          useCalendarSyncStore.getState().setCalendars([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [permission]);

  return null;
}

/**
 * Configures secure storage, hydrates consent, and keeps OS permissions fresh.
 */
export function CalendarSyncBootstrap({
  storage,
  children,
}: {
  storage: SecureStorage;
  children: ReactNode;
}) {
  useEffect(() => {
    configureCalendarSyncStore(storage);
    void useCalendarSyncStore.getState().hydrateConsent();
  }, [storage]);

  useEffect(() => {
    const refresh = () => {
      void useCalendarSyncStore.getState().refreshPermission();
    };
    refresh();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') {
        refresh();
      }
    });
    return () => subscription.remove();
  }, []);

  return (
    <>
      <CalendarListSync />
      {children}
    </>
  );
}

/** @deprecated Use CalendarSyncBootstrap — kept for import path stability during migration. */
export const CalendarSyncProvider = CalendarSyncBootstrap;

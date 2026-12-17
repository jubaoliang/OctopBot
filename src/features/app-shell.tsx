import { useEffect, type ReactNode } from 'react';
import { useNavigationContainerRef, useRouter } from 'expo-router';

import {
  bindAppShellRouter,
  bindAppShellStrings,
  LIVE_REFRESH_MS,
  liveAgentsKeyFromGroups,
  useAppShell,
  useAppShellStore,
} from '@/store/app-shell-store';
import { useAuthStore } from '@/store/auth-store';
import { useI18n } from '@/i18n/I18nProvider';

export type { DrawerRoute } from '@/components/AppDrawer';
export type { ActiveChat } from '@/store/app-shell-store';
export { useAppShell };

/**
 * Binds router / i18n into the app-shell store and keeps the drawer tree
 * in sync with the signed-in session.
 */
export function AppShellBootstrap({ children }: { children: ReactNode }) {
  const router = useRouter();
  const navigationRef = useNavigationContainerRef();
  const { t: strings } = useI18n();
  const userId = useAuthStore(s => s.user?.id ?? null);
  const ready = useAuthStore(s => s.ready);
  const user = useAuthStore(s => s.user);
  const drawerPresented = useAppShellStore(s => s.drawerPresented);
  const groups = useAppShellStore(s => s.drawerGroups);
  const liveAgentsKey = liveAgentsKeyFromGroups(groups);

  useEffect(() => {
    bindAppShellRouter(router, navigationRef);
  }, [router, navigationRef]);

  useEffect(() => {
    bindAppShellStrings({
      pin: strings.drawer.pin,
      pinFailed: strings.drawer.pinFailed,
      renameTitle: strings.drawer.renameTitle,
      renameFailed: strings.drawer.renameFailed,
      deleteThreadTitle: strings.drawer.deleteThreadTitle,
      deleteThreadActive: strings.drawer.deleteThreadActive,
      deleteThreadFailed: strings.drawer.deleteThreadFailed,
    });
  }, [strings.drawer]);

  useEffect(() => {
    useAppShellStore.getState().syncActiveUserId(userId);
  }, [userId]);

  useEffect(() => {
    if (user && ready) {
      useAppShellStore.getState().reload();
      return;
    }
    let cancelled = false;
    void (async () => {
      await Promise.resolve();
      if (!cancelled) {
        useAppShellStore.getState().resetForSignedOut();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, ready]);

  useEffect(() => {
    if (!drawerPresented || liveAgentsKey === '') {
      return;
    }
    const agentIds = liveAgentsKey.split('\n');
    const timer = setInterval(() => {
      const refresh = useAppShellStore.getState().refreshAgentThreads;
      for (const agentId of agentIds) {
        refresh(agentId);
      }
    }, LIVE_REFRESH_MS);
    return () => clearInterval(timer);
  }, [drawerPresented, liveAgentsKey]);

  return children;
}

/** @deprecated Use AppShellBootstrap — kept for import path stability during migration. */
export const AppShellProvider = AppShellBootstrap;

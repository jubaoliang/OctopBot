import { useCallback, useEffect, useRef, type ReactNode } from 'react';
import { Alert, AppState } from 'react-native';

import { stripCitationMarkers } from '@/core/chat/knowledge-citations';
import { mayAskForNotifications } from '@/core/notifications/ask-cooldown';
import { parseDashboardPush } from '@/core/notifications/push-frame';
import type { SecureStorage } from '@/platform/secure-storage';
import { localNotifications } from '@/platform/notifications';
import { useAuthStore } from '@/store/auth-store';
import { useAppShellStore } from '@/store/app-shell-store';
import { useSessionSocketStore } from '@/store/session-socket-store';
import {
  configureNotificationsStore,
  notificationsActions,
  notificationsStorage,
  useNotifications,
  useNotificationsStore,
} from '@/store/notifications-store';
import { countUnreadThreads } from '@/utils/count-unread';
import { replyPreview } from '@/utils/reply-preview';
import { useI18n } from '@/i18n/I18nProvider';

export { useNotifications };

const ASK_DECLINED_KEY = 'notifications.askDeclinedAt';
const RELOAD_THROTTLE_MS = 8_000;

export function NotificationsBootstrap({
  storage,
  children,
}: {
  storage: SecureStorage;
  children: ReactNode;
}) {
  const { t: strings } = useI18n();
  const user = useAuthStore(s => s.user);
  const ready = useAuthStore(s => s.ready);
  const dropSession = useAuthStore(s => s.dropSession);
  const reload = useAppShellStore(s => s.reload);
  const getActiveChat = useAppShellStore(s => s.getActiveChat);
  const openConversation = useAppShellStore(s => s.openConversation);
  const drawerGroups = useAppShellStore(s => s.drawerGroups);
  const enabled = useNotificationsStore(s => s.enabled);
  const liveUnread = useNotificationsStore(s => s.liveUnread);
  const sessionStatus = useSessionSocketStore(s => s.status);
  const subscribe = useSessionSocketStore(s => s.subscribe);
  const resume = useSessionSocketStore(s => s.resume);

  const lastReloadAtRef = useRef(0);
  const reloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const askedOnceRef = useRef(false);
  const initialTapHandledRef = useRef(false);
  const handlePushRef = useRef<
    (agentId: string, threadId: string | null, text: string, agentName: string | null) => void
  >(() => undefined);

  useEffect(() => {
    configureNotificationsStore(storage);
    void useNotificationsStore.getState().hydrateEnabled();
  }, [storage]);

  const refreshPermission = useCallback(
    () =>
      localNotifications.getPermissionStatus().then(state => {
        useNotificationsStore.getState().setPermission(state);
      }),
    [],
  );

  const requestPermission = useCallback(() => {
    return localNotifications.requestPermission().then(state => {
      useNotificationsStore.getState().setPermission(state);
      return state;
    });
  }, []);

  const askPermissionInContext = useCallback(() => {
    void (async () => {
      const status = await localNotifications.getPermissionStatus();
      useNotificationsStore.getState().setPermission(status);
      if (status !== 'undetermined') {
        return;
      }
      if (askedOnceRef.current || AppState.currentState !== 'active') {
        return;
      }
      askedOnceRef.current = true;
      const store = notificationsStorage();
      const declinedAt = store ? await store.get(ASK_DECLINED_KEY).catch(() => null) : null;
      if (!mayAskForNotifications(declinedAt, Date.now())) {
        return;
      }
      Alert.alert(strings.notifications.askTitle, strings.notifications.askBody, [
        {
          text: strings.notifications.notNow,
          style: 'cancel',
          onPress: () => {
            void store?.set(ASK_DECLINED_KEY, String(Date.now())).catch(() => undefined);
          },
        },
        {
          text: strings.notifications.enable,
          onPress: () => {
            void requestPermission();
          },
        },
      ]);
    })();
  }, [requestPermission, strings.notifications]);

  useEffect(() => {
    if (!user) {
      askedOnceRef.current = false;
      let cancelled = false;
      void Promise.resolve().then(() => {
        if (!cancelled) {
          useNotificationsStore.getState().setLiveUnread(false);
        }
      });
      return () => {
        cancelled = true;
      };
    }
  }, [user]);

  const openFromTap = useCallback(
    (data: Record<string, unknown>) => {
      if (!ready || !user) {
        return;
      }
      const agentId = typeof data.agentId === 'string' ? data.agentId : null;
      const threadId = typeof data.threadId === 'string' ? data.threadId : null;
      if (!agentId || !threadId) {
        return;
      }
      const title = typeof data.title === 'string' ? data.title : '';
      openConversation(agentId, threadId, title);
    },
    [ready, user, openConversation],
  );

  useEffect(() => {
    localNotifications.configure();
    const unsubscribe = localNotifications.onTap(tap => openFromTap(tap.data));
    return unsubscribe;
  }, [openFromTap]);

  useEffect(() => {
    if (!ready || !user) {
      return;
    }
    if (initialTapHandledRef.current) {
      return;
    }
    initialTapHandledRef.current = true;
    void localNotifications.getInitialTap().then(tap => {
      void localNotifications.clearInitialTap();
      if (tap) {
        openFromTap(tap.data);
      }
    });
  }, [ready, user, openFromTap]);

  const handlePush = useCallback(
    (agentId: string, threadId: string | null, text: string, agentName: string | null) => {
      const active = getActiveChat();
      if (threadId && active?.agentId === agentId && active?.threadId === threadId) {
        return;
      }
      useNotificationsStore.getState().setLiveUnread(true);
      const now = Date.now();
      const since = now - lastReloadAtRef.current;
      if (since > RELOAD_THROTTLE_MS) {
        lastReloadAtRef.current = now;
        reload();
      } else if (reloadTimerRef.current === null) {
        reloadTimerRef.current = setTimeout(() => {
          reloadTimerRef.current = null;
          lastReloadAtRef.current = Date.now();
          reload();
        }, RELOAD_THROTTLE_MS - since);
      }
      void (async () => {
        const status = await localNotifications.getPermissionStatus();
        useNotificationsStore.getState().setPermission(status);
        if (status === 'denied') {
          return;
        }
        if (status === 'undetermined') {
          askPermissionInContext();
          return;
        }
        if (threadId === null) {
          return;
        }
        await localNotifications.presentLocal({
          title: agentName ?? strings.notifications.defaultTitle,
          body: stripCitationMarkers(text),
          data: { agentId, threadId, title: agentName ?? '' },
        });
      })();
    },
    [getActiveChat, reload, askPermissionInContext, strings.notifications],
  );

  const notifyReply = useCallback(
    (agentId: string, threadId: string, markdown: string, title?: string | null) => {
      if (!useNotificationsStore.getState().enabled) {
        return;
      }
      void (async () => {
        const status = await localNotifications.getPermissionStatus();
        useNotificationsStore.getState().setPermission(status);
        if (status !== 'granted') {
          return;
        }
        await localNotifications.presentLocal({
          title: title?.trim() || strings.notifications.defaultTitle,
          body: replyPreview(markdown),
          data: { agentId, threadId, title: title ?? '' },
        });
      })();
    },
    [strings.notifications],
  );

  useEffect(() => {
    handlePushRef.current = handlePush;
  }, [handlePush]);

  useEffect(() => {
    notificationsActions.refreshPermission = refreshPermission;
    notificationsActions.requestPermission = requestPermission;
    notificationsActions.notifyReply = notifyReply;
    notificationsActions.askPermissionInContext = askPermissionInContext;
  }, [refreshPermission, requestPermission, notifyReply, askPermissionInContext]);

  useEffect(
    () =>
      subscribe(frame => {
        const push = parseDashboardPush(frame);
        if (push && enabled) {
          handlePushRef.current(push.agent_id, push.thread_id, push.text, push.agent_name);
        }
      }),
    [subscribe, enabled],
  );

  useEffect(() => {
    if (sessionStatus === 'unauthorized') {
      dropSession();
    }
  }, [sessionStatus, dropSession]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') {
        void refreshPermission();
        resume();
      }
    });
    return () => subscription.remove();
  }, [refreshPermission, resume]);

  const unreadTotal = countUnreadThreads(drawerGroups);
  useEffect(() => {
    const total = unreadTotal + (liveUnread && unreadTotal === 0 ? 1 : 0);
    void localNotifications.setBadgeCount(total);
  }, [unreadTotal, liveUnread]);

  return children;
}

/** @deprecated Use NotificationsBootstrap — kept for import path stability during migration. */
export const NotificationsProvider = NotificationsBootstrap;

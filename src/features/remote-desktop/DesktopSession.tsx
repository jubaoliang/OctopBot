/* eslint-disable react-hooks/refs -- socketRef / tokenRef are only read from
 * press handlers and focus effects, never during render. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import {
  ChevronLeft,
  Keyboard,
  LayoutGrid,
  Monitor,
  Mouse,
  MousePointer2,
  SlidersHorizontal,
} from 'lucide-react-native';

import { PressableScale } from '@/components/PressableScale';
import { DesktopSocket, type DesktopConnectionStatus } from '@/core/desktop/desktop-socket';
import {
  desktopFrameDataUri,
  type DesktopNamedAction,
  type DesktopOutbound,
} from '@/core/desktop/messages';
import { useAuth } from '@/features/auth';
import { useI18n } from '@/i18n/I18nProvider';
import { ActionSheet, type ActionSheetItem } from '@/platform/action-sheet';
import { haptics } from '@/platform/haptics';
import { dismissKeyboard, KeyboardInsetView } from '@/platform/keyboard';
import { MediaChrome } from '@/platform/media-chrome';
import { RemoteImage } from '@/platform/remote-image';
import {
  continuousCorners,
  layout,
  radius,
  spacing,
  typeScale,
  useReadableGutters,
  useTokens,
} from '@/theme';

import { DesktopKeyboard } from './DesktopKeyboard';
import { DesktopViewport, type DesktopPicture } from './DesktopViewport';

type Action = DesktopNamedAction['action'];
export interface DesktopExit {
  preview: string | null;
  reason: 'stopped' | 'failed' | 'replaced' | 'unauthorized' | 'forbidden' | 'sessionLimit';
}

interface SessionProps {
  baseUrl: string;
  preview: string | null;
  initialAction?: Action;
  onLeave: (result: DesktopExit) => void;
}

/** One mount per visit. The lobby receives a single still, never the live frame stream. */
export function DesktopSession({ baseUrl, preview, initialAction, onLeave }: SessionProps) {
  const tokens = useTokens();
  const { t: strings } = useI18n();
  const t = strings.remoteDesktop;
  const { token } = useAuth();
  const insets = useSafeAreaInsets();
  const gutters = useReadableGutters();
  const [status, setStatus] = useState<DesktopConnectionStatus>('connecting');
  const [picture, setPicture] = useState<DesktopPicture | null>(null);
  const [mouseMode, setMouseMode] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [actionFailed, setActionFailed] = useState(false);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const socketRef = useRef<DesktopSocket | null>(null);
  const lastUri = useRef(preview);
  const tokenRef = useRef(token);
  useEffect(() => {
    tokenRef.current = token;
  }, [token]);

  const showFailure = useCallback(() => {
    if (noticeTimer.current !== null) {
      clearTimeout(noticeTimer.current);
    }
    setActionFailed(true);
    noticeTimer.current = setTimeout(() => setActionFailed(false), 3500);
  }, []);

  const send = useCallback(
    (event: DesktopOutbound) => {
      const socket = socketRef.current;
      if (!socket || socket.status !== 'streaming') {
        return false;
      }
      if (socket.send(event)) {
        return true;
      }
      showFailure();
      return false;
    },
    [showFailure],
  );

  const leave = useCallback(() => {
    onLeave({ reason: 'stopped', preview: lastUri.current });
  }, [onLeave]);

  useFocusEffect(
    useCallback(() => {
      let pending = initialAction;
      let failure: DesktopExit['reason'] = 'failed';
      let announced = false;
      const socket = new DesktopSocket({
        baseUrl,
        tokenFactory: () => Promise.resolve(tokenRef.current),
        onStatus: next => {
          if (socketRef.current !== socket) {
            return;
          }
          if (next === 'error' || next === 'unauthorized') {
            const reason = next === 'unauthorized' ? next : failure;
            onLeave({ reason, preview: reason === 'failed' ? lastUri.current : null });
            return;
          }
          if (next === 'reconnecting') {
            setKeyboardOpen(false);
            setMoreOpen(false);
            setActionFailed(false);
          }
          if (next === 'streaming' && !announced) {
            announced = true;
            haptics.notify('success');
          }
          setStatus(next);
        },
        onFrame: (data, width, height) => {
          const uri = desktopFrameDataUri(data);
          lastUri.current = uri;
          setPicture({ uri, width, height });
          failure = 'failed';
          // Only the first real frame can trigger a lobby shortcut. Never
          // replay it after a transport retry or vibrate twice for one tap.
          if (pending && send({ type: 'desktop_action', action: pending })) {
            pending = undefined;
          }
        },
        onError: ({ code }) => {
          if (code === 'DESKTOP_SESSION_LIMIT') {
            failure = 'sessionLimit';
          } else if (code === 'DESKTOP_REPLACED') {
            failure = 'replaced';
          } else if (code === 'FORBIDDEN') {
            failure = 'forbidden';
          }
        },
        onActionResult: ({ ok }) => {
          if (!ok) {
            showFailure();
          }
        },
      });
      socketRef.current = socket;
      // The status callback owns retries and terminal errors.
      void socket.connect().catch(() => undefined);
      return () => {
        socketRef.current = null;
        socket.stop();
        if (noticeTimer.current !== null) {
          clearTimeout(noticeTimer.current);
        }
      };
    }, [baseUrl, initialAction, onLeave, send, showFailure]),
  );

  const hideKeyboard = useCallback(() => {
    dismissKeyboard();
    setKeyboardOpen(false);
  }, []);
  useFocusEffect(
    useCallback(() => {
      const back = BackHandler.addEventListener('hardwareBackPress', () => {
        if (keyboardOpen) {
          hideKeyboard();
        } else {
          leave();
        }
        return true;
      });
      return () => back.remove();
    }, [hideKeyboard, keyboardOpen, leave]),
  );

  const streaming = status === 'streaming' && picture !== null;
  const waitingLabel = status === 'reconnecting' ? t.reconnecting : t.connecting;
  const still = picture?.uri ?? preview;
  const run = useCallback(
    (action: Action) => {
      send({ type: 'desktop_action', action });
    },
    [send],
  );
  const dock = useMemo(
    () => [
      { id: 'apps', icon: LayoutGrid, label: t.dockApps, press: () => run('open_menu') },
      { id: 'desktop', icon: Monitor, label: t.dockDesktop, press: () => run('show_desktop') },
      { id: 'keyboard', icon: Keyboard, label: t.dockKeyboard, press: () => setKeyboardOpen(true) },
      { id: 'more', icon: SlidersHorizontal, label: t.dockMore, press: () => setMoreOpen(true) },
    ],
    [run, t.dockApps, t.dockDesktop, t.dockKeyboard, t.dockMore],
  );
  const moreItems: ActionSheetItem[] = useMemo(
    () => [
      {
        label: t.openTerminal,
        onPress: () => run('open_terminal'),
        testID: 'remote-desktop-open-terminal',
      },
      { label: t.openFiles, onPress: () => run('open_files'), testID: 'remote-desktop-open-files' },
      {
        label: t.closeWindow,
        onPress: () => run('close_window'),
        testID: 'remote-desktop-close-window',
      },
      {
        label: t.disconnect,
        destructive: true,
        onPress: leave,
        testID: 'remote-desktop-disconnect',
      },
    ],
    [leave, run, t.closeWindow, t.disconnect, t.openFiles, t.openTerminal],
  );

  return (
    <KeyboardInsetView
      restingInset={Math.max(insets.bottom, spacing.sm)}
      gap={layout.keyboardGap}
      style={[styles.screen, { backgroundColor: tokens.mediaBackdrop }]}
    >
      <MediaChrome />
      <View
        style={[
          styles.stage,
          { marginTop: insets.top, marginLeft: insets.left, marginRight: insets.right },
        ]}
      >
        {streaming ? (
          <DesktopViewport
            key={`${picture.width}x${picture.height}`}
            picture={picture}
            mouseMode={mouseMode}
            send={send}
          />
        ) : (
          <View
            style={styles.connecting}
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel={waitingLabel}
          >
            {still ? (
              <RemoteImage
                uri={still}
                contentFit="contain"
                cachePolicy="none"
                style={styles.still}
              />
            ) : null}
            <ActivityIndicator color={tokens.mediaControl} />
            <Text style={[styles.status, { color: tokens.mediaControl }]}>{waitingLabel}</Text>
          </View>
        )}
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={strings.a11y.back}
          testID="remote-desktop-back"
          onPress={leave}
          style={[styles.back, { backgroundColor: tokens.mediaControlFill }]}
          dimTo={0.7}
        >
          <ChevronLeft size={24} color={tokens.mediaControl} strokeWidth={2.2} />
        </PressableScale>
        {streaming ? (
          <View pointerEvents="box-none" style={styles.tools}>
            {actionFailed || (mouseMode && !keyboardOpen) ? (
              <Text
                accessibilityLiveRegion="polite"
                pointerEvents="none"
                style={[
                  styles.notice,
                  continuousCorners,
                  { color: tokens.mediaControl, backgroundColor: tokens.mediaControlInk },
                ]}
              >
                {actionFailed ? t.actionFailed : t.mouseHint}
              </Text>
            ) : null}
            {!keyboardOpen ? (
              <PressableScale
                accessibilityRole="switch"
                accessibilityLabel={t.mouseMode}
                accessibilityState={{ checked: mouseMode }}
                testID="remote-desktop-mouse"
                onPress={() => {
                  haptics.selection();
                  setMouseMode(active => !active);
                }}
                style={[
                  styles.mouse,
                  {
                    backgroundColor: mouseMode ? tokens.mediaControlInk : tokens.mediaControl,
                    borderColor: tokens.mediaControl,
                    shadowColor: tokens.mediaBackdrop,
                  },
                ]}
              >
                {mouseMode ? (
                  <MousePointer2 size={22} color={tokens.mediaControl} fill={tokens.mediaControl} />
                ) : (
                  <Mouse size={23} color={tokens.mediaControlInk} />
                )}
              </PressableScale>
            ) : null}
          </View>
        ) : null}
      </View>

      {streaming && keyboardOpen ? <DesktopKeyboard onClose={hideKeyboard} send={send} /> : null}
      {!keyboardOpen ? (
        <View style={gutters}>
          <View
            style={[styles.dock, continuousCorners, { backgroundColor: tokens.mediaControlSoft }]}
          >
            {dock.map(({ id, icon: Icon, label, press }) => (
              <PressableScale
                key={id}
                accessibilityRole="button"
                accessibilityLabel={label}
                accessibilityState={{ disabled: !streaming }}
                testID={`remote-desktop-dock-${id}`}
                disabled={!streaming}
                style={styles.dockItem}
                highlightColor={tokens.mediaControlSoft}
                highlightRadius={radius.actionCard}
                onPress={() => {
                  haptics.selection();
                  press();
                }}
              >
                <Icon size={22} color={tokens.mediaControl} strokeWidth={1.8} />
                <Text style={[styles.dockLabel, { color: tokens.mediaControl }]}>{label}</Text>
              </PressableScale>
            ))}
          </View>
        </View>
      ) : null}
      <ActionSheet
        visible={moreOpen}
        title={t.moreTitle}
        items={moreItems}
        cancelLabel={strings.common.cancel}
        dismissLabel={strings.common.cancel}
        onClose={() => setMoreOpen(false)}
        testID="remote-desktop-more-sheet"
      />
    </KeyboardInsetView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  stage: { flex: 1, overflow: 'hidden' },
  connecting: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  still: { ...StyleSheet.absoluteFill, opacity: 0.32 },
  status: { ...typeScale.subheadline, textAlign: 'center' },
  back: {
    position: 'absolute',
    top: spacing.xs,
    left: spacing.md,
    width: layout.hitTarget,
    height: layout.hitTarget,
    borderRadius: layout.hitTarget / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tools: {
    position: 'absolute',
    bottom: spacing.lg,
    left: spacing.lg,
    right: spacing.lg,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: spacing.md,
  },
  notice: {
    ...typeScale.footnote,
    flexShrink: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.input,
  },
  mouse: {
    width: 52,
    height: 52,
    borderWidth: 2,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOpacity: 0.4,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 5,
  },
  dock: {
    flexDirection: 'row',
    alignItems: 'stretch',
    borderRadius: radius.sheet,
    padding: spacing.xs,
  },
  dockItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.sm,
    minHeight: layout.hitTarget,
  },
  dockLabel: { ...typeScale.caption1, fontWeight: '500', textAlign: 'center' },
});

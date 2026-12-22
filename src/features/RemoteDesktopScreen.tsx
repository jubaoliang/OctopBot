import { useCallback, useState } from 'react';
import { ActivityIndicator, AppState, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { useFocusEffect, useNavigation, useRouter } from 'expo-router';
import { ChevronRight, FolderOpen, LayoutGrid, Monitor, Terminal } from 'lucide-react-native';

import { EmptyState, LoadErrorState } from '@/components/ListStates';
import { PressableScale } from '@/components/PressableScale';
import { DesktopApi, isDesktopStreamReady, type DesktopStatus } from '@/core/api/desktop';
import { classifyLoadError, type LoadErrorKind } from '@/core/api/load-error';
import { canUseRemoteDesktop } from '@/core/desktop/access';
import type { DesktopNamedAction } from '@/core/desktop/messages';
import { useAuth } from '@/features/auth';
import { DesktopSession, type DesktopExit } from '@/features/remote-desktop/DesktopSession';
import {
  useGatedLoad,
  useTransitionGate,
  type TransitionAwareNavigation,
} from '@/features/use-transition-gate';
import { useI18n } from '@/i18n/I18nProvider';
import { ActionSheet } from '@/platform/action-sheet';
import { haptics } from '@/platform/haptics';
import { RemoteImage } from '@/platform/remote-image';
import { ScreenHeader, TOP_EDGES } from '@/platform/screen-header';
import {
  continuousCorners,
  layout,
  radius,
  spacing,
  typeScale,
  useAccessibilityTextSize,
  useReadableGutters,
  useTokens,
} from '@/theme';

type Action = DesktopNamedAction['action'];
type Visit =
  | { stage: 'lobby'; preview: string | null; reason?: DesktopExit['reason'] }
  | { stage: 'session'; preview: string | null; action?: Action };

/** Keep both the viewer and its in-memory preview scoped to the signed-in account. */
export function RemoteDesktopScreen() {
  const { user, sessionGeneration } = useAuth();
  return <DesktopHost key={sessionGeneration} allowed={canUseRemoteDesktop(user)} />;
}

function DesktopHost({ allowed }: { allowed: boolean }) {
  const tokens = useTokens();
  const { t: strings } = useI18n();
  const t = strings.remoteDesktop;
  const router = useRouter();
  const navigation = useNavigation<TransitionAwareNavigation>();
  const { waitSettled } = useTransitionGate(navigation);
  const { httpClient, baseUrl, ready } = useAuth();
  const insets = useSafeAreaInsets();
  const gutters = useReadableGutters();
  const [status, setStatus] = useState<DesktopStatus | null>(null);
  const [loadError, setLoadError] = useState<LoadErrorKind | null>(null);
  const [checking, setChecking] = useState(true);
  const [visit, setVisit] = useState<Visit>({ stage: 'lobby', preview: null });
  const [moreOpen, setMoreOpen] = useState(false);

  const loadStatus = useCallback(
    async (isCancelled: () => boolean) => {
      setChecking(true);
      setLoadError(null);
      try {
        const next = await new DesktopApi(httpClient).status();
        if (!isCancelled()) {
          setStatus(next);
        }
      } catch (error) {
        if (!isCancelled()) {
          setLoadError(classifyLoadError(error));
          setStatus(null);
        }
      } finally {
        if (!isCancelled()) {
          setChecking(false);
        }
      }
    },
    [httpClient],
  );
  useGatedLoad(waitSettled, ready && allowed, loadStatus);

  // Explicitly leaving keeps a preview. Switching apps or navigating away
  // tears down the session and discards that private still as well.
  useFocusEffect(
    useCallback(() => {
      const pause = () => {
        setMoreOpen(false);
        setVisit(current =>
          current.stage === 'session' || current.preview
            ? { stage: 'lobby', preview: null, reason: 'stopped' }
            : current,
        );
      };
      const sub = AppState.addEventListener('change', next => {
        if (next !== 'active') {
          pause();
        }
      });
      return () => {
        sub.remove();
        pause();
      };
    }, []),
  );

  const leave = useCallback((result: DesktopExit) => {
    setVisit({ stage: 'lobby', ...result });
  }, []);
  const canEnter = allowed && !!baseUrl && isDesktopStreamReady(status);
  const enter = (action?: Action) => {
    if (canEnter && navigation.isFocused() && AppState.currentState === 'active') {
      setVisit({ stage: 'session', preview: visit.preview, action });
    }
  };
  const refresh = () => {
    setVisit({ stage: 'lobby', preview: null });
    void loadStatus(() => false);
  };

  if (visit.stage === 'session' && canEnter) {
    return (
      <DesktopSession
        baseUrl={baseUrl}
        preview={visit.preview}
        initialAction={visit.action}
        onLeave={leave}
      />
    );
  }
  const reason = visit.stage === 'lobby' ? visit.reason : undefined;
  const problem =
    reason === 'unauthorized'
      ? strings.loadError.reasons.unauthorized
      : reason && reason !== 'stopped'
        ? t[reason]
        : null;
  const monitor = <Monitor size={28} color={tokens.textTertiary} />;
  return (
    <SafeAreaView edges={TOP_EDGES} style={[styles.screen, { backgroundColor: tokens.bg }]}>
      <ScreenHeader title={t.title} onBack={() => router.back()} />
      <ScrollView
        contentContainerStyle={[
          styles.lobby,
          gutters,
          { paddingBottom: insets.bottom + spacing.xl },
        ]}
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        testID="remote-desktop-lobby"
      >
        {!allowed ? (
          <EmptyState icon={monitor} title={t.forbidden} />
        ) : checking ? (
          <View
            style={styles.centered}
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel={t.checking}
          >
            <ActivityIndicator color={tokens.accent} />
            <Text style={[styles.hint, { color: tokens.textSecondary }]}>{t.checking}</Text>
          </View>
        ) : loadError ? (
          <LoadErrorState
            title={t.failed}
            error={loadError}
            onRetry={refresh}
            retryTestID="remote-desktop-refresh"
          />
        ) : !canEnter ? (
          <EmptyState
            icon={monitor}
            title={t.notReadyTitle}
            hint={status?.reason?.trim() || t.notReadyHint}
            action={{ label: t.refreshStatus, onPress: refresh, testID: 'remote-desktop-refresh' }}
          />
        ) : (
          <>
            <DesktopCard
              preview={visit.preview}
              label={reason ? t.reconnect : t.enterDesktop}
              onEnter={action => {
                haptics.impact('light');
                enter(action);
              }}
              onMore={() => setMoreOpen(true)}
            />
            {problem ? (
              <Text accessibilityRole="alert" style={[styles.hint, { color: tokens.danger }]}>
                {problem}
              </Text>
            ) : null}
            <Text style={[styles.hint, { color: tokens.textTertiary }]}>{t.lobbyHint}</Text>
          </>
        )}
      </ScrollView>
      <ActionSheet
        visible={moreOpen && canEnter}
        title={t.title}
        items={[
          {
            label: t.openMenu,
            onPress: () => enter('open_menu'),
            testID: 'remote-desktop-open-menu',
          },
          { label: t.refreshStatus, onPress: refresh, testID: 'remote-desktop-refresh' },
        ]}
        cancelLabel={strings.common.cancel}
        dismissLabel={strings.common.cancel}
        onClose={() => setMoreOpen(false)}
        testID="remote-desktop-lobby-sheet"
      />
    </SafeAreaView>
  );
}

function DesktopCard({
  preview,
  label,
  onEnter,
  onMore,
}: {
  preview: string | null;
  label: string;
  onEnter: (action?: Action) => void;
  onMore: () => void;
}) {
  const tokens = useTokens();
  const { t: strings } = useI18n();
  const t = strings.remoteDesktop;
  const largeText = useAccessibilityTextSize();
  const actions = [
    {
      id: 'terminal',
      label: t.quickTerminal,
      icon: Terminal,
      press: () => onEnter('open_terminal'),
    },
    { id: 'files', label: t.quickFiles, icon: FolderOpen, press: () => onEnter('open_files') },
    { id: 'desktop', label: t.dockDesktop, icon: Monitor, press: () => onEnter('show_desktop') },
    { id: 'more', label: t.quickMore, icon: LayoutGrid, press: onMore },
  ];
  return (
    <View
      style={[
        styles.shadow,
        continuousCorners,
        { backgroundColor: tokens.surface, shadowColor: tokens.shadow },
      ]}
    >
      <View style={[styles.card, continuousCorners, { borderColor: tokens.borderSubtle }]}>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityValue={{ text: t.online }}
          testID="remote-desktop-connect"
          scaleTo={1}
          dimTo={0.88}
          onPress={() => onEnter()}
          style={[
            styles.preview,
            !largeText && styles.widescreen,
            { backgroundColor: tokens.mediaBackdrop },
          ]}
        >
          {preview ? (
            <RemoteImage
              uri={preview}
              cachePolicy="none"
              contentFit="cover"
              style={styles.previewImage}
            />
          ) : (
            <DesktopWallpaper />
          )}
          <View
            style={[
              styles.online,
              !largeText && styles.onlineCorner,
              { backgroundColor: tokens.mediaControlInk },
            ]}
          >
            <View style={[styles.dot, { backgroundColor: tokens.success }]} />
            <Text style={[styles.onlineLabel, { color: tokens.mediaControl }]}>{t.online}</Text>
          </View>
          <View style={styles.enter}>
            <Text
              style={[
                styles.enterLabel,
                { color: tokens.mediaControl, textShadowColor: tokens.mediaBackdrop },
              ]}
            >
              {label}
            </Text>
            <ChevronRight size={18} strokeWidth={2.4} color={tokens.mediaControl} />
          </View>
        </PressableScale>
        <View style={styles.quickRow}>
          {actions.map(({ id, label: name, icon: Icon, press }, index) => (
            <PressableScale
              key={id}
              accessibilityRole="button"
              testID={`remote-desktop-quick-${id}`}
              accessibilityLabel={name}
              onPress={press}
              style={[styles.quickItem, { width: largeText ? '50%' : '25%' }]}
              highlightColor={tokens.overlaySubtle}
            >
              {index % (largeText ? 2 : 4) !== 0 ? (
                <View style={[styles.divider, { backgroundColor: tokens.borderStrong }]} />
              ) : null}
              <Icon size={22} color={tokens.textBody} strokeWidth={1.8} />
              <Text style={[styles.quickLabel, { color: tokens.textSecondary }]}>{name}</Text>
            </PressableScale>
          ))}
        </View>
      </View>
    </View>
  );
}

/** A folded, palette-tinted wallpaper until the host has sent its first picture. */
function DesktopWallpaper() {
  const t = useTokens();
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%" viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice">
        <Defs>
          <LinearGradient id="desktopSky" x1="0%" y1="100%" x2="90%" y2="0%">
            <Stop offset="0" stopColor={t.mediaControl} stopOpacity={0.35} />
            <Stop offset="0.55" stopColor={t.accent} stopOpacity={0.32} />
            <Stop offset="1" stopColor={t.accent} />
          </LinearGradient>
          <LinearGradient id="desktopFold" x1="0%" y1="0%" x2="35%" y2="100%">
            <Stop offset="0" stopColor={t.mediaControl} stopOpacity={0.48} />
            <Stop offset="0.44" stopColor={t.accent} stopOpacity={0.5} />
            <Stop offset="1" stopColor={t.mediaBackdrop} />
          </LinearGradient>
          <LinearGradient id="desktopShade" x1="0%" y1="0%" x2="0%" y2="100%">
            <Stop offset="0" stopColor={t.mediaBackdrop} stopOpacity={0.06} />
            <Stop offset="0.5" stopColor={t.mediaBackdrop} stopOpacity={0.64} />
            <Stop offset="1" stopColor={t.mediaBackdrop} stopOpacity={0.12} />
          </LinearGradient>
        </Defs>
        <Rect width="320" height="200" fill="url(#desktopSky)" />
        <Path d="M0 128 C90 142 76 12 198 0 H320 V200 H0Z" fill="url(#desktopFold)" />
        <Path d="M0 171 C156 188 98 26 320 8 V200 H0Z" fill="url(#desktopFold)" />
        <Path d="M50 200 C192 192 170 93 320 68 V200Z" fill="url(#desktopFold)" />
        <Rect width="320" height="200" fill="url(#desktopShade)" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  lobby: { flexGrow: 1, paddingTop: spacing.sm, gap: spacing.lg },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  hint: { ...typeScale.footnote, textAlign: 'center', paddingHorizontal: spacing.md },
  shadow: {
    borderRadius: radius.sheet,
    shadowOpacity: 1,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  card: { borderRadius: radius.sheet, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  preview: {
    width: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.md,
    overflow: 'hidden',
  },
  widescreen: { aspectRatio: 16 / 10 },
  previewImage: { ...StyleSheet.absoluteFill, opacity: 0.45 },
  online: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.actionCard,
  },
  onlineCorner: { position: 'absolute', top: spacing.md, left: spacing.md },
  dot: { width: 7, height: 7, borderRadius: 4 },
  onlineLabel: { ...typeScale.caption1, fontWeight: '600' },
  enter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    minHeight: layout.hitTarget,
    paddingVertical: spacing.xl,
  },
  enterLabel: {
    ...typeScale.headline,
    flexShrink: 1,
    textAlign: 'center',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
  },
  quickRow: { flexDirection: 'row', flexWrap: 'wrap' },
  quickItem: {
    alignItems: 'center',
    gap: 6,
    minHeight: layout.hitTarget,
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.xs,
  },
  quickLabel: { ...typeScale.caption1, fontWeight: '500', textAlign: 'center' },
  divider: {
    position: 'absolute',
    left: 0,
    top: spacing.lg,
    bottom: spacing.lg,
    width: StyleSheet.hairlineWidth,
  },
});

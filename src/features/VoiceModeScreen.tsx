import { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  type ScrollView as ScrollViewType,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import { AudioLines, Ellipsis, Mic, Volume2, X } from 'lucide-react-native';

import { PressableScale } from '@/components/PressableScale';
import { voicePhase, voiceReply, voiceTranscript, type VoicePhase } from '@/core/chat/voice-turn';
import type { ChatTurn } from '@/core/chat/turn-reducer';
import { speakableText } from '@/core/speech/speakable-text';
import { stopReadAloud, useReadAloud } from '@/features/read-aloud';
import { useVoiceInput } from '@/features/useVoiceInput';
import { useI18n } from '@/i18n/I18nProvider';
import { GlassSurface } from '@/platform/glass';
import { haptics } from '@/platform/haptics';
import { continuousCorners, layout, typeScale, useTheme } from '@/theme';

export interface VoiceModeScreenProps {
  /** The thread's title, shown at the top. */
  title: string;
  /** The thread's turns; the transcript starts from where they stood on open. */
  turns: readonly ChatTurn[];
  /** The thread is mid-turn (streaming, stopping, or paused on a question). */
  busy: boolean;
  /** The turn is paused on an approval or question card in the thread. */
  waitingOnUser: boolean;
  /** False while the thread's connection cannot take a new turn. */
  canSend: boolean;
  /** Sends the transcript as an ordinary user turn of the thread. */
  onSend: (text: string) => void;
  /** Stops the turn that is generating. */
  onStopReply: () => void;
  onClose: () => void;
}

/**
 * Hands-free voice conversation over the open thread, full screen: tap to
 * talk, tap again to send; the reply is read aloud, then the next tap
 * listens again. Turns go through the thread itself, so the conversation
 * is the same transcript the chat shows after closing.
 */
export function VoiceModeScreen({
  title,
  turns,
  busy,
  waitingOnUser,
  canSend,
  onSend,
  onStopReply,
  onClose,
}: VoiceModeScreenProps) {
  const { tokens } = useTheme();
  const { t: strings } = useI18n();
  const reduceMotion = useReducedMotion();
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<ScrollViewType>(null);
  const [startIndex] = useState(() => turns.length);
  /** The last transcript sent; `seq` tells two identical sentences apart. */
  const [sent, setSent] = useState<{ text: string; seq: number } | null>(null);
  const seqRef = useRef(0);
  const spokenSeqRef = useRef(0);
  const [notice, setNotice] = useState<string | null>(null);

  // The answer to the last transcript, read from the thread's own turns.
  const reply = sent === null ? null : voiceReply(turns, sent.text, busy);
  const awaiting = reply?.status === 'waiting';

  const readAloud = useReadAloud({ onError: setNotice });
  const voice = useVoiceInput({
    onStart: () => {
      setNotice(null);
    },
    onText: spoken => {
      const text = spoken.trim();
      if (!text || awaiting) {
        return;
      }
      if (!canSend) {
        setNotice(strings.chat.disconnected);
        return;
      }
      seqRef.current += 1;
      setSent({ text, seq: seqRef.current });
      onSend(text);
    },
    onError: setNotice,
  });

  // Speak the answer once the turn that carried the transcript completes —
  // once per transcript, even if the thread re-renders the same reply.
  const replyId = reply?.status === 'reply' ? reply.id : null;
  useEffect(() => {
    if (reply?.status !== 'reply' || sent === null || spokenSeqRef.current === sent.seq) {
      return;
    }
    spokenSeqRef.current = sent.seq;
    readAloud.speak(reply.id, reply.text);
    // Keyed on the answer: `reply` is rebuilt on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replyId]);

  const outcome =
    reply?.status === 'failed'
      ? reply.text
      : reply?.status === 'empty'
        ? strings.voiceMode.noReply
        : null;

  // Closing the screen ends the reading; the voice hook drops its recorder.
  useEffect(() => () => stopReadAloud(), []);

  const phase = voicePhase({
    listening: voice.recording,
    transcribing: voice.transcribing,
    thinking: awaiting || busy || readAloud.phase === 'loading',
    speaking: readAloud.phase === 'playing',
  });

  const status = {
    idle: strings.voiceMode.tapToTalk,
    listening: strings.voiceMode.listening,
    transcribing: strings.voiceMode.transcribing,
    thinking: waitingOnUser ? strings.voiceMode.needsAnswer : strings.voiceMode.thinking,
    speaking: strings.voiceMode.speaking,
  }[phase];
  const orbLabel = {
    idle: strings.voiceMode.startTalking,
    listening: strings.voiceMode.sendSpeech,
    transcribing: strings.voiceMode.transcribing,
    thinking:
      readAloud.activeId !== null ? strings.voiceMode.stopSpeaking : strings.voiceMode.stopReply,
    speaking: strings.voiceMode.stopSpeaking,
  }[phase];

  // VoiceOver / TalkBack hear each state change; the screen has no other cue.
  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(status);
  }, [status]);

  const onOrb = () => {
    switch (phase) {
      case 'idle':
        haptics.impact('light');
        setNotice(null);
        setSent(null);
        if (!voice.supported) {
          setNotice(strings.voice.micNotAvailable);
          return;
        }
        void voice.start();
        return;
      case 'listening':
        haptics.impact('light');
        void voice.stop();
        return;
      case 'transcribing':
        return;
      case 'thinking':
        haptics.impact('medium');
        if (readAloud.activeId !== null) {
          stopReadAloud();
        } else {
          // A stopped turn is neither read out half-way nor reported.
          setSent(null);
          onStopReply();
        }
        return;
      case 'speaking':
        haptics.selection();
        stopReadAloud();
        return;
    }
  };

  const lines = voiceTranscript(turns, startIndex);

  return (
    <Modal
      visible
      animationType={reduceMotion ? 'fade' : 'slide'}
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <View
        style={[
          styles.screen,
          {
            backgroundColor: tokens.bg,
            paddingTop: insets.top,
            paddingBottom: Math.max(insets.bottom, 16),
            paddingLeft: insets.left,
            paddingRight: insets.right,
          },
        ]}
        testID="voice-mode"
      >
        <VoiceBackdrop
          accent={tokens.accent}
          live={phase === 'listening' || phase === 'speaking'}
        />
        <Text
          accessibilityRole="header"
          style={[styles.title, { color: tokens.textPrimary }]}
          numberOfLines={1}
        >
          {title}
        </Text>
        <ScrollView
          ref={scrollRef}
          style={styles.transcript}
          contentContainerStyle={styles.transcriptContent}
          onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: !reduceMotion })}
          showsVerticalScrollIndicator={false}
          showsHorizontalScrollIndicator={false}
        >
          {lines.length === 0 ? (
            <Text style={[styles.hint, { color: tokens.textTertiary }]}>
              {strings.voiceMode.hint}
            </Text>
          ) : (
            lines.map(line => (
              <View key={line.id} style={styles.line}>
                <Text style={[styles.speaker, { color: tokens.textTertiary }]}>
                  {line.speaker === 'user' ? strings.voiceMode.you : strings.voiceMode.assistant}
                </Text>
                <Text
                  style={[
                    styles.lineText,
                    { color: line.speaker === 'user' ? tokens.textSecondary : tokens.textBody },
                  ]}
                >
                  {line.speaker === 'user' ? line.text : speakableText(line.text)}
                </Text>
              </View>
            ))
          )}
        </ScrollView>

        <View style={styles.stage}>
          <VoiceOrb
            phase={phase}
            label={orbLabel}
            disabled={phase === 'transcribing'}
            onPress={onOrb}
          />
          <Text style={[styles.status, { color: tokens.textSecondary }]} testID="voice-mode-status">
            {status}
          </Text>
          {(notice ?? outcome) ? (
            <Text style={[styles.notice, { color: tokens.danger }]} testID="voice-mode-notice">
              {notice ?? outcome}
            </Text>
          ) : null}
        </View>

        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={strings.voiceMode.end}
          testID="voice-mode-end"
          onPress={() => {
            haptics.selection();
            onClose();
          }}
          style={styles.end}
        >
          <GlassSurface
            glassStyle="regular"
            interactive
            style={styles.endDisc}
            fallbackStyle={{ backgroundColor: tokens.fill }}
          >
            <X size={24} color={tokens.textPrimary} />
          </GlassSurface>
          <Text style={[styles.endLabel, { color: tokens.textSecondary }]}>
            {strings.voiceMode.end}
          </Text>
        </PressableScale>
      </View>
    </Modal>
  );
}

/**
 * Soft accent light behind the voice stage so Liquid Glass controls have
 * colour and luminance to refract without competing with the transcript.
 */
function VoiceBackdrop({ accent, live }: { accent: string; live: boolean }) {
  const { resolvedMode } = useTheme();
  const dark = resolvedMode === 'dark';
  const opacity = useSharedValue(live ? 1 : 0.6);
  const reduceMotion = useReducedMotion();
  useEffect(() => {
    opacity.set(withTiming(live ? 1 : 0.6, { duration: reduceMotion ? 0 : 600 }));
  }, [live, opacity, reduceMotion]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  const [size, setSize] = useState({ width: 0, height: 0 });
  return (
    <Animated.View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, style]}
      onLayout={event => {
        const { width, height } = event.nativeEvent.layout;
        setSize(prev =>
          prev.width === width && prev.height === height ? prev : { width, height },
        );
      }}
    >
      <Svg width={size.width} height={size.height}>
        <Defs>
          <RadialGradient id="voice-mode-glow" cx="50%" cy="62%" rx="80%" ry="46%">
            <Stop offset="0" stopColor={accent} stopOpacity={dark ? 0.28 : 0.14} />
            <Stop offset="0.55" stopColor={accent} stopOpacity={dark ? 0.1 : 0.05} />
            <Stop offset="1" stopColor={accent} stopOpacity={0} />
          </RadialGradient>
          <LinearGradient id="voice-mode-floor" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0.55" stopColor={accent} stopOpacity={0} />
            <Stop offset="1" stopColor={accent} stopOpacity={dark ? 0.1 : 0.05} />
          </LinearGradient>
        </Defs>
        <Rect width={size.width} height={size.height} fill="url(#voice-mode-glow)" />
        <Rect width={size.width} height={size.height} fill="url(#voice-mode-floor)" />
      </Svg>
    </Animated.View>
  );
}

// Gentle breathing scale while listening or speaking.
const livePulse = {
  animationName: {
    '0%': { transform: [{ scale: 1 }] },
    '50%': { transform: [{ scale: 1.04 }] },
    '100%': { transform: [{ scale: 1 }] },
  },
  animationIterationCount: 'infinite',
  animationTimingFunction: 'ease-in-out',
} as const;

// Calm breathing while thinking.
const thinkPulse = {
  animationName: {
    '0%': { transform: [{ scale: 1 }], opacity: 1 },
    '50%': { transform: [{ scale: 1.02 }], opacity: 0.82 },
    '100%': { transform: [{ scale: 1 }], opacity: 1 },
  },
  animationDuration: 2200,
  animationIterationCount: 'infinite',
  animationTimingFunction: 'ease-in-out',
} as const;

/**
 * Minimalist Liquid Glass center disc: neutral glass at rest, accent-tinted
 * with a gentle breathing scale while listening or speaking, and a calm soft
 * pulse while thinking. Under Reduce Motion the disc stays still and its tint,
 * glyph, and status line carry the state.
 */
function VoiceOrb({
  phase,
  label,
  disabled,
  onPress,
}: {
  phase: VoicePhase;
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const { tokens } = useTheme();
  const reduceMotion = useReducedMotion();
  const { width, height } = useWindowDimensions();
  // Clean, balanced circle across phones and compact landscape windows.
  const size = Math.round(Math.max(120, Math.min(184, width * 0.42, height * 0.24)));
  const live = phase === 'listening' || phase === 'speaking';
  const idle = phase === 'idle';
  const tintColor = live ? tokens.accent : idle ? undefined : tokens.accentSoft;
  const glyph = live ? tokens.textInverse : idle ? tokens.textPrimary : tokens.accent;
  const disc = { width: size, height: size, borderRadius: size / 2 };
  const motionKey = reduceMotion ? 'still' : phase;
  const motionStyle = reduceMotion
    ? null
    : live
      ? [livePulse, { animationDuration: phase === 'speaking' ? 1600 : 2200 }]
      : phase === 'thinking'
        ? thinkPulse
        : null;

  return (
    <View style={[styles.orbWrap, { width: size + 24, height: size + 24 }]}>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled, busy: phase === 'transcribing' || phase === 'thinking' }}
        testID="voice-mode-orb"
        disabled={disabled}
        onPress={onPress}
        scaleTo={0.96}
        style={[disc, continuousCorners]}
      >
        <Animated.View key={motionKey} style={[disc, motionStyle]}>
          <GlassSurface
            glassStyle="regular"
            interactive={!disabled}
            tintColor={tintColor}
            style={[styles.orb, disc, continuousCorners]}
            fallbackStyle={
              idle
                ? {
                    backgroundColor: tokens.surface,
                    borderColor: tokens.borderSubtle,
                    borderWidth: StyleSheet.hairlineWidth,
                  }
                : { backgroundColor: live ? tokens.accent : tokens.accentSoft }
            }
          >
            {phase === 'idle' ? <Mic size={size * 0.28} color={glyph} /> : null}
            {phase === 'listening' ? <AudioLines size={size * 0.28} color={glyph} /> : null}
            {phase === 'transcribing' ? <ActivityIndicator size="large" color={glyph} /> : null}
            {phase === 'thinking' ? <Ellipsis size={size * 0.28} color={glyph} /> : null}
            {phase === 'speaking' ? <Volume2 size={size * 0.28} color={glyph} /> : null}
          </GlassSurface>
        </Animated.View>
      </PressableScale>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  title: {
    ...typeScale.headline,
    textAlign: 'center',
    paddingHorizontal: layout.screenMargin,
    paddingVertical: 12,
  },
  transcript: { flex: 1 },
  transcriptContent: {
    flexGrow: 1,
    justifyContent: 'flex-end',
    gap: 16,
    paddingHorizontal: layout.screenMargin + 8,
    paddingVertical: 16,
  },
  hint: { ...typeScale.callout, textAlign: 'center' },
  line: { gap: 4 },
  speaker: { ...typeScale.caption1 },
  lineText: { ...typeScale.body },
  stage: {
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: layout.screenMargin,
  },
  orbWrap: { alignItems: 'center', justifyContent: 'center' },
  orb: { alignItems: 'center', justifyContent: 'center' },
  status: { ...typeScale.headline, textAlign: 'center' },
  notice: { ...typeScale.footnote, textAlign: 'center' },
  end: {
    alignSelf: 'center',
    alignItems: 'center',
    gap: 6,
    marginTop: 16,
    minWidth: layout.hitTarget,
    minHeight: layout.hitTarget,
  },
  endDisc: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  endLabel: { ...typeScale.footnote },
});

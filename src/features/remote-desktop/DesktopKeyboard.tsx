import { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CornerDownLeft,
  Delete,
  KeyboardOff,
} from 'lucide-react-native';

import { PressableScale } from '@/components/PressableScale';
import type { DesktopOutbound } from '@/core/desktop/messages';
import { useI18n } from '@/i18n/I18nProvider';
import {
  continuousCorners,
  layout,
  radius,
  spacing,
  typeScale,
  useReadableGutters,
  useTokens,
} from '@/theme';

const KEYS = [
  ['Escape', null],
  ['Tab', null],
  ['ArrowLeft', ArrowLeft],
  ['ArrowUp', ArrowUp],
  ['ArrowDown', ArrowDown],
  ['ArrowRight', ArrowRight],
  ['Backspace', Delete],
  ['Enter', CornerDownLeft],
] as const;

type Modifier = 'Control' | 'Alt' | 'Meta';
const MODIFIERS: Modifier[] = ['Control', 'Alt', 'Meta'];

/** Text is composed locally. Sending it never implicitly presses Enter on the host. */
export function DesktopKeyboard({
  onClose,
  send,
}: {
  onClose: () => void;
  send: (event: DesktopOutbound) => boolean;
}) {
  const tokens = useTokens();
  const { t: strings } = useI18n();
  const t = strings.remoteDesktop;
  const gutters = useReadableGutters();
  const [text, setText] = useState('');
  const [mods, setMods] = useState<Record<Modifier, boolean>>({
    Control: false,
    Alt: false,
    Meta: false,
  });

  const armed = MODIFIERS.filter(key => mods[key]);
  const pressKey = (key: string) => {
    for (const mod of armed) {
      if (!send({ type: 'keydown', key: mod })) {
        return;
      }
    }
    if (!send({ type: 'keydown', key }) || !send({ type: 'keyup', key })) {
      return;
    }
    for (const mod of [...armed].reverse()) {
      send({ type: 'keyup', key: mod });
    }
    if (armed.length) {
      setMods({ Control: false, Alt: false, Meta: false });
    }
  };
  const submit = () => {
    // Spaces, including leading indentation, are meaningful remote input.
    if (text.length && send({ type: 'type', text })) {
      setText('');
    }
  };
  return (
    <View style={[styles.panel, gutters]}>
      <View style={styles.row}>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={t.hideKeyboard}
          testID="remote-desktop-hide-keyboard"
          onPress={onClose}
          style={styles.button}
        >
          <KeyboardOff size={22} color={tokens.mediaControl} />
        </PressableScale>
        <TextInput
          autoFocus
          value={text}
          onChangeText={setText}
          placeholder={t.typePlaceholder}
          accessibilityLabel={t.typePlaceholder}
          placeholderTextColor={tokens.mediaControlMuted}
          style={[
            styles.input,
            continuousCorners,
            { color: tokens.mediaControl, backgroundColor: tokens.mediaControlSoft },
          ]}
          returnKeyType="send"
          submitBehavior="submit"
          onSubmitEditing={submit}
          testID="remote-desktop-type"
          autoCapitalize="none"
          autoComplete="off"
          autoCorrect={false}
          spellCheck={false}
        />
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={t.sendText}
          accessibilityState={{ disabled: !text.length }}
          disabled={!text.length}
          testID="remote-desktop-send"
          onPress={submit}
          style={[styles.button, { backgroundColor: tokens.mediaControl }]}
        >
          <ArrowUp size={22} strokeWidth={2.4} color={tokens.mediaControlInk} />
        </PressableScale>
      </View>
      <ScrollView
        horizontal
        style={styles.keys}
        contentContainerStyle={styles.keyRow}
        keyboardShouldPersistTaps="always"
        showsHorizontalScrollIndicator={false}
        showsVerticalScrollIndicator={false}
      >
        {MODIFIERS.map(key => {
          const on = mods[key];
          return (
            <PressableScale
              key={key}
              testID={`remote-desktop-mod-${key}`}
              accessibilityRole="button"
              accessibilityLabel={t.keys[key]}
              accessibilityState={{ selected: on }}
              style={[
                styles.key,
                continuousCorners,
                {
                  backgroundColor: on ? tokens.mediaControl : tokens.mediaControlSoft,
                },
              ]}
              onPress={() => setMods(current => ({ ...current, [key]: !current[key] }))}
            >
              <Text
                style={[
                  styles.keyLabel,
                  { color: on ? tokens.mediaControlInk : tokens.mediaControl },
                ]}
              >
                {t.keys[key]}
              </Text>
            </PressableScale>
          );
        })}
        {KEYS.map(([key, Icon]) => (
          <PressableScale
            key={key}
            testID={`remote-desktop-key-${key}`}
            accessibilityRole="button"
            accessibilityLabel={t.keys[key]}
            style={[styles.key, continuousCorners, { backgroundColor: tokens.mediaControlSoft }]}
            onPress={() => pressKey(key)}
          >
            {Icon ? (
              <Icon size={18} color={tokens.mediaControl} />
            ) : (
              <Text style={[styles.keyLabel, { color: tokens.mediaControl }]}>{t.keys[key]}</Text>
            )}
          </PressableScale>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: spacing.sm, paddingTop: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  button: {
    width: layout.hitTarget,
    height: layout.hitTarget,
    borderRadius: layout.hitTarget / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    flex: 1,
    minHeight: layout.hitTarget,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.input,
    ...typeScale.body,
  },
  keys: { flexGrow: 0 },
  keyRow: { flexGrow: 1, gap: spacing.xs },
  key: {
    minWidth: layout.hitTarget,
    minHeight: layout.hitTarget,
    flexGrow: 1,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.field,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyLabel: { ...typeScale.subheadline, fontWeight: '500' },
});

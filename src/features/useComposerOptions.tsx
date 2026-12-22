import { useState, type ReactNode } from 'react';

import type { ConversationMode } from '@/core/api/types';
import { knowledgeSummary } from '@/core/composer/knowledge-choice';
import { modelName, reasoningSummary, type ReasoningSummary } from '@/core/composer/model-choice';
import { ConversationModeSheet } from '@/features/ConversationModeSheet';
import { KnowledgePickerSheet } from '@/features/KnowledgePickerSheet';
import { ModelPickerSheet } from '@/features/ModelPickerSheet';
import type { ConversationModeState } from '@/features/useConversationMode';
import type { KnowledgeChoiceState } from '@/features/useKnowledgeChoice';
import type { ModelChoiceState } from '@/features/useModelChoice';
import { useI18n } from '@/i18n/I18nProvider';
import type { ComposerMenuItem } from '@/platform/attach-button.types';
import { haptics } from '@/platform/haptics';

type Sheet = 'model' | 'mode' | 'knowledge' | null;

const MODE_SYMBOLS: Record<ConversationMode, string> = {
  craft: 'hammer',
  plan: 'list.bullet.clipboard',
  ask: 'questionmark.bubble',
};

/**
 * Per-conversation settings (mode, model, knowledge) as entries of the
 * composer's "+" menu, each opening its sheet. `items` is empty when the
 * server offers none of them, so older servers keep the plain "+".
 */
export function useComposerOptions({
  model,
  mode,
  knowledge,
}: {
  model: ModelChoiceState;
  mode?: ConversationModeState;
  knowledge?: KnowledgeChoiceState;
}): { items: ComposerMenuItem[]; sheets: ReactNode } {
  const { t: strings } = useI18n();
  const [sheet, setSheet] = useState<Sheet>(null);

  const showModel = model.available && model.choice !== null;
  const currentMode = mode?.mode ?? null;
  const knowledgeIds = knowledge?.available ? knowledge.selected : null;

  const open = (next: Exclude<Sheet, null>) => {
    haptics.selection();
    setSheet(next);
  };
  const close = () => setSheet(null);

  const thinkingText = (summary: ReasoningSummary | null): string | undefined => {
    if (!summary) {
      return undefined;
    }
    if (summary.kind === 'always') {
      return strings.composer.reasoningAlways;
    }
    if (summary.kind === 'effort') {
      return summary.effort;
    }
    return summary.mode === 'auto'
      ? strings.composer.reasoningAuto
      : summary.mode === 'enabled'
        ? strings.composer.reasoningOn
        : strings.composer.reasoningOff;
  };

  const choice = model.choice;
  const name = choice?.model ? modelName(choice.model, model.catalog) : strings.composer.modelAuto;
  const thinking = choice ? thinkingText(reasoningSummary(choice, model.catalog)) : undefined;

  const knowledgeText = (): string | null => {
    if (!knowledge || !knowledgeIds) {
      return null;
    }
    const summary = knowledgeSummary(knowledgeIds, knowledge.bases);
    if (summary.kind === 'none') {
      return null;
    }
    return summary.kind === 'one'
      ? summary.name
      : strings.composer.knowledgeChipCount(summary.count);
  };
  const knowledgeValue = knowledgeText();

  const items: ComposerMenuItem[] = [];
  if (currentMode) {
    items.push({
      id: 'mode',
      label: strings.composer.modeTitle,
      value: strings.composer.modes[currentMode],
      symbol: MODE_SYMBOLS[currentMode],
      accessibilityLabel: strings.composer.modeChipLabel(strings.composer.modes[currentMode]),
      onPress: () => open('mode'),
    });
  }
  if (showModel) {
    items.push({
      id: 'model',
      label: strings.composer.modelTitle,
      value: thinking ? `${name} · ${thinking}` : name,
      symbol: 'cpu',
      accessibilityLabel: strings.composer.modelChipLabel(name, thinking),
      onPress: () => open('model'),
    });
  }
  if (knowledgeIds) {
    items.push({
      id: 'knowledge',
      label: strings.composer.knowledgeTitle,
      value: knowledgeValue ?? strings.composer.knowledgeNone,
      symbol: 'book',
      accessibilityLabel: strings.composer.knowledgeChipLabel(knowledgeValue),
      onPress: () => open('knowledge'),
    });
  }

  const sheets = (
    <>
      {showModel ? (
        <ModelPickerSheet visible={sheet === 'model'} onClose={close} state={model} />
      ) : null}
      {knowledge && knowledgeIds ? (
        <KnowledgePickerSheet visible={sheet === 'knowledge'} onClose={close} state={knowledge} />
      ) : null}
      {mode && currentMode ? (
        <ConversationModeSheet
          visible={sheet === 'mode'}
          onClose={close}
          mode={currentMode}
          onSelect={next => mode.select(next)}
        />
      ) : null}
    </>
  );
  return { items, sheets };
}

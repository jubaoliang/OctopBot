import type { AttachSource } from '@/core/api/attachments';

/** A per-conversation setting listed under the attach sources in "+". */
export interface ComposerMenuItem {
  id: string;
  label: string;
  /** The current choice, shown with the label. */
  value: string;
  /** SF Symbol name for the iOS menu. */
  symbol: string;
  accessibilityLabel: string;
  onPress: () => void;
}

/** Props shared by the drawn (default) and system (iOS) attach controls. */
export interface AttachButtonProps {
  /** Omit to offer no attach sources (only the settings). */
  onPick?: (source: AttachSource) => void;
  /** Conversation settings in their own section of the same menu. */
  settings?: readonly ComposerMenuItem[];
  disabled?: boolean;
}

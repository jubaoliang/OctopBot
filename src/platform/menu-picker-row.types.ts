export interface MenuPickerOption<T extends string> {
  id: T;
  label: string;
  /** SF Symbol shown next to the option in the iOS menu. */
  symbol?: string;
}

export interface MenuPickerRowProps<T extends string> {
  /** The row's title, also the picker's accessibility label. */
  title: string;
  value: T;
  options: readonly MenuPickerOption<T>[];
  onChange: (next: T) => void;
  /** The last row of a group draws no separator (mirrors `SettingsRow`). */
  last?: boolean;
  /** Localized Cancel and dismiss labels for the Android sheet. */
  cancelLabel: string;
  dismissLabel: string;
  testID?: string;
}

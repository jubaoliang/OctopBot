/**
 * Minimal react-native surface for Vitest. Platform unit tests spy on these
 * methods; they never mount native views.
 */
import { vi } from 'vitest';

export const Alert = {
  alert: vi.fn((..._args: unknown[]): void => undefined),
};

export const Linking = {
  openURL: vi.fn(async (_url: string): Promise<void> => undefined),
  canOpenURL: vi.fn(async (_url: string): Promise<boolean> => true),
};

export const AccessibilityInfo = {
  announceForAccessibility: vi.fn((_message: string): void => undefined),
  announceForAccessibilityWithOptions: vi.fn(
    (_message: string, _options?: Record<string, unknown>): void => undefined,
  ),
  isScreenReaderEnabled: vi.fn(async (): Promise<boolean> => false),
};

export const Appearance = {
  getColorScheme: vi.fn((): 'light' | 'dark' | null => 'light'),
  setColorScheme: vi.fn((_scheme: 'light' | 'dark' | null | undefined): void => undefined),
  addChangeListener: vi.fn(
    (_listener: (prefs: { colorScheme: 'light' | 'dark' | null }) => void) => ({
      remove: (): void => undefined,
    }),
  ),
};

export const Platform = {
  OS: 'ios' as 'ios' | 'android' | 'web' | 'windows' | 'macos',
  select: <T>(spec: {
    ios?: T;
    android?: T;
    default?: T;
    [key: string]: T | undefined;
  }): T | undefined => spec.ios ?? spec.default,
};

export type AlertButton = {
  text?: string;
  onPress?: () => void;
  style?: 'default' | 'cancel' | 'destructive';
};

export default {
  Alert,
  Linking,
  AccessibilityInfo,
  Appearance,
  Platform,
};

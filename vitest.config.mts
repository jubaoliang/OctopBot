import { resolve } from 'node:path';

import { defineConfig } from 'vitest/config';

export default defineConfig({
  define: {
    __DEV__: true,
  },
  resolve: {
    alias: {
      '@': resolve(import.meta.dirname, 'src'),
      '@/assets': resolve(import.meta.dirname, 'assets'),
      // RN / Expo modules are not Node-safe; alias to Vitest doubles.
      'react-native': resolve(import.meta.dirname, 'src/test/mocks/react-native.ts'),
      'react-native-markdown-display': resolve(
        import.meta.dirname,
        'src/test/mocks/react-native-markdown-display.ts',
      ),
      'expo-web-browser': resolve(import.meta.dirname, 'src/test/mocks/expo-web-browser.ts'),
      'expo-image-picker': resolve(import.meta.dirname, 'src/test/mocks/expo-image-picker.ts'),
      'expo-image-manipulator': resolve(
        import.meta.dirname,
        'src/test/mocks/expo-image-manipulator.ts',
      ),
      'expo-file-system/legacy': resolve(
        import.meta.dirname,
        'src/test/mocks/expo-file-system-legacy.ts',
      ),
      'expo-document-picker': resolve(
        import.meta.dirname,
        'src/test/mocks/expo-document-picker.ts',
      ),
      'expo-modules-core': resolve(import.meta.dirname, 'src/test/mocks/expo-modules-core.ts'),
      'expo-constants': resolve(import.meta.dirname, 'src/test/mocks/expo-constants.ts'),
      'expo-contacts': resolve(import.meta.dirname, 'src/test/mocks/expo-contacts.ts'),
      'expo-notifications': resolve(import.meta.dirname, 'src/test/mocks/expo-notifications.ts'),
      'expo-calendar': resolve(import.meta.dirname, 'src/test/mocks/expo-calendar.ts'),
    },
  },
  test: {
    globals: true,
    environment: 'node',
    setupFiles: ['./vitest.setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    exclude: [
      '**/node_modules/**',
      'harmony/**',
      'ios/**',
      'android/**',
      'dist/**',
      '.expo/**',
      // Platform suites lazy-require Expo natives; Vite aliases do not cover
      // those `require()` calls the way jest-expo did. Pure-TS core/utils stay
      // on Vitest; re-home these behind a dedicated mock harness later.
      'src/platform/__tests__/**',
    ],
    clearMocks: true,
    restoreMocks: true,
    mockReset: true,
    testTimeout: 30_000,
  },
});

import { vi } from 'vitest';

export const getInfoAsync = vi.fn(async (_uri: string, _options?: Record<string, unknown>) => ({
  exists: true,
  size: 0,
  uri: _uri,
  isDirectory: false,
}));

export const readAsStringAsync = vi.fn(
  async (_uri: string, _options?: Record<string, unknown>) => '',
);

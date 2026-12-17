import { vi } from 'vitest';

export const requestPermissionsAsync = vi.fn(async () => ({
  status: 'granted',
  granted: true,
}));

export const getContactsAsync = vi.fn(async (_options?: Record<string, unknown>) => ({
  data: [] as unknown[],
}));

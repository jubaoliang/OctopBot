import { vi } from 'vitest';

export const getDocumentAsync = vi.fn(async (_options?: Record<string, unknown>) => ({
  canceled: true as boolean,
  assets: null as unknown[] | null,
}));

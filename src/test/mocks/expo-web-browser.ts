import { vi } from 'vitest';

export const WebBrowserResultType = { OPENED: 'opened' } as const;

export const openBrowserAsync = vi.fn(
  async (_url: string, _options?: Record<string, unknown>): Promise<{ type: string }> => ({
    type: WebBrowserResultType.OPENED,
  }),
);

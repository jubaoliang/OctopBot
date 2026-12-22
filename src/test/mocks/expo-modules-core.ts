import { vi } from 'vitest';

export const requireOptionalNativeModule = vi.fn(<T = unknown>(_name: string): T | null => null);

export const requireNativeModule = vi.fn(<T = unknown>(_name: string): T => {
  throw new Error(`Native module ${_name} is not available in Vitest`);
});

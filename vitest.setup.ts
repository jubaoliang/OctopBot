/**
 * Jest API shim for existing unit tests. Prefer `vi` in new tests.
 */
import { createRequire } from 'node:module';

import { vi } from 'vitest';

(globalThis as { __DEV__?: boolean }).__DEV__ = true;

const require = createRequire(import.meta.url);
const doMock = vi.doMock.bind(vi);
const resetModules = vi.resetModules.bind(vi);

const jestCompat = Object.assign(vi, {
  setTimeout: (_ms: number) => undefined,
  /** Vitest 4 dropped isolateModules; resetModules is the closest substitute. */
  isolateModules: (fn: () => void) => {
    resetModules();
    fn();
  },
  doMock: (path: string, factory?: () => unknown) => {
    doMock(path, factory as (() => unknown) | undefined);
  },
  requireActual: <T = unknown>(path: string): T => require(require.resolve(path)) as T,
  mocked: vi.mocked,
});

Object.assign(globalThis, { jest: jestCompat });

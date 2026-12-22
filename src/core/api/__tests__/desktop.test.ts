import type { HttpClient } from '../http';

import { DesktopApi, isDesktopStreamReady, type DesktopStatus } from '../desktop';

function fakeHttp(handler: (path: string) => Promise<unknown>) {
  const calls: string[] = [];
  const http = {
    get: (path: string, _opts?: { signal?: AbortSignal }) => {
      calls.push(path);
      return handler(path);
    },
  } as unknown as HttpClient;
  return { http, calls };
}

const ready: DesktopStatus = {
  ok: true,
  desktop_supported: true,
  setup_state: 'ready',
  platform: 'linux',
  display: ':99',
  reason: '',
  install_script: '',
  start_command: '',
  geometry: '1920x1080',
  permissions_needed: [],
};

describe('DesktopApi', () => {
  it('reads /api/desktop/status', async () => {
    const { http, calls } = fakeHttp(() => Promise.resolve(ready));
    const api = new DesktopApi(http);
    await expect(api.status()).resolves.toEqual(ready);
    expect(calls).toEqual(['/api/desktop/status']);
  });
});

describe('isDesktopStreamReady', () => {
  it('requires ok and setup_state ready', () => {
    expect(isDesktopStreamReady(null)).toBe(false);
    expect(isDesktopStreamReady(ready)).toBe(true);
    expect(isDesktopStreamReady({ ...ready, ok: false })).toBe(false);
    expect(isDesktopStreamReady({ ...ready, setup_state: 'needs_start' })).toBe(false);
  });
});

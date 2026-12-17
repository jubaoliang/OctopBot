import type { HttpClient } from './http';

/** `GET /api/desktop/status` — host remote-desktop readiness. */
export interface DesktopStatus {
  ok: boolean;
  desktop_supported: boolean;
  setup_state: string;
  platform: string;
  display: string | null;
  reason: string;
  install_script: string;
  start_command: string;
  geometry: string;
  permissions_needed: string[];
  vnc_localhost_only?: boolean | null;
  active_sessions?: number;
  session_limit?: number;
  native_capture?: boolean;
}

/** True when the host can accept a `/desktop-stream/ws` connection. */
export function isDesktopStreamReady(status: DesktopStatus | null | undefined): boolean {
  return Boolean(status?.ok && status.setup_state === 'ready');
}

/**
 * Host remote-desktop status. Install / uninstall stay on the web console;
 * the app only reads readiness before opening the stream socket.
 */
export class DesktopApi {
  constructor(private readonly http: HttpClient) {}

  status(signal?: AbortSignal): Promise<DesktopStatus> {
    return this.http.get('/api/desktop/status', { signal });
  }
}

import { logConnection, type ConnectionSocket } from '../connection-log';
import {
  buildStartMessage,
  DESKTOP_DEFAULT_MAX_FPS,
  DESKTOP_DEFAULT_QUALITY,
  DESKTOP_STREAM_PATH,
  parseDesktopInbound,
  type DesktopInbound,
  type DesktopOutbound,
  type DesktopPointerEvent,
  type DesktopStartOptions,
} from './messages';

export type DesktopConnectionStatus =
  | 'idle'
  | 'connecting'
  | 'streaming'
  | 'reconnecting'
  | 'stopped'
  | 'error'
  | 'unauthorized';

export interface DesktopSocketOptions {
  baseUrl: string;
  tokenFactory: () => Promise<string | null>;
  onFrame: (data: string, width: number, height: number) => void;
  onStatus: (status: DesktopConnectionStatus, detail?: string) => void;
  onError?: (error: { code?: string; message: string }) => void;
  onActionResult?: (result: { action: string; ok: boolean }) => void;
  socketFactory?: (url: string) => WebSocket;
  /** Quality / fps for the start handshake. */
  quality?: number;
  maxFps?: number;
  monitor?: number;
  reconnectDelaysMs?: number[];
  name?: ConnectionSocket;
}

const DEFAULT_RECONNECT_DELAYS = [1000, 2000, 4000, 8000, 16000];
const REPLACED_CLOSE_CODE = 4000;
const AUTH_CLOSE_CODE = 4001;
const FORBIDDEN_CLOSE_CODE = 4003;
const SESSION_LIMIT_CLOSE_CODE = 4029;
const MAX_RECONNECT_ATTEMPTS = 5;
// The host sends frames even when the picture is static. A silent socket
// must not leave a frozen desktop accepting input indefinitely.
const FRAME_TIMEOUT_MS = 15_000;

/**
 * Host remote-desktop WebSocket. Sends the dashboard-compatible `start`
 * handshake, delivers JPEG frames, and forwards pointer/key events. Pure
 * orchestration — the platform supplies WebSocket.
 */
export class DesktopSocket {
  private readonly options: DesktopSocketOptions & {
    reconnectDelaysMs: number[];
    quality: number;
    maxFps: number;
    monitor: number;
    name: ConnectionSocket;
  };
  private socket: WebSocket | null = null;
  private state: DesktopConnectionStatus = 'idle';
  private connectGeneration = 0;
  private reconnectAttempt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private frameTimer: ReturnType<typeof setTimeout> | null = null;
  private release: DesktopPointerEvent | null = null;
  private manualStop = false;
  private connectPromise: Promise<void> | null = null;

  constructor(options: DesktopSocketOptions) {
    this.options = {
      reconnectDelaysMs: DEFAULT_RECONNECT_DELAYS,
      quality: DESKTOP_DEFAULT_QUALITY,
      maxFps: DESKTOP_DEFAULT_MAX_FPS,
      monitor: 0,
      name: 'desktop',
      ...options,
    };
  }

  get status(): DesktopConnectionStatus {
    return this.state;
  }

  connect(): Promise<void> {
    if (this.connectPromise) {
      return this.connectPromise;
    }
    if (
      this.state === 'streaming' ||
      this.state === 'connecting' ||
      this.state === 'reconnecting'
    ) {
      return Promise.resolve();
    }
    this.manualStop = false;
    this.reconnectAttempt = 0;
    this.connectPromise = this.openSocket(false);
    return this.connectPromise;
  }

  /** Stop the stream and do not reconnect until `connect()` again. */
  stop(): void {
    this.manualStop = true;
    this.clearReconnectTimer();
    this.clearFrameTimer();
    this.connectGeneration += 1;
    this.connectPromise = null;
    const socket = this.socket;
    const release = this.release;
    this.socket = null;
    this.release = null;
    if (socket && socket.readyState === WebSocket.OPEN) {
      try {
        // Balance a mid-drag press before asking the host to tear down.
        if (release) {
          socket.send(JSON.stringify(release));
        }
        socket.send(JSON.stringify({ type: 'stop' } satisfies DesktopOutbound));
      } catch {
        // The transport may already be gone.
      }
    }
    if (socket && socket.readyState < WebSocket.CLOSING) {
      try {
        socket.close(1000, 'client stop');
      } catch {
        // ignore
      }
    }
    this.setStatus('stopped');
  }

  /** Resume after backgrounding — same as a fresh connect when stopped/error. */
  resume(): void {
    if (this.manualStop || this.state === 'unauthorized' || this.state === 'error') {
      return;
    }
    void this.connect().catch(() => undefined);
  }

  send(event: DesktopOutbound): boolean {
    if (this.state !== 'streaming' || !this.socket || this.socket.readyState !== WebSocket.OPEN) {
      return false;
    }
    try {
      this.socket.send(JSON.stringify(event));
      if (event.type === 'mousedown') {
        this.release = { ...event, type: 'mouseup' };
      } else if (event.type === 'mousemove' && this.release) {
        this.release = { ...this.release, x: event.x, y: event.y };
      } else if (event.type === 'mouseup') {
        this.release = null;
      }
      return true;
    } catch {
      return false;
    }
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private clearFrameTimer(): void {
    if (this.frameTimer !== null) {
      clearTimeout(this.frameTimer);
      this.frameTimer = null;
    }
  }

  private waitForFrame(): void {
    this.clearFrameTimer();
    // Close the socket so the existing close path owns reconnect and cleanup.
    this.frameTimer = setTimeout(() => {
      this.frameTimer = null;
      const socket = this.socket;
      if (!socket || this.manualStop) {
        return;
      }
      try {
        socket.close(1000, 'frame timeout');
      } catch {
        // ignore
      }
    }, FRAME_TIMEOUT_MS);
  }

  private scheduleReconnect(): void {
    if (this.manualStop || this.reconnectTimer !== null) {
      return;
    }
    this.clearFrameTimer();
    this.release = null;
    if (this.reconnectAttempt >= MAX_RECONNECT_ATTEMPTS) {
      this.setStatus('error', 'reconnect exhausted');
      return;
    }
    const delay =
      this.options.reconnectDelaysMs[
        Math.min(this.reconnectAttempt, this.options.reconnectDelaysMs.length - 1)
      ] ?? 1000;
    this.reconnectAttempt += 1;
    this.setStatus('reconnecting', `attempt ${this.reconnectAttempt}`);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.openSocket(true).catch(() => undefined);
    }, delay);
  }

  private async openSocket(isReconnect: boolean): Promise<void> {
    const generation = ++this.connectGeneration;
    this.clearReconnectTimer();
    this.setStatus(isReconnect ? 'reconnecting' : 'connecting');
    try {
      await this.handshake(generation);
    } catch (error) {
      if (
        generation === this.connectGeneration &&
        (this.state === 'connecting' || this.state === 'reconnecting')
      ) {
        this.scheduleReconnect();
      }
      throw error;
    } finally {
      if (generation === this.connectGeneration) {
        this.connectPromise = null;
      }
    }
  }

  private async handshake(generation: number): Promise<void> {
    const prev = this.socket;
    this.socket = null;
    if (prev && prev.readyState < WebSocket.CLOSING) {
      try {
        prev.close(1000, 'replaced');
      } catch {
        // ignore
      }
    }

    const token = await this.options.tokenFactory();
    if (generation !== this.connectGeneration) {
      throw new Error('connect aborted');
    }
    if (!token) {
      this.setStatus('unauthorized');
      throw new Error('no access token');
    }

    const url = this.wsUrl(this.options.baseUrl, DESKTOP_STREAM_PATH, token);
    const factory = this.options.socketFactory ?? ((u: string) => new WebSocket(u));
    const socket = factory(url);
    if (generation !== this.connectGeneration) {
      try {
        socket.close(1000, 'connect aborted');
      } catch {
        // ignore
      }
      throw new Error('connect aborted');
    }
    this.socket = socket;
    this.waitForFrame();

    let settleOpen: () => void = () => undefined;
    let settleFail: (reason: Error) => void = () => undefined;
    const handshake = new Promise<void>((resolve, reject) => {
      settleOpen = resolve;
      settleFail = reject;
    });

    const isCurrent = () => generation === this.connectGeneration && this.socket === socket;
    let opened = false;

    const startOpts: DesktopStartOptions = {
      token,
      monitor: this.options.monitor,
      quality: this.options.quality,
      maxFps: this.options.maxFps,
    };

    socket.addEventListener('open', () => {
      if (!isCurrent()) {
        try {
          socket.close(1000, 'connect aborted');
        } catch {
          // ignore
        }
        settleFail(new Error('connect aborted'));
        return;
      }
      opened = true;
      try {
        socket.send(JSON.stringify(buildStartMessage(startOpts)));
      } catch (error) {
        settleFail(error instanceof Error ? error : new Error('start failed'));
        return;
      }
      // Streaming status waits for the first frame; connecting stays until then.
      settleOpen();
    });

    socket.addEventListener('message', event => {
      if (!isCurrent()) {
        return;
      }
      this.handleInbound(event.data);
    });

    socket.addEventListener('close', event => {
      if (!isCurrent()) {
        settleFail(new Error('connect aborted'));
        return;
      }
      this.socket = null;
      this.clearFrameTimer();
      this.release = null;
      if (event.code === AUTH_CLOSE_CODE) {
        this.clearReconnectTimer();
        this.setStatus('unauthorized', 'token rejected');
        settleFail(new Error('token rejected'));
        return;
      }
      // A new viewer takes ownership. Retrying would kick it out again.
      const code =
        event.code === REPLACED_CLOSE_CODE
          ? 'DESKTOP_REPLACED'
          : event.code === SESSION_LIMIT_CLOSE_CODE
            ? 'DESKTOP_SESSION_LIMIT'
            : event.code === FORBIDDEN_CLOSE_CODE
              ? 'FORBIDDEN'
              : null;
      if (code) {
        this.clearReconnectTimer();
        // Server reasons can contain host details. Log only the protocol code.
        const reason = `close ${event.code}`;
        this.options.onError?.({ code, message: reason });
        this.setStatus('error', reason);
        settleFail(new Error(reason));
        return;
      }
      if (!opened) {
        settleFail(new Error(`close ${event.code}`));
      }
      if (!this.manualStop && this.state !== 'error' && this.state !== 'unauthorized') {
        this.scheduleReconnect();
      }
    });

    socket.addEventListener('error', () => {
      if (!isCurrent()) {
        return;
      }
      // Close usually follows; only fail the handshake if we never opened.
      if (!opened) {
        settleFail(new Error('socket error'));
      }
    });

    await handshake;
  }

  private handleInbound(raw: unknown): void {
    const msg: DesktopInbound | null = parseDesktopInbound(raw);
    if (!msg) {
      return;
    }
    if (msg.type === 'frame') {
      this.clearReconnectTimer();
      this.waitForFrame();
      this.reconnectAttempt = 0;
      if (this.state !== 'streaming') {
        this.setStatus('streaming');
      }
      this.options.onFrame(msg.data, msg.width, msg.height);
      return;
    }
    if (msg.type === 'action_result') {
      this.options.onActionResult?.({ action: msg.action, ok: msg.ok });
      return;
    }
    if (msg.type === 'error') {
      this.options.onError?.({ code: msg.code, message: msg.message });
      this.scheduleReconnect();
    }
  }

  private setStatus(status: DesktopConnectionStatus, detail?: string): void {
    this.state = status;
    logConnection({ socket: this.options.name, status, detail });
    this.options.onStatus(status, detail);
  }

  private wsUrl(baseUrl: string, path: string, token: string): string {
    const http = new URL(baseUrl);
    const scheme = http.protocol === 'http:' ? 'ws' : 'wss';
    const prefix = http.pathname.replace(/\/+$/, '');
    return `${scheme}://${http.host}${prefix}${path}?token=${encodeURIComponent(token)}`;
  }
}

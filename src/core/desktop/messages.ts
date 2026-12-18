/**
 * Wire types for `WS /api/desktop-stream/ws`. Mirrors the dashboard
 * `useDesktopStream` / server `desktop/stream.py` contract. Pure parsing —
 * no sockets here.
 */

export const DESKTOP_STREAM_PATH = '/api/desktop-stream/ws';

/** Mobile-friendly defaults: lighter JPEG than the dashboard's 80/10. */
export const DESKTOP_DEFAULT_QUALITY = 65;
export const DESKTOP_DEFAULT_MAX_FPS = 8;

export interface DesktopStartOptions {
  token: string;
  monitor?: number;
  quality?: number;
  maxFps?: number;
}

export interface DesktopFrame {
  type: 'frame';
  data: string;
  width: number;
  height: number;
}

export interface DesktopStreamError {
  type: 'error';
  code?: string;
  message: string;
  details?: Record<string, unknown>;
}

export interface DesktopActionResult {
  type: 'action_result';
  action: string;
  ok: boolean;
}

export type DesktopInbound = DesktopFrame | DesktopStreamError | DesktopActionResult;

export type DesktopPointerType =
  | 'click'
  | 'dblclick'
  | 'mousedown'
  | 'mouseup'
  | 'mousemove'
  | 'scroll';

export interface DesktopPointerEvent {
  type: DesktopPointerType;
  x: number;
  y: number;
  canvas_width: number;
  canvas_height: number;
  screen_width: number;
  screen_height: number;
  button?: string;
  delta_x?: number;
  delta_y?: number;
}

export interface DesktopTypeEvent {
  type: 'type';
  text: string;
}

export interface DesktopKeyEvent {
  type: 'keydown' | 'keyup';
  key: string;
}

export interface DesktopNamedAction {
  type: 'desktop_action';
  action: 'show_desktop' | 'open_menu' | 'close_window' | 'open_terminal' | 'open_files';
}

export type DesktopOutbound =
  | DesktopPointerEvent
  | DesktopTypeEvent
  | DesktopKeyEvent
  | DesktopNamedAction
  | { type: 'stop' };

export function buildStartMessage(options: DesktopStartOptions): Record<string, unknown> {
  return {
    type: 'start',
    token: options.token,
    monitor: options.monitor ?? 0,
    quality: options.quality ?? DESKTOP_DEFAULT_QUALITY,
    max_fps: options.maxFps ?? DESKTOP_DEFAULT_MAX_FPS,
  };
}

export function buildPointerEvent(
  type: DesktopPointerType,
  coords: { x: number; y: number },
  size: {
    canvasWidth: number;
    canvasHeight: number;
    screenWidth: number;
    screenHeight: number;
  },
  extras: { button?: string; deltaX?: number; deltaY?: number } = {},
): DesktopPointerEvent {
  const event: DesktopPointerEvent = {
    type,
    x: coords.x,
    y: coords.y,
    canvas_width: size.canvasWidth,
    canvas_height: size.canvasHeight,
    screen_width: size.screenWidth,
    screen_height: size.screenHeight,
  };
  if (extras.button) {
    event.button = extras.button;
  }
  if (extras.deltaX !== undefined) {
    event.delta_x = extras.deltaX;
  }
  if (extras.deltaY !== undefined) {
    event.delta_y = extras.deltaY;
  }
  return event;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

function textField(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function numberField(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/**
 * Parses one inbound desktop-stream frame. Unknown types and garbage return
 * null so a partial or forward-compatible message never crashes the UI.
 */
export function parseDesktopInbound(raw: unknown): DesktopInbound | null {
  let value: unknown = raw;
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw) as unknown;
    } catch {
      return null;
    }
  }
  const obj = asRecord(value);
  if (!obj) {
    return null;
  }
  const type = textField(obj.type);
  if (type === 'frame') {
    const data = textField(obj.data);
    const width = numberField(obj.width);
    const height = numberField(obj.height);
    // The first frame enables input. Never do that without a pixel grid.
    if (!data || width < 1 || height < 1) {
      return null;
    }
    return { type: 'frame', data, width, height };
  }
  if (type === 'error') {
    return {
      type: 'error',
      code: textField(obj.code),
      message: textField(obj.message) ?? 'Unknown error',
      details: asRecord(obj.details) ?? undefined,
    };
  }
  if (type === 'action_result') {
    const action = textField(obj.action);
    if (!action) {
      return null;
    }
    return {
      type: 'action_result',
      action,
      ok: Boolean(obj.ok),
    };
  }
  return null;
}

/** JPEG data URI for `RemoteImage` / expo-image from a base64 frame payload. */
export function desktopFrameDataUri(base64Jpeg: string): string {
  return `data:image/jpeg;base64,${base64Jpeg}`;
}

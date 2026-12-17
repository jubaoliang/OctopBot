import {
  buildPointerEvent,
  buildStartMessage,
  DESKTOP_DEFAULT_MAX_FPS,
  DESKTOP_DEFAULT_QUALITY,
  desktopFrameDataUri,
  parseDesktopInbound,
} from '../messages';

describe('buildStartMessage', () => {
  it('sends the dashboard start shape with mobile defaults', () => {
    expect(buildStartMessage({ token: 'tok' })).toEqual({
      type: 'start',
      token: 'tok',
      monitor: 0,
      quality: DESKTOP_DEFAULT_QUALITY,
      max_fps: DESKTOP_DEFAULT_MAX_FPS,
    });
    expect(buildStartMessage({ token: 'tok', monitor: 1, quality: 80, maxFps: 12 })).toEqual({
      type: 'start',
      token: 'tok',
      monitor: 1,
      quality: 80,
      max_fps: 12,
    });
  });
});

describe('buildPointerEvent', () => {
  it('packs canvas and screen size fields for the server mapper', () => {
    expect(
      buildPointerEvent(
        'click',
        { x: 10, y: 20 },
        { canvasWidth: 100, canvasHeight: 200, screenWidth: 1920, screenHeight: 1080 },
        { button: 'left' },
      ),
    ).toEqual({
      type: 'click',
      x: 10,
      y: 20,
      canvas_width: 100,
      canvas_height: 200,
      screen_width: 1920,
      screen_height: 1080,
      button: 'left',
    });
  });

  it('includes scroll deltas when provided', () => {
    const event = buildPointerEvent(
      'scroll',
      { x: 1, y: 2 },
      { canvasWidth: 10, canvasHeight: 10, screenWidth: 10, screenHeight: 10 },
      { deltaX: 0, deltaY: -40 },
    );
    expect(event.delta_x).toBe(0);
    expect(event.delta_y).toBe(-40);
  });
});

describe('parseDesktopInbound', () => {
  it('parses frames, errors and action results; drops garbage', () => {
    expect(
      parseDesktopInbound(
        JSON.stringify({ type: 'frame', data: '/9j/4AAQ', width: 800, height: 600 }),
      ),
    ).toEqual({
      type: 'frame',
      data: '/9j/4AAQ',
      width: 800,
      height: 600,
    });
    expect(
      parseDesktopInbound({
        type: 'error',
        code: 'DESKTOP_SESSION_LIMIT',
        message: 'limit',
        details: { limit: 3 },
      }),
    ).toEqual({
      type: 'error',
      code: 'DESKTOP_SESSION_LIMIT',
      message: 'limit',
      details: { limit: 3 },
    });
    expect(parseDesktopInbound({ type: 'action_result', action: 'terminal', ok: true })).toEqual({
      type: 'action_result',
      action: 'terminal',
      ok: true,
    });
    expect(parseDesktopInbound('{')).toBeNull();
    expect(parseDesktopInbound({ type: 'frame' })).toBeNull();
    expect(parseDesktopInbound({ type: 'frame', data: 'abc', width: 0, height: 10 })).toBeNull();
    expect(parseDesktopInbound({ type: 'pong' })).toBeNull();
  });
});

describe('desktopFrameDataUri', () => {
  it('prefixes the JPEG base64 payload', () => {
    expect(desktopFrameDataUri('abc')).toBe('data:image/jpeg;base64,abc');
  });
});

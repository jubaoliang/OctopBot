/**
 * Map a touch in a letterboxed (aspect-fit) viewport onto the remote
 * desktop's pixel coordinates. Pure geometry — used by the viewer and tests.
 */

export interface Size {
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface ViewTransform {
  scale: number;
  translateX: number;
  translateY: number;
}

export const FIT: ViewTransform = { scale: 1, translateX: 0, translateY: 0 };
const MAX_SCALE = 4;

function clamp(value: number, min: number, max: number): number {
  'worklet';
  return Math.max(min, Math.min(max, value));
}

/**
 * The rectangle where the remote frame is drawn inside `view`, when the
 * frame is shown with aspect-fit (contain) and no zoom.
 */
export function fittedFrameRect(view: Size, frame: Size): Point & Size {
  'worklet';
  if (view.width <= 0 || view.height <= 0 || frame.width <= 0 || frame.height <= 0) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }
  const viewRatio = view.width / view.height;
  const frameRatio = frame.width / frame.height;
  if (viewRatio > frameRatio) {
    const height = view.height;
    const width = height * frameRatio;
    return { x: (view.width - width) / 2, y: 0, width, height };
  }
  const width = view.width;
  const height = width / frameRatio;
  return { x: 0, y: (view.height - height) / 2, width, height };
}

/** Only pan axes where the picture, not its letterbox, exceeds the viewport. */
export function constrainView(view: Size, frame: Size, transform: ViewTransform): ViewTransform {
  'worklet';
  const fitted = fittedFrameRect(view, frame);
  if (!fitted.width || !fitted.height || transform.scale <= 1) {
    return FIT;
  }
  const scale = Math.min(transform.scale, MAX_SCALE);
  const dx = Math.max(0, (fitted.width * scale - view.width) / 2);
  const dy = Math.max(0, (fitted.height * scale - view.height) / 2);
  return {
    scale,
    translateX: dx ? clamp(transform.translateX, -dx, dx) : 0,
    translateY: dy ? clamp(transform.translateY, -dy, dy) : 0,
  };
}

/** Keep the point between the fingers under their moving midpoint. */
export function pinchView(
  view: Size,
  frame: Size,
  start: ViewTransform,
  origin: Point,
  focal: Point,
  factor: number,
): ViewTransform {
  'worklet';
  const scale = clamp(start.scale * factor, 1, MAX_SCALE);
  const ratio = scale / start.scale;
  const cx = view.width / 2;
  const cy = view.height / 2;
  return constrainView(view, frame, {
    scale,
    translateX: focal.x - cx - (origin.x - cx - start.translateX) * ratio,
    translateY: focal.y - cy - (origin.y - cy - start.translateY) * ratio,
  });
}

function pictureRect(view: Size, frame: Size, transform: ViewTransform): Point & Size {
  'worklet';
  const fitted = fittedFrameRect(view, frame);
  const width = fitted.width * transform.scale;
  const height = fitted.height * transform.scale;
  return {
    x: (view.width - width) / 2 + transform.translateX,
    y: (view.height - height) / 2 + transform.translateY,
    width,
    height,
  };
}

/** Clamp an existing drag or trackpad cursor to the visible part of the picture. */
export function visiblePoint(
  point: Point,
  view: Size,
  frame: Size,
  transform: ViewTransform,
): Point {
  'worklet';
  const rect = pictureRect(view, frame, transform);
  return {
    x: clamp(point.x, Math.max(0, rect.x), Math.min(view.width, rect.x + rect.width)),
    y: clamp(point.y, Math.max(0, rect.y), Math.min(view.height, rect.y + rect.height)),
  };
}

/**
 * Convert a view-local touch into remote desktop coordinates, accounting for
 * aspect-fit letterboxing and a uniform zoom + pan of the fitted frame.
 * Returns null when the touch misses the picture.
 */
export function viewPointToDesktop(
  touch: Point,
  view: Size,
  frame: Size,
  transform: ViewTransform,
): Point | null {
  'worklet';
  const rect = pictureRect(view, frame, transform);
  if (
    rect.width <= 0 ||
    rect.height <= 0 ||
    touch.x < rect.x ||
    touch.y < rect.y ||
    touch.x > rect.x + rect.width ||
    touch.y > rect.y + rect.height
  ) {
    return null;
  }
  return {
    x: Math.min(frame.width - 1, ((touch.x - rect.x) / rect.width) * frame.width),
    y: Math.min(frame.height - 1, ((touch.y - rect.y) / rect.height) * frame.height),
  };
}

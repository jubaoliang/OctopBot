import {
  constrainView,
  FIT,
  fittedFrameRect,
  pinchView,
  viewPointToDesktop,
  visiblePoint,
} from '../viewport';

describe('fittedFrameRect', () => {
  it('letterboxes a wide frame in a tall view and pillarboxes a tall frame', () => {
    expect(fittedFrameRect({ width: 100, height: 200 }, { width: 200, height: 100 })).toEqual({
      x: 0,
      y: 75,
      width: 100,
      height: 50,
    });
    expect(fittedFrameRect({ width: 200, height: 100 }, { width: 100, height: 200 })).toEqual({
      x: 75,
      y: 0,
      width: 50,
      height: 100,
    });
  });
});

describe('viewPointToDesktop', () => {
  it('maps the centre of a fitted frame to the desktop centre at identity transform', () => {
    const view = { width: 200, height: 100 };
    const frame = { width: 1920, height: 1080 };
    const fitted = fittedFrameRect(view, frame);
    const point = viewPointToDesktop(
      { x: fitted.x + fitted.width / 2, y: fitted.y + fitted.height / 2 },
      view,
      frame,
      { scale: 1, translateX: 0, translateY: 0 },
    );
    expect(point).not.toBeNull();
    expect(point!.x).toBeCloseTo(960, 0);
    expect(point!.y).toBeCloseTo(540, 0);
  });

  it('returns null for a touch in the letterbox', () => {
    expect(
      viewPointToDesktop(
        { x: 10, y: 10 },
        { width: 100, height: 200 },
        { width: 200, height: 100 },
        { scale: 1, translateX: 0, translateY: 0 },
      ),
    ).toBeNull();
  });
});

describe('touching a zoomed desktop', () => {
  const view = { width: 300, height: 300 };
  const frame = { width: 1200, height: 600 };

  it('tracks an off-centre pinch, including movement of the fingers while already zoomed', () => {
    const start = { scale: 2, translateX: 30, translateY: 0 };
    const next = pinchView(view, frame, start, { x: 120, y: 180 }, { x: 140, y: 170 }, 1.5);
    expect(next).toEqual({ scale: 3, translateX: 80, translateY: -25 });
    expect(viewPointToDesktop({ x: 140, y: 170 }, view, frame, next)).toEqual({ x: 480, y: 360 });
  });

  it('keeps the short axis centred and rechecks the other axis when the viewport changes', () => {
    const pan = constrainView(view, frame, { scale: 2, translateX: 800, translateY: -800 });
    expect(pan).toEqual({ scale: 2, translateX: 150, translateY: 0 });
    expect(constrainView({ width: 300, height: 100 }, frame, pan)).toEqual({
      scale: 2,
      translateX: 50,
      translateY: 0,
    });
    expect(constrainView({ width: 0, height: 0 }, frame, pan)).toEqual(FIT);
  });

  it('caps zoom before applying focal compensation and re-centres at fit', () => {
    const focal = { x: 100, y: 150 };
    const zoom = pinchView(view, frame, FIT, focal, focal, 10);
    expect(zoom).toEqual({ scale: 4, translateX: 150, translateY: 0 });
    expect(pinchView(view, frame, zoom, focal, focal, 0.2)).toEqual(FIT);
  });

  it('ignores a tap in the bars but can release a drag at the last real pixel', () => {
    const outside = { x: 350, y: 280 };
    expect(viewPointToDesktop(outside, view, frame, FIT)).toBeNull();
    const edge = visiblePoint(outside, view, frame, FIT);
    expect(edge).toEqual({ x: 300, y: 225 });
    expect(viewPointToDesktop(edge, view, frame, FIT)).toEqual({ x: 1199, y: 599 });
  });

  it('constrains a mouse to the visible slice, including pillarboxing', () => {
    const portrait = { width: 600, height: 1200 };
    const zoom = { scale: 1.5, translateX: 0, translateY: 75 };
    const point = visiblePoint({ x: 0, y: 500 }, view, portrait, zoom);
    expect(point).toEqual({ x: 37.5, y: 300 });
    expect(viewPointToDesktop(point, view, portrait, zoom)).toEqual({ x: 0, y: 800 });
  });
});

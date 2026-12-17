import { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { MousePointer2, Scan } from 'lucide-react-native';

import { PressableScale } from '@/components/PressableScale';
import {
  buildPointerEvent,
  type DesktopOutbound,
  type DesktopPointerType,
} from '@/core/desktop/messages';
import {
  constrainView,
  FIT,
  pinchView,
  visiblePoint,
  viewPointToDesktop,
  type Point,
  type Size,
} from '@/core/desktop/viewport';
import { useI18n } from '@/i18n/I18nProvider';
import { haptics } from '@/platform/haptics';
import { RemoteImage } from '@/platform/remote-image';
import { layout, spacing, typeScale, useTokens } from '@/theme';

const DRAG_THRESHOLD = 8;
// The host processes input serially. Follow the finger at display rate but
// don't queue a network message for every touch sample.
const MOVE_INTERVAL_MS = 1000 / 30;

export interface DesktopPicture extends Size {
  uri: string;
}

interface DesktopViewportProps {
  picture: DesktopPicture;
  mouseMode: boolean;
  send: (event: DesktopOutbound) => boolean;
}

/**
 * The gesture plane never transforms. Hit testing, the cursor and the JPEG
 * all read the same view transform on the UI thread, even mid-pinch.
 */
export function DesktopViewport({ picture, mouseMode, send }: DesktopViewportProps) {
  const tokens = useTokens();
  const { t: strings } = useI18n();
  const t = strings.remoteDesktop;
  // Never capture the JPEG in a worklet or rebuild gestures on every frame.
  const { width, height } = picture;
  const frame = useMemo(() => ({ width, height }), [width, height]);
  const view = useSharedValue<Size>({ width: 0, height: 0 });
  const camera = useSharedValue(FIT);
  const startCamera = useSharedValue(FIT);
  const origin = useSharedValue({ x: 0, y: 0 });
  const mode = useSharedValue<'idle' | 'pan' | 'drag' | 'mouse'>('idle');
  const mouse = useSharedValue<Point | null>(null);
  const move = useSharedValue<Point | null>(null);
  const lastMoveAt = useSharedValue(0);
  const mouseModeSV = useSharedValue(mouseMode ? 1 : 0);
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    mouseModeSV.set(mouseMode ? 1 : 0);
    if (mouseMode) {
      // Park the cursor on the picture so the first tap is not a letterbox miss.
      const bounds = view.get();
      mouse.set(
        visiblePoint({ x: bounds.width / 2, y: bounds.height / 2 }, bounds, frame, camera.get()),
      );
    } else {
      mouse.set(null);
    }
  }, [camera, frame, mouse, mouseMode, mouseModeSV, view]);

  const cursor = useDerivedValue(() => {
    const bounds = view.get();
    const point = mouse.get() ?? { x: bounds.width / 2, y: bounds.height / 2 };
    return visiblePoint(point, bounds, frame, camera.get());
  });

  const pointer = useCallback(
    (type: DesktopPointerType, point: Point, button?: string) => {
      const size = {
        canvasWidth: width,
        canvasHeight: height,
        screenWidth: width,
        screenHeight: height,
      };
      if (send(buildPointerEvent(type, point, size, { button })) && button === 'right') {
        haptics.selection();
      }
    },
    [height, send, width],
  );
  const scrollBy = useCallback(
    (point: Point, deltaX: number, deltaY: number) => {
      const size = {
        canvasWidth: width,
        canvasHeight: height,
        screenWidth: width,
        screenHeight: height,
      };
      send(buildPointerEvent('scroll', point, size, { deltaX, deltaY }));
    },
    [height, send, width],
  );

  useAnimatedReaction(
    () => camera.get().scale > 1,
    (active, previous) => {
      if (active !== previous) {
        scheduleOnRN(setZoomed, active);
      }
    },
  );
  useAnimatedReaction(
    () => move.get(),
    point => {
      const now = Date.now();
      if (point && now - lastMoveAt.get() >= MOVE_INTERVAL_MS) {
        lastMoveAt.set(now);
        scheduleOnRN(pointer, 'mousemove', point);
      }
    },
  );

  const gestures = useMemo(() => {
    const click = (
      x: number,
      y: number,
      type: 'click' | 'dblclick',
      button: 'left' | 'right' = 'left',
    ) => {
      'worklet';
      const target = mouseModeSV.get() === 1 ? cursor.get() : { x, y };
      const pixel = viewPointToDesktop(target, view.get(), frame, camera.get());
      if (pixel) {
        scheduleOnRN(pointer, type, pixel, button);
      }
    };
    const singleTap = Gesture.Tap()
      .maxDistance(DRAG_THRESHOLD)
      .onTouchesDown((event, state) => {
        'worklet';
        if (event.numberOfTouches > 1) {
          state.fail();
        }
      })
      .onStart(event => {
        'worklet';
        click(event.x, event.y, 'click');
      });
    const doubleTap = Gesture.Tap()
      .numberOfTaps(2)
      .maxDistance(DRAG_THRESHOLD)
      .onTouchesDown((event, state) => {
        'worklet';
        if (event.numberOfTouches > 1) {
          state.fail();
        }
      })
      .onStart(event => {
        'worklet';
        click(event.x, event.y, 'dblclick');
      });
    const hold = Gesture.LongPress()
      .numberOfPointers(1)
      .maxDistance(DRAG_THRESHOLD)
      .onStart(event => {
        'worklet';
        click(event.x, event.y, 'click', 'right');
      });

    const finishMove = () => {
      'worklet';
      // Finalize also runs on interruption. Always balance a remote press,
      // even if a second finger arrived or the drag ended in the letterbox.
      const last = move.get();
      if (last) {
        scheduleOnRN(pointer, mode.get() === 'drag' ? 'mouseup' : 'mousemove', last);
      }
      move.set(null);
      mode.set('idle');
    };
    const pan = Gesture.Pan()
      .minDistance(DRAG_THRESHOLD)
      .maxPointers(1)
      .onBegin(event => {
        'worklet';
        origin.set({ x: event.x, y: event.y });
        startCamera.set(camera.get());
      })
      .onStart(() => {
        'worklet';
        if (mouseModeSV.get() === 1) {
          mode.set('mouse');
        } else if (camera.get().scale > 1) {
          mode.set('pan');
        } else {
          const pixel = viewPointToDesktop(origin.get(), view.get(), frame, camera.get());
          if (pixel) {
            mode.set('drag');
            move.set(pixel);
            scheduleOnRN(pointer, 'mousedown', pixel);
          }
        }
      })
      .onChange(event => {
        'worklet';
        if (mode.get() === 'idle' || event.numberOfPointers !== 1) {
          return;
        }
        const bounds = view.get();
        if (mode.get() === 'pan') {
          const start = startCamera.get();
          camera.set(
            constrainView(bounds, frame, {
              scale: start.scale,
              translateX: start.translateX + event.translationX,
              translateY: start.translateY + event.translationY,
            }),
          );
          return;
        }
        const target =
          mode.get() === 'mouse'
            ? { x: cursor.get().x + event.changeX, y: cursor.get().y + event.changeY }
            : { x: event.x, y: event.y };
        const point = visiblePoint(target, bounds, frame, camera.get());
        if (mode.get() === 'mouse') {
          mouse.set(point);
        }
        const pixel = viewPointToDesktop(point, bounds, frame, camera.get());
        if (pixel) {
          move.set(pixel);
        }
      })
      .onFinalize(finishMove);

    // Two fingers that travel together scroll the host. Pinch still owns
    // scale changes; both can run because scroll only forwards deltas.
    const scroll = Gesture.Pan()
      .minPointers(2)
      .maxPointers(2)
      .minDistance(DRAG_THRESHOLD)
      .onChange(event => {
        'worklet';
        const target = mouseModeSV.get() === 1 ? cursor.get() : { x: event.x, y: event.y };
        const pixel = viewPointToDesktop(target, view.get(), frame, camera.get());
        if (!pixel) {
          return;
        }
        scheduleOnRN(scrollBy, pixel, event.changeX, event.changeY);
      });

    const pinch = Gesture.Pinch()
      .onStart(event => {
        'worklet';
        finishMove();
        origin.set({ x: event.focalX, y: event.focalY });
        startCamera.set(camera.get());
      })
      .onUpdate(event => {
        'worklet';
        camera.set(
          pinchView(
            view.get(),
            frame,
            startCamera.get(),
            origin.get(),
            { x: event.focalX, y: event.focalY },
            event.scale,
          ),
        );
      });
    return Gesture.Simultaneous(
      pinch,
      scroll,
      Gesture.Race(pan, hold, Gesture.Exclusive(doubleTap, singleTap)),
    );
  }, [
    camera,
    cursor,
    frame,
    mode,
    mouse,
    mouseModeSV,
    move,
    origin,
    pointer,
    scrollBy,
    startCamera,
    view,
  ]);

  const imageStyle = useAnimatedStyle(() => {
    const { translateX, translateY, scale } = camera.get();
    return { transform: [{ translateX }, { translateY }, { scale }] };
  });
  const cursorStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: cursor.get().x }, { translateY: cursor.get().y }],
  }));

  return (
    <>
      <GestureDetector gesture={gestures}>
        <View
          testID="remote-desktop-viewport"
          collapsable={false}
          style={styles.viewport}
          onLayout={event => {
            const { width, height } = event.nativeEvent.layout;
            const size = { width, height };
            view.set(size);
            camera.set(constrainView(size, frame, camera.get()));
            if (mouseModeSV.get() === 1 && mouse.get() === null) {
              mouse.set(visiblePoint({ x: width / 2, y: height / 2 }, size, frame, camera.get()));
            }
          }}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={t.title}
          accessibilityHint={mouseMode ? t.mouseHint : t.lobbyHint}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={({ nativeEvent }) => {
            const start = camera.get();
            const step = nativeEvent.actionName === 'increment' ? 1 : -1;
            camera.set(constrainView(view.get(), frame, { ...start, scale: start.scale + step }));
          }}
        >
          <Animated.View style={[StyleSheet.absoluteFill, imageStyle]} pointerEvents="none">
            <RemoteImage
              uri={picture.uri}
              contentFit="contain"
              cachePolicy="none"
              allowDownscaling={!zoomed}
              style={StyleSheet.absoluteFill}
            />
          </Animated.View>
          {mouseMode ? (
            <Animated.View pointerEvents="none" style={[styles.cursor, cursorStyle]}>
              <MousePointer2 size={24} color={tokens.mediaControlInk} fill={tokens.mediaControl} />
            </Animated.View>
          ) : null}
        </View>
      </GestureDetector>
      {zoomed ? (
        <PressableScale
          testID="remote-desktop-fit"
          accessibilityRole="button"
          accessibilityLabel={t.fit}
          onPress={() => camera.set(FIT)}
          style={[styles.fit, { backgroundColor: tokens.mediaControlInk }]}
        >
          <Scan size={18} color={tokens.mediaControl} />
          <Text style={[styles.fitLabel, { color: tokens.mediaControl }]}>{t.fit}</Text>
        </PressableScale>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  viewport: { flex: 1, overflow: 'hidden' },
  // Align the arrow tip, not the centre of the glyph, with the host pixel.
  cursor: { position: 'absolute', left: -4, top: -4 },
  fit: {
    position: 'absolute',
    top: spacing.xs,
    right: spacing.md,
    maxWidth: '65%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderRadius: layout.hitTarget / 2,
    minHeight: layout.hitTarget,
    paddingHorizontal: spacing.lg,
  },
  fitLabel: { ...typeScale.footnote, fontWeight: '600', flexShrink: 1 },
});

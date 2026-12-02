import type { InstrumentState } from '../../../lib/instrument/state';
import { createDisplay, sizeAsciiCanvas, type DisplaySize } from './ascii-display';
import { createAsciiModel, stillPose, type DisplayMode } from './ascii-model';

const PARTIAL_VISIBILITY = 0.25;
const FRAME_TOLERANCE_MS = 0.75;

export function mountAscii(canvas: HTMLCanvasElement) {
  const doc = canvas.ownerDocument;
  const browser = doc.defaultView;
  if (!browser) return null;
  const view = browser;

  let context: CanvasRenderingContext2D | null;
  try {
    context = canvas.getContext('2d');
  } catch {
    return null;
  }
  if (!context) return null;
  const drawing = context;
  const styles = view.getComputedStyle(canvas);
  const ink = {
    blue: styles.getPropertyValue('--color-electric').trim() || '#205bff',
    ivory: styles.getPropertyValue('--color-ivory').trim() || '#f5f4ed',
    orange: styles.getPropertyValue('--color-cantaloupe').trim() || '#ff965c',
  };
  const motion = view.matchMedia('(prefers-reduced-motion: reduce)');
  const mobile = view.matchMedia('(max-width: 639px)');
  const model = createAsciiModel();

  let size: DisplaySize | null = null;
  let display: ReturnType<typeof createDisplay> = null;
  let displaySize: DisplaySize | null = null;
  let pending: number | null = null;
  let lastDraw: number | null = null;
  let nextDraw = 0;
  let intersection: number | null = null;
  let state: InstrumentState = 'idle';
  let mode: DisplayMode = 'ascii';
  let paused = true;
  let dirty = true;
  let disposed = false;
  let contextLost = false;
  let boundsWidth = 0;
  let boundsHeight = 0;

  function draw() {
    if (!size) return;
    if (displaySize !== size) {
      displaySize = size;
      display = createDisplay(drawing, size, ink);
      if (!display) delete canvas.dataset.asciiReady;
    }
    if (!display) return;
    display.draw(motion.matches ? stillPose(state) : model.pose, mode);
    if (!canvas.dataset.asciiReady) canvas.dataset.asciiReady = 'true';
    dirty = false;
  }

  function canDraw() {
    return !disposed && !contextLost && !doc.hidden && intersection !== 0 && size !== null;
  }

  function canAnimate() {
    return canDraw() && !paused && !motion.matches && (intersection ?? 0) > 0 && (display !== null || displaySize !== size);
  }

  function stop() {
    if (pending !== null) view.cancelAnimationFrame(pending);
    pending = null;
    lastDraw = null;
    nextDraw = 0;
  }

  function onFrame(time: number) {
    pending = null;
    if (!canAnimate() || !size) {
      stop();
      return;
    }

    if (lastDraw === null || time + FRAME_TOLERANCE_MS >= nextDraw) {
      const fps = (intersection ?? 0) < PARTIAL_VISIBILITY ? Math.min(12, size.fps) : size.fps;
      const interval = 1000 / fps;
      model.advance(lastDraw === null ? 0 : (time - lastDraw) / 1000);
      lastDraw = time;
      nextDraw = nextDraw ? Math.max(nextDraw + interval, time + interval * 0.5) : time + interval;
      draw();
    }
    if (canAnimate()) pending = view.requestAnimationFrame(onFrame);
  }

  function sync() {
    if (canAnimate()) {
      if (pending === null) pending = view.requestAnimationFrame(onFrame);
    } else {
      if (lastDraw !== null) model.releasePointer();
      stop();
      if (dirty && canDraw()) draw();
    }
  }

  function measure() {
    const { width, height } = canvas.getBoundingClientRect();
    boundsWidth = width;
    boundsHeight = height;
    const next = sizeAsciiCanvas(width, height, view.devicePixelRatio, mobile.matches || width < 400);
    if (size && next && size.columns === next.columns && size.rows === next.rows
      && size.tileWidth === next.tileWidth && size.tileHeight === next.tileHeight && size.fps === next.fps) return;
    size = next;
    dirty = true;
    sync();
  }

  function point(event: PointerEvent) {
    if (event.pointerType === 'touch' || !canAnimate() || !boundsWidth || !boundsHeight) return;
    model.point(2 * event.offsetX / boundsWidth - 1, 2 * event.offsetY / boundsHeight - 1);
  }

  function release() {
    model.releasePointer();
  }

  function onMotionChange() {
    dirty = true;
    sync();
  }

  function onContextLost() {
    contextLost = true;
    delete canvas.dataset.asciiReady;
    sync();
  }

  function onContextRestored() {
    contextLost = false;
    display = null;
    displaySize = null;
    dirty = true;
    sync();
  }

  const resize = typeof view.ResizeObserver === 'function' ? new view.ResizeObserver(measure) : null;
  const observer = typeof view.IntersectionObserver === 'function' ? new view.IntersectionObserver(([entry]) => {
    if (!entry) return;
    intersection = entry.isIntersecting ? entry.intersectionRatio : 0;
    sync();
  }, { threshold: [0, PARTIAL_VISIBILITY] }) : null;

  motion.addEventListener('change', onMotionChange);
  mobile.addEventListener('change', measure);
  doc.addEventListener('visibilitychange', sync);
  view.addEventListener('resize', measure);
  canvas.addEventListener('pointermove', point, { passive: true });
  canvas.addEventListener('pointerleave', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('contextlost', onContextLost);
  canvas.addEventListener('contextrestored', onContextRestored);
  resize?.observe(canvas);
  observer?.observe(canvas);
  measure();

  return {
    update(nextState: InstrumentState, nextMode: DisplayMode, isPaused: boolean) {
      state = nextState;
      mode = nextMode;
      paused = isPaused;
      model.setState(state, paused || observer === null);
      dirty = true;
      sync();
    },
    dispose() {
      disposed = true;
      stop();
      resize?.disconnect();
      observer?.disconnect();
      motion.removeEventListener('change', onMotionChange);
      mobile.removeEventListener('change', measure);
      doc.removeEventListener('visibilitychange', sync);
      view.removeEventListener('resize', measure);
      canvas.removeEventListener('pointermove', point);
      canvas.removeEventListener('pointerleave', release);
      canvas.removeEventListener('pointercancel', release);
      canvas.removeEventListener('contextlost', onContextLost);
      canvas.removeEventListener('contextrestored', onContextRestored);
      delete canvas.dataset.asciiReady;
      display = null;
      canvas.width = 1;
      canvas.height = 1;
    },
  };
}

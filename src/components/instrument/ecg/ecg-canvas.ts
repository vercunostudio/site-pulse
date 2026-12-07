import type { InstrumentState } from '../../../lib/instrument/state';
import { createEcgModel, SWEEP_SAMPLES, TRAIL_SAMPLES, type EcgModel } from './ecg-model';

const MAX_DPR = 2;
const MAX_PIXELS = 2_000_000;
const MAX_AXIS = 4_096;
const MOBILE_WIDTH = 640;
const NARROW_WIDTH = 360;
const PARTIAL_VISIBILITY = 0.25;

type CanvasSize = { width: number; height: number; pixelWidth: number; pixelHeight: number };
type Rgb = [number, number, number];

export function sizeEcgCanvas(width: number, height: number, dpr: number): CanvasSize | null {
  if (width <= 0 || height <= 0 || !Number.isFinite(width) || !Number.isFinite(height)) return null;

  const scale = Math.min(
    Number.isFinite(dpr) && dpr > 0 ? dpr : 1,
    MAX_DPR,
    Math.sqrt(MAX_PIXELS / (width * height)),
  );
  const pixelWidth = Math.max(1, Math.min(MAX_AXIS, Math.floor(width * scale)));
  const pixelHeight = Math.max(1, Math.min(MAX_AXIS, Math.floor(height * scale), Math.floor(MAX_PIXELS / pixelWidth)));
  return { width, height, pixelWidth, pixelHeight };
}

function rgbToken(styles: CSSStyleDeclaration, name: string, fallback: Rgb): Rgb {
  const value = styles.getPropertyValue(name).trim();
  if (!/^#[\da-f]{6}$/i.test(value)) return fallback;

  return [
    Number.parseInt(value.slice(1, 3), 16),
    Number.parseInt(value.slice(3, 5), 16),
    Number.parseInt(value.slice(5, 7), 16),
  ];
}

function rgba([red, green, blue]: Rgb, opacity: number): string {
  return 'rgba(' + red + ', ' + green + ', ' + blue + ', ' + opacity + ')';
}

function mixRgb(from: Rgb, to: Rgb, weight: number): Rgb {
  return [
    Math.round(from[0] + (to[0] - from[0]) * weight),
    Math.round(from[1] + (to[1] - from[1]) * weight),
    Math.round(from[2] + (to[2] - from[2]) * weight),
  ];
}

function paintEcg(
  context: CanvasRenderingContext2D,
  { width, height }: CanvasSize,
  model: EcgModel,
  blue: Rgb,
  orange: Rgb,
  ivory: Rgb,
) {
  const baseline = height * (width < NARROW_WIDTH ? 0.78 : width < MOBILE_WIDTH ? 0.70 : 0.67);
  const amplitude = Math.min(height * 0.22, width * 0.18, 112);
  const pixelsPerSample = width / SWEEP_SAMPLES;
  const tailWidth = TRAIL_SAMPLES * pixelsPerSample;
  const headSample = model.headSample;
  const firstSample = headSample - TRAIL_SAMPLES;
  const sweepStart = headSample - headSample % SWEEP_SAMPLES;
  const intensity = model.brightness;
  const headColor = mixRgb(mixRgb(blue, ivory, 0.28), orange, model.orange * 0.92);

  context.clearRect(0, 0, width, height);

  function strokeSpan(first: number, last: number, origin: number) {
    if (first >= last) return;

    const headX = (headSample - origin) * pixelsPerSample;
    const gradient = context.createLinearGradient(headX - tailWidth, 0, headX, 0);
    gradient.addColorStop(0, rgba(blue, 0));
    gradient.addColorStop(0.34, rgba(blue, 0.52 * intensity));
    gradient.addColorStop(0.78, rgba(blue, 0.88 * intensity));
    gradient.addColorStop(1, rgba(headColor, Math.min(1, intensity)));

    context.beginPath();
    context.moveTo((first - origin) * pixelsPerSample, baseline - model.valueAt(first) * amplitude);
    for (let index = first + 1; index <= last; index++) {
      context.lineTo((index - origin) * pixelsPerSample, baseline - model.valueAt(index) * amplitude);
    }

    context.strokeStyle = gradient;
    context.globalAlpha = 0.24;
    context.lineWidth = 3.75;
    context.stroke();
    context.globalAlpha = 1;
    context.lineWidth = 1.45;
    context.stroke();
  }

  // Keep the previous sweep tail on the right while the head restarts on the left.
  if (firstSample < sweepStart) strokeSpan(firstSample, sweepStart - 1, sweepStart - SWEEP_SAMPLES);
  strokeSpan(Math.max(firstSample, sweepStart), headSample, sweepStart);

  context.beginPath();
  context.arc(
    (headSample - sweepStart) * pixelsPerSample,
    baseline - model.valueAt(headSample) * amplitude,
    1.65,
    0,
    Math.PI * 2,
  );
  context.fillStyle = rgba(headColor, Math.min(1, intensity));
  context.fill();
}

export function mountEcg(canvas: HTMLCanvasElement) {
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
  const blue = rgbToken(styles, '--color-electric', [32, 91, 255]);
  const orange = rgbToken(styles, '--color-cantaloupe', [255, 150, 92]);
  const ivory = rgbToken(styles, '--color-ivory', [245, 244, 237]);
  const model = createEcgModel();
  const motion = view.matchMedia('(prefers-reduced-motion: reduce)');

  let size: CanvasSize | null = null;
  let drawnSize: CanvasSize | null = null;
  let pendingFrame: number | null = null;
  let lastFrame: number | null = null;
  let lastCallback: number | null = null;
  let refreshInterval = 0;
  let frameInterval = 0;
  let nextFrameAt = 0;
  let intersection: number | null = null;
  let paused = true;
  let disposed = false;

  function draw(bounds: CanvasSize) {
    if (drawnSize !== bounds) {
      if (canvas.width !== bounds.pixelWidth) canvas.width = bounds.pixelWidth;
      if (canvas.height !== bounds.pixelHeight) canvas.height = bounds.pixelHeight;
      drawing.setTransform(bounds.pixelWidth / bounds.width, 0, 0, bounds.pixelHeight / bounds.height, 0, 0);
      drawing.lineJoin = 'round';
      drawing.lineCap = 'round';
      drawnSize = bounds;
    }
    paintEcg(drawing, bounds, model, blue, orange, ivory);
    if (!canvas.dataset.ecgReady) canvas.dataset.ecgReady = 'true';
  }

  function canAnimate() {
    return !disposed && !paused && !motion.matches && !doc.hidden && (intersection ?? 0) > 0;
  }

  function onFrame(time: number) {
    pendingFrame = null;
    if (!size || !canAnimate()) {
      stop();
      return;
    }

    const interval = 1000 / (size.width < MOBILE_WIDTH || (intersection ?? 0) < PARTIAL_VISIBILITY ? 30 : 60);
    if (frameInterval !== interval) {
      nextFrameAt = lastFrame === null ? time : lastFrame + interval;
      frameInterval = interval;
    }

    const callbackGap = lastCallback === null ? 0 : time - lastCallback;
    lastCallback = time;
    // A gap past 1.5 refreshes rounds to at least two. Limit its influence
    // on the estimate so isolated stalls do not resemble a slower display.
    const refreshLimit = refreshInterval === 0 ? interval : 1.5 * refreshInterval;
    const missedRefresh = callbackGap > refreshLimit;
    if (callbackGap > 0) {
      const sample = Math.min(callbackGap, refreshLimit);
      refreshInterval += refreshInterval === 0 ? sample : (sample - refreshInterval) / 8;
    }

    // Use the midpoint to the predicted next refresh. Keeping the deadline
    // grid lets fractional cadences alternate between whole refresh intervals.
    const halfRefresh = Math.min(refreshInterval, callbackGap, interval) / 2;
    if (time + halfRefresh >= nextFrameAt) {
      model.advance(lastFrame === null ? 0 : (time - lastFrame) / 1000);
      lastFrame = time;
      const lateness = time - nextFrameAt;
      // After a late draw with a missed refresh, drop the old deadline so the
      // following draw has a full interval on the new grid.
      const rebase = lateness >= interval || (missedRefresh && lateness > 0);
      nextFrameAt = (rebase ? time : nextFrameAt) + interval;
      draw(size);
    }

    pendingFrame = view.requestAnimationFrame(onFrame);
  }

  function stop() {
    if (pendingFrame !== null) view.cancelAnimationFrame(pendingFrame);
    pendingFrame = null;
    lastFrame = null;
    lastCallback = null;
    refreshInterval = 0;
    frameInterval = 0;
  }

  function sync() {
    if (disposed) return;
    if (!size || !canAnimate()) stop();
    else if (pendingFrame === null) pendingFrame = view.requestAnimationFrame(onFrame);

    // If paused or reduced, a resize repaints one snapshot without advancing time.
    if (size && drawnSize !== size && !doc.hidden && intersection !== 0) draw(size);
  }

  function updateSize() {
    const { width, height } = canvas.getBoundingClientRect();
    const next = sizeEcgCanvas(width, height, view.devicePixelRatio);
    if (size && next && size.width === next.width && size.height === next.height
      && size.pixelWidth === next.pixelWidth && size.pixelHeight === next.pixelHeight) return;

    size = next;
    sync();
  }

  const resize = typeof view.ResizeObserver === 'function' ? new view.ResizeObserver(updateSize) : null;
  const observer = typeof view.IntersectionObserver === 'function' ? new view.IntersectionObserver(([entry]) => {
    if (!entry) return;
    intersection = entry.isIntersecting ? entry.intersectionRatio : 0;
    sync();
  }, { threshold: [0, PARTIAL_VISIBILITY] }) : null;

  updateSize();
  resize?.observe(canvas);
  observer?.observe(canvas);
  motion.addEventListener('change', sync);
  doc.addEventListener('visibilitychange', sync);
  view.addEventListener('resize', updateSize);

  return {
    update(state: InstrumentState, isPaused: boolean) {
      model.setState(state);
      paused = isPaused;
      sync();
    },
    dispose() {
      disposed = true;
      stop();
      observer?.disconnect();
      resize?.disconnect();
      motion.removeEventListener('change', sync);
      doc.removeEventListener('visibilitychange', sync);
      view.removeEventListener('resize', updateSize);
      delete canvas.dataset.ecgReady;
      // Release the backing store even if React has not removed the node yet.
      canvas.width = 1;
      canvas.height = 1;
    },
  };
}

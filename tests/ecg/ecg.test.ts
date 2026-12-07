import assert from 'node:assert/strict';
import { test } from 'node:test';

import { mountEcg, sizeEcgCanvas } from '../../src/components/instrument/ecg/ecg-canvas';
import { createEcgModel, sampleWaveform, SWEEP_SAMPLES } from '../../src/components/instrument/ecg/ecg-model';
import type { InstrumentState } from '../../src/lib/instrument/state';

function advance(model: ReturnType<typeof createEcgModel>, seconds: number, hz = 60) {
  for (let frame = 0; frame < Math.round(seconds * hz); frame++) model.advance(1 / hz);
}

test('waveform has a low P, downward Q, sharp R, downward S and broad T', () => {
  assert.ok(sampleWaveform(0.17) > 0.13);
  assert.ok(sampleWaveform(0.37) < -0.13);
  assert.ok(sampleWaveform(0.413) > 0.95);
  assert.ok(sampleWaveform(0.464) < -0.29);
  assert.ok(sampleWaveform(0.62) > 0.18 && sampleWaveform(0.75) > 0.18);
  assert.ok(Math.abs(sampleWaveform(0.98)) < 0.01);
});

test('integrates the same motion at 30, 60 and 120 Hz', () => {
  const models = [30, 60, 120].map((hz) => {
    const model = createEcgModel();
    model.setState('running');
    advance(model, 2, hz);
    return model;
  });

  for (const model of models.slice(1)) {
    assert.equal(model.headSample, models[0].headSample);
    assert.equal(model.phase, models[0].phase);
    assert.equal(model.valueAt(model.headSample), models[0].valueAt(models[0].headSample));
  }
});

test('blends the five cadence profiles without resetting phase or sweep', () => {
  const model = createEcgModel();
  assert.equal(model.secondsPerBeat, 1.10);
  const states: Array<[InstrumentState, number]> = [
    ['input-focus', 1.00], ['running', 0.78], ['success', 0.92], ['error', 1.25], ['idle', 1.10],
  ];

  for (const [state, expected] of states) {
    const head = model.headSample;
    const phase = model.phase;
    const cadence: number = model.secondsPerBeat;
    model.setState(state);
    assert.equal(model.headSample, head);
    assert.equal(model.phase, phase);
    assert.equal(model.secondsPerBeat, cadence);
    model.advance(1 / 240);
    assert.ok(Math.abs(model.secondsPerBeat - cadence) < Math.abs(expected - cadence));
    advance(model, 0.3);
    assert.ok(Math.abs(model.secondsPerBeat - expected) < 0.008);
  }
});

test('success settles to idle and error warms only the leading accent', () => {
  const model = createEcgModel();
  model.setState('success');
  advance(model, 0.4);
  assert.ok(model.brightness > 1.12);
  advance(model, 0.9);
  assert.ok(Math.abs(model.secondsPerBeat - 1.10) < 0.003);
  assert.ok(Math.abs(model.brightness - 0.76) < 0.003);

  model.setState('error');
  advance(model, 0.3);
  assert.ok(model.orange > 0.9);
  advance(model, 1.2);
  assert.ok(model.orange < 0.04);
  assert.ok(Math.abs(model.secondsPerBeat - 1.25) < 0.003);

  model.setState('error');
  advance(model, 0.4);
  assert.ok(model.orange < 0.01);
});

test('keeps bounded history and work after a prolonged frame stall', () => {
  const model = createEcgModel();
  const originalHead = model.headSample;
  model.advance(15);
  assert.equal(model.headSample - originalHead, 60);
  advance(model, 20);
  assert.ok(model.headSample > 4 * SWEEP_SAMPLES);
  assert.ok(Number.isFinite(model.valueAt(model.headSample - 288)));
});

test('caps DPR and backing area at desktop, tablet, mobile and 320 px', () => {
  assert.deepEqual(sizeEcgCanvas(320, 480, 3), {
    width: 320, height: 480, pixelWidth: 640, pixelHeight: 960,
  });
  for (const [width, height] of [[1440, 900], [834, 1112], [390, 844], [8000, 0.3], [0.3, 8000]]) {
    const size = sizeEcgCanvas(width, height, 3);
    assert.ok(size);
    assert.ok(size.pixelWidth * size.pixelHeight <= 2_000_000);
    assert.ok(size.pixelWidth <= 4096 && size.pixelHeight <= 4096);
  }
  assert.equal(sizeEcgCanvas(0, 430, 2), null);
  assert.equal(sizeEcgCanvas(Infinity, 430, 2), null);
});

function fixture({ reduced = false, canvasAvailable = true } = {}) {
  const queue = new Map<number, FrameRequestCallback>();
  let bounds = { width: 1440, height: 750 };
  let id = 0;
  let now = 0;
  let resizeCallback: (() => void) | undefined;
  let intersectionCallback: ((entries: Array<{isIntersecting: boolean; intersectionRatio: number}>) => void) | undefined;
  let disconnects = 0;
  const heads: Array<[number, number]> = [];
  const drawTimes: number[] = [];
  const strokes: number[][] = [];
  let path: number[] = [];

  const context = {
    setTransform() {},
    clearRect() {},
    createLinearGradient() { return { addColorStop() {} }; },
    beginPath() { path = []; },
    moveTo(x: number) { path.push(x); },
    lineTo(x: number) { path.push(x); },
    arc(x: number, y: number) {
      heads.push([x, y]);
      drawTimes.push(now);
    },
    stroke() { strokes.push([...path]); },
    fill() {},
  };
  const motion = Object.assign(new EventTarget(), { matches: reduced });
  const view = Object.assign(new EventTarget(), {
    devicePixelRatio: 3,
    matchMedia: () => motion,
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    requestAnimationFrame(callback: FrameRequestCallback) {
      queue.set(++id, callback);
      return id;
    },
    cancelAnimationFrame(frameId: number) { queue.delete(frameId); },
    ResizeObserver: class {
      constructor(callback: () => void) { resizeCallback = callback; }
      observe() {}
      disconnect() { disconnects++; }
    },
    IntersectionObserver: class {
      constructor(callback: typeof intersectionCallback) { intersectionCallback = callback; }
      observe() {}
      disconnect() { disconnects++; }
    },
  });
  const doc = Object.assign(new EventTarget(), { hidden: false, defaultView: view });
  const canvas = {
    ownerDocument: doc,
    width: 300,
    height: 150,
    dataset: {} as DOMStringMap,
    getContext: () => canvasAvailable ? context : null,
    getBoundingClientRect: () => bounds,
  };
  const renderer = mountEcg(canvas as unknown as HTMLCanvasElement);

  function frameAt(time: number) {
    now = time;
    const callbacks = [...queue.values()];
    queue.clear();
    for (const callback of callbacks) callback(now);
  }

  return {
    renderer, canvas, heads, drawTimes, strokes, frameAt,
    get queued() { return queue.size; },
    get disconnects() { return disconnects; },
    intersect(ratio: number) {
      intersectionCallback?.([{ isIntersecting: ratio > 0, intersectionRatio: ratio }]);
    },
    resize(width: number, height: number) {
      bounds = { width, height };
      resizeCallback?.();
    },
    hide(hidden: boolean) {
      doc.hidden = hidden;
      doc.dispatchEvent(new Event('visibilitychange'));
    },
    reduce(matches: boolean) {
      motion.matches = matches;
      motion.dispatchEvent(new Event('change'));
    },
    frames(count: number, interval = 1000 / 120) {
      for (let frame = 0; frame < count; frame++) frameAt(now + interval);
    },
  };
}

test('frame scheduler caps drawing on desktop, mobile and a partly visible hero', () => {
  const view = fixture();
  const renderer = view.renderer!;
  renderer.update('idle', false);
  view.intersect(1);
  assert.equal(view.queued, 1);

  let initial = view.heads.length;
  view.frames(120);
  assert.equal(view.heads.length - initial, 60);

  view.resize(390, 520);
  assert.equal(view.canvas.width, 780);
  assert.equal(view.canvas.height, 1040);
  initial = view.heads.length;
  view.frames(120);
  assert.ok(Math.abs(view.heads.length - initial - 30) <= 1);

  view.resize(1440, 750);
  view.intersect(0.1);
  initial = view.heads.length;
  view.frames(120);
  assert.ok(Math.abs(view.heads.length - initial - 30) <= 1);
  renderer.dispose();
});

for (const refreshHz of [60, 90, 120, 144]) {
  for (const fps of [60, 30]) {
    test(`paces ${fps} FPS on a stable ${refreshHz} Hz display within refresh quantization`, () => {
      const view = fixture();
      if (fps === 30) view.resize(390, 520);
      const renderer = view.renderer!;
      renderer.update('idle', false);
      view.intersect(1);

      const start = view.drawTimes.length;
      for (let tick = 0; tick < refreshHz * 2; tick++) view.frameAt(tick * 1000 / refreshHz);
      const draws = view.drawTimes.slice(start);
      assert.equal(draws.length, fps * 2);

      const refreshesPerDraw = refreshHz / fps;
      const minimum = Math.floor(refreshesPerDraw);
      const maximum = Math.ceil(refreshesPerDraw);
      for (let index = 1; index < draws.length; index++) {
        const refreshes = Math.round((draws[index] - draws[index - 1]) * refreshHz / 1000);
        assert.ok(refreshes >= minimum && refreshes <= maximum, `unexpected gap of ${refreshes} refreshes`);
      }
      renderer.dispose();
    });
  }
}

test('120 Hz timestamp jitter does not introduce three-refresh gaps and one-refresh catch-ups', () => {
  const view = fixture();
  view.renderer!.update('idle', false);
  view.intersect(1);
  // At tick 2 the old deadline is missed by 0.9 ms, just beyond its 0.75 ms tolerance.
  const jitter = [0, 0.4, -0.9, 0, 0.1, -0.5, 0, 0.2];
  const start = view.drawTimes.length;
  for (let tick = 0; tick <= 120; tick++) {
    view.frameAt(tick * 1000 / 120 + jitter[tick % jitter.length]);
  }
  const draws = view.drawTimes.slice(start);
  assert.equal(draws.length, 61);
  const intervals = draws.slice(1).map((time, index) => time - draws[index]);
  assert.ok(Math.min(...intervals) >= 15, `shortest draw interval: ${Math.min(...intervals)} ms`);
  assert.ok(Math.max(...intervals) <= 18, `longest draw interval: ${Math.max(...intervals)} ms`);
  view.renderer!.dispose();
});

test('drops missed draws after delayed callbacks and preserves bounded animation time', () => {
  const view = fixture();
  const renderer = view.renderer!;
  const model = createEcgModel();
  model.setState('running');
  renderer.update('running', false);
  view.intersect(1);
  const start = view.drawTimes.length;
  const tickMs = 1000 / 120;

  for (const tick of [0, 1, 3, 4, 5, 605, 606, 607]) view.frameAt(tick * tickMs);
  assert.deepEqual(view.drawTimes.slice(start), [0, 3, 5, 605, 607].map((tick) => tick * tickMs));

  function head() {
    return [(model.headSample % SWEEP_SAMPLES) * (1440 / SWEEP_SAMPLES),
      750 * 0.67 - model.valueAt(model.headSample) * 112];
  }
  const deltas = [0, 3 * tickMs, 2 * tickMs, 250, 2 * tickMs];
  for (const [index, delta] of deltas.entries()) {
    model.advance(delta / 1000);
    assert.deepEqual(view.heads[start + index], head());
  }
  renderer.dispose();
});

test('an extended pause preserves the ECG head and starts a fresh pacing schedule on resume', () => {
  const view = fixture();
  const renderer = view.renderer!;
  renderer.update('idle', false);
  view.intersect(1);
  view.frames(11);
  const start = view.drawTimes.length;
  const head = view.heads.at(-1);
  renderer.update('idle', true);
  view.frameAt(60_000);
  assert.equal(view.drawTimes.length, start);
  assert.equal(view.queued, 0);

  renderer.update('idle', false);
  view.frameAt(60_010);
  assert.deepEqual(view.heads.at(-1), head);
  view.frameAt(60_018);
  view.frameAt(60_026);
  assert.deepEqual(view.drawTimes.slice(start), [60_010, 60_026]);
  assert.notDeepEqual(view.heads.at(-1), head);
  assert.equal(view.queued, 1);
  renderer.dispose();
});

test('splits the path at the sweep edge and preserves the trailing trace', () => {
  const view = fixture();
  view.renderer!.update('idle', false);
  view.intersect(1);
  view.frames(180);
  assert.ok(view.heads.some(([x], index) => index && view.heads[index - 1][0] > 1350 && x < 80));
  assert.ok(view.strokes.every((span) => span.every((x, index) => index === 0 || x >= span[index - 1])));
  assert.ok(view.strokes.some((span) => span[0] < 5 && span.at(-1)! < 200));
  // The wrapped tail keeps the previous sweep visible past the right edge.
  // Its earliest start is bound by the persistence ratio: at 1440px a
  // TRAIL_SAMPLES = SWEEP_SAMPLES / 2.4 trail puts it at ≈840px, so accept
  // spans starting right of that bound only.
  assert.ok(view.strokes.some((span) => span[0] > 830 && span.at(-1)! > 1430));
  // Persistence regression: the visible trail covers ≈42% of the sweep
  // (> 1.8s of the 4.8s sweep at 240Hz), not the old 25%.
  assert.ok(
    view.strokes.some((span) => span.at(-1)! - span[0] >= 1440 * (1 / 2.4) * 0.92),
    'wrapped tail span should cover the persistence width',
  );
  view.renderer!.dispose();
});

test('pause, hidden and offscreen stop updates and resume one loop with no catch-up', () => {
  const view = fixture();
  const renderer = view.renderer!;
  renderer.update('idle', false);
  view.intersect(1);
  view.frames(20);

  const conditions = [
    [() => renderer.update('running', true), () => renderer.update('running', false)],
    [() => view.hide(true), () => view.hide(false)],
    [() => view.intersect(0), () => view.intersect(1)],
  ];
  for (const [suspend, resume] of conditions) {
    const head = view.heads.at(-1);
    const count = view.heads.length;
    suspend();
    assert.equal(view.queued, 0);
    view.frames(250);
    assert.equal(view.heads.length, count);
    resume();
    resume();
    assert.equal(view.queued, 1);
    view.frames(1);
    assert.deepEqual(view.heads.at(-1), head);
  }
  renderer.dispose();
});

test('reduced motion renders a static snapshot, including on resize', () => {
  const view = fixture({ reduced: true });
  view.renderer!.update('running', false);
  view.intersect(1);
  assert.equal(view.canvas.dataset.ecgReady, 'true');
  assert.equal(view.heads.length, 1);
  assert.equal(view.queued, 0);

  view.resize(320, 500);
  assert.equal(view.heads.length, 2);
  assert.equal(view.queued, 0);
  view.frames(250);
  assert.equal(view.heads.length, 2);

  view.reduce(false);
  assert.equal(view.queued, 1);
  view.frames(40);
  assert.ok(view.heads.length > 2);
  view.reduce(true);
  assert.equal(view.queued, 0);
  view.renderer!.dispose();
});

test('dispose releases backing store and observers and prevents stale callbacks', () => {
  const view = fixture();
  view.renderer!.update('idle', false);
  view.intersect(1);
  view.renderer!.dispose();
  assert.equal(view.queued, 0);
  assert.equal(view.disconnects, 2);
  assert.equal(view.canvas.width * view.canvas.height, 1);
  assert.equal(view.canvas.dataset.ecgReady, undefined);

  const rendered = view.heads.length;
  view.intersect(1);
  view.resize(834, 600);
  view.hide(false);
  view.reduce(false);
  view.frames(240);
  assert.equal(view.queued, 0);
  assert.equal(view.heads.length, rendered);
});

test('missing Canvas 2D leaves the CSS fallback and schedules no frame', () => {
  const view = fixture({ canvasAvailable: false });
  assert.equal(view.renderer, null);
  assert.equal(view.canvas.dataset.ecgReady, undefined);
  assert.equal(view.queued, 0);
  assert.deepEqual(view.heads, []);
});

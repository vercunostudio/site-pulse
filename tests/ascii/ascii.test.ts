import assert from 'node:assert/strict';
import { test } from 'node:test';

import { sizeAsciiCanvas, staticImages } from '../../src/components/instrument/ascii/ascii-display';
import { createRaster } from '../../src/components/instrument/ascii/ascii-mesh';
import { createAsciiModel, stillPose } from '../../src/components/instrument/ascii/ascii-model';

function advance(model: ReturnType<typeof createAsciiModel>, seconds: number, fps = 100) {
  for (let frame = 0; frame < seconds * fps; frame++) model.advance(1 / fps);
}

test('uses bounded display grids and backing resolution, with mobile and desktop frame budgets', () => {
  const desktop = sizeAsciiCanvas(2000, 1000, 3, false)!;
  const mobile = sizeAsciiCanvas(390, 244, 3, true)!;
  assert.deepEqual([desktop.columns, desktop.rows, desktop.fps], [96, 48, 24]);
  assert.equal(mobile.fps, 20);
  assert.ok(mobile.columns <= 56 && mobile.rows <= 28);
  assert.ok(mobile.columns * mobile.tileWidth <= 390 * 2);
  assert.ok(mobile.rows * mobile.tileHeight <= 244 * 2);
  assert.ok(desktop.columns * desktop.tileWidth <= 1440);
  assert.ok(desktop.rows * desktop.tileHeight <= 1040);
  assert.equal(sizeAsciiCanvas(0, 200, 1, false), null);
  assert.equal(sizeAsciiCanvas(NaN, 200, 1, false), null);
});

test('neutral pose shows the recessed optic with depth; all angles remain inside the raster', () => {
  const raster = createRaster(80, 40, 0.8);
  raster.render(stillPose('idle'));
  const covered = Array.from(raster.depth).filter(Boolean);
  assert.ok(covered.length > 800);
  assert.ok(Math.max(...covered) - Math.min(...covered) > 0.02);
  assert.ok(raster.optics.some((optic, cell) => optic && raster.depth[cell]));

  for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 24) {
    raster.render({ ...stillPose('running'), yaw: angle, pitch: 0.40 });
    for (let row = 0; row < raster.rows; row++) {
      assert.equal(raster.depth[row * raster.columns], 0);
      assert.equal(raster.depth[(row + 1) * raster.columns - 1], 0);
    }
    assert.ok(raster.depth.slice(0, raster.columns).every((value) => value === 0));
    assert.ok(raster.depth.slice(-raster.columns).every((value) => value === 0));
  }
});

test('all states transition without a pose reset, and success and error accents play once', () => {
  const model = createAsciiModel();
  for (const state of ['input-focus', 'running', 'success', 'error', 'idle'] as const) {
    advance(model, 0.5);
    const oldPose = { ...model.pose };
    model.setState(state);
    assert.deepEqual(model.pose, oldPose);
    advance(model, 0.26);
    for (const property of ['speed', 'aperture', 'light', 'ivory', 'warmth'] as const) {
      assert.ok(Math.abs(model.pose[property] - stillPose(state)[property]) < 1e-9, property);
    }

    if (state === 'success' || state === 'error') {
      model.setState(state);
      advance(model, 1.1);
      assert.equal(model.pose.speed, stillPose('idle').speed);
      assert.equal(model.pose.ivory, 0);
      assert.equal(model.pose.warmth, 0);
    }
  }
});

test('rotation is time based and pointer tilt is radial, bounded, and neutral after 220 ms', () => {
  const neutral = createAsciiModel();
  const tracked = createAsciiModel();
  const fasterClock = createAsciiModel();
  tracked.point(1, 1);
  advance(neutral, 1);
  advance(tracked, 1);
  advance(fasterClock, 1, 20);
  assert.ok(Math.abs(neutral.pose.yaw - fasterClock.pose.yaw) < 1e-9);

  const tilt = Math.hypot(neutral.pose.yaw - tracked.pose.yaw, neutral.pose.pitch - tracked.pose.pitch);
  assert.ok(tilt > 7.9 * Math.PI / 180 && tilt <= 8 * Math.PI / 180);
  tracked.releasePointer();
  advance(neutral, 0.22);
  advance(tracked, 0.22);
  assert.deepEqual(tracked.pose, neutral.pose);
});

test('Canvas fallback renders the same silhouette in two distinct static modes', () => {
  const { ascii, dither } = staticImages;
  assert.match(ascii, /[H=M]/);
  assert.match(dither, /[▪■]/u);
  assert.notEqual(ascii, dither);
  assert.deepEqual(ascii.split('\n').map((row) => row.length), Array(22).fill(44));
  assert.deepEqual(dither.split('\n').map((row) => row.length), Array(22).fill(44));
});

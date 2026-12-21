import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clamp, easeInOutCubic, overviewDistance, stepNight } from '../zoo-math.js';

test('clamp keeps values inside the range', () => {
  assert.equal(clamp(-1, 0, 1), 0);
  assert.equal(clamp(0.5, 0, 1), 0.5);
  assert.equal(clamp(3, 0, 1), 1);
});

test('easeInOutCubic starts at 0, ends at 1, and is symmetric around 0.5', () => {
  assert.equal(easeInOutCubic(0), 0);
  assert.equal(easeInOutCubic(1), 1);
  assert.ok(Math.abs(easeInOutCubic(0.5) - 0.5) < 1e-12);
  assert.ok(Math.abs(easeInOutCubic(0.25) + easeInOutCubic(0.75) - 1) < 1e-12);
});

test('easeInOutCubic clamps out-of-range input', () => {
  assert.equal(easeInOutCubic(-2), 0);
  assert.equal(easeInOutCubic(5), 1);
});

test('easeInOutCubic is monotonic (no backwards camera jumps)', () => {
  let previous = -1;
  for (let i = 0; i <= 100; i++) {
    const v = easeInOutCubic(i / 100);
    assert.ok(v >= previous);
    previous = v;
  }
});

test('overviewDistance fits the zoo width on a wide screen', () => {
  // 50 degree vertical fov, 1440x900 (aspect 1.6), half width 30.
  const d = overviewDistance(30, 50, 1440 / 900, 30);
  const visibleHalfWidth = d * Math.tan((50 * Math.PI) / 360) * (1440 / 900);
  assert.ok(Math.abs(visibleHalfWidth - 30) < 1e-9);
});

test('overviewDistance never goes below the minimum', () => {
  assert.equal(overviewDistance(30, 50, 4, 30), 30);
});

test('overviewDistance moves the camera back on a narrow portrait screen', () => {
  const wide = overviewDistance(30, 50, 1.6, 30);
  const narrow = overviewDistance(30, 70, 360 / 740, 30);
  assert.ok(narrow > wide);
});

test('stepNight moves towards the target and lands exactly on it', () => {
  let k = 0;
  for (let i = 0; i < 600; i++) k = stepNight(k, 1, 1 / 60, 3);
  assert.equal(k, 1);
});

test('stepNight is frame-rate independent (same result after one second)', () => {
  let coarse = 0;
  for (let i = 0; i < 10; i++) coarse = stepNight(coarse, 1, 0.1, 3);
  let fine = 0;
  for (let i = 0; i < 100; i++) fine = stepNight(fine, 1, 0.01, 3);
  // Both should be close to the same value; the step is an exponential approach.
  assert.ok(Math.abs(coarse - fine) < 0.02);
});

test('stepNight does not overshoot', () => {
  const k = stepNight(0.9, 0, 10, 3);
  assert.equal(k, 0);
  assert.ok(stepNight(0.2, 1, 0.016, 3) <= 1);
});

// Pure helpers for the mini zoo. No DOM, no three.js, so they can be unit-tested in node.

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

// Smooth start and smooth stop, for the camera flight.
export function easeInOutCubic(x) {
  const t = clamp(x, 0, 1);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

// Distance from the view target at which the whole zoo fits the screen width.
// fovDeg is the vertical field of view; aspect is width / height.
export function overviewDistance(halfWidth, fovDeg, aspect, minDistance) {
  const tanHalfV = Math.tan((fovDeg * Math.PI) / 360);
  return Math.max(minDistance, halfWidth / (tanHalfV * aspect));
}

// Moves the night amount (0 = day, 1 = night) towards its target, frame-rate independent.
export function stepNight(current, target, dt, rate) {
  const next = current + (target - current) * Math.min(1, dt * rate);
  return Math.abs(target - next) < 0.001 ? target : next;
}

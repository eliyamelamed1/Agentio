// Candy shapes: grid step, layer height, volume and whether one centred at distance r from the axis fits in a circle.

export type Candy =
  | { shape: 'sphere'; diameter: number; density: number }
  | { shape: 'cube'; side: number; density: number }
  | { shape: 'cylinder'; diameter: number; height: number; density: number };

export type Shape = { step: number; layer: number; volume: number; fits: (x: number, y: number, radius: number) => boolean };

const EPS = 1e-9;
const round = (d: number) => (x: number, y: number, r: number) => Math.hypot(x, y) + d / 2 <= r + EPS;

export function shapeOf(candy: Candy): Shape {
  if (candy.shape === 'sphere') { const d = candy.diameter; return { step: d, layer: d, volume: (Math.PI * d ** 3) / 6, fits: round(d) }; }
  if (candy.shape === 'cylinder') { const d = candy.diameter; return { step: d, layer: candy.height, volume: Math.PI * (d / 2) ** 2 * candy.height, fits: round(d) }; }
  if (candy.shape === 'cube') {
    const s = candy.side;
    return { step: s, layer: s, volume: s ** 3, fits: (x, y, r) => Math.hypot(Math.abs(x) + s / 2, Math.abs(y) + s / 2) <= r + EPS };
  }
  throw new RangeError(`unknown shape: ${(candy as { shape: string }).shape}`);
}

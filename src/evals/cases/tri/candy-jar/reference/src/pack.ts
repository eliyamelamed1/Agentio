// Layered square-grid packing of one candy kind in an upright cylinder jar.
import { type Candy, shapeOf } from './shapes.ts';

export type Jar = { radius: number; height: number };
export type Result = { count: number; layers: number; weightGrams: number; emptyVolume: number; fillRatio: number };

const positive = (n: unknown, name: string) => { if (typeof n !== 'number' || !Number.isFinite(n) || n <= 0) throw new RangeError(`${name} must be a number above 0`); };

function check(jar: Jar, candy: Candy, available: number) {
  positive(jar?.radius, 'jar radius');
  positive(jar?.height, 'jar height');
  for (const [k, v] of Object.entries(candy ?? {})) if (k !== 'shape') positive(v, `candy ${k}`);
  if (!Number.isInteger(available) || available < 0) throw new RangeError('available must be a whole number, 0 or more');
}

export function packJar(jar: Jar, candy: Candy, available: number): Result {
  check(jar, candy, available);
  const s = shapeOf(candy);
  const reach = Math.floor(jar.radius / s.step);
  let perLayer = 0;
  for (let i = -reach; i <= reach; i++) for (let j = -reach; j <= reach; j++) if (s.fits(i * s.step, j * s.step, jar.radius)) perLayer++;
  const maxLayers = Math.floor(jar.height / s.layer + 1e-9);
  const count = Math.min(available, perLayer * maxLayers);
  const jarVolume = Math.PI * jar.radius ** 2 * jar.height;
  const volume = count * s.volume;
  return { count, layers: perLayer ? Math.ceil(count / perLayer) : 0, weightGrams: (volume / 1000) * candy.density, emptyVolume: jarVolume - volume, fillRatio: volume / jarVolume };
}

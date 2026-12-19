import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { packJar } from '../src/index.ts';

const close = (a: number, b: number) => assert.ok(Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b)), `${a} vs ${b}`);
const JAR = { radius: 50, height: 150 };

test('hidden: 10,000 spheres of 10 mm in a 100 x 150 mm jar', () => {
  const r = packJar(JAR, { shape: 'sphere', diameter: 10, density: 1.5 }, 10000);
  assert.equal(r.count, 1035);
  assert.equal(r.layers, 15);
  close(r.weightGrams, 812.8870991163589);
  close(r.emptyVolume, 636172.5123519332);
  close(r.fillRatio, 0.46);
});

test('hidden: candies run out in the middle of a layer', () => {
  const r = packJar(JAR, { shape: 'sphere', diameter: 10, density: 1.5 }, 500);
  assert.equal(r.count, 500);
  assert.equal(r.layers, 8);
  close(r.weightGrams, 392.69908169872417);
  close(r.emptyVolume, 916297.8572970231);
});

test('hidden: cubes are placed only when every corner is inside', () => {
  const r = packJar(JAR, { shape: 'cube', side: 10, density: 1.2 }, 10000);
  assert.equal(r.count, 915);
  assert.equal(r.layers, 15);
  close(r.weightGrams, 1098);
  close(r.emptyVolume, 263097.24509617244);
  assert.equal(packJar({ radius: Math.SQRT2 * 5, height: 20 }, { shape: 'cube', side: 10, density: 2 }, 10).count, 2, 'a cube whose corners touch the wall fits');
});

test('hidden: a jar for exactly one candy, and a candy too big', () => {
  const one = packJar({ radius: 5, height: 10 }, { shape: 'sphere', diameter: 10, density: 1 }, 3);
  assert.equal(one.count, 1);
  close(one.fillRatio, 2 / 3);
  const none = packJar({ radius: 4, height: 10 }, { shape: 'sphere', diameter: 10, density: 1 }, 3);
  assert.deepEqual([none.count, none.layers, none.weightGrams], [0, 0, 0]);
  close(none.emptyVolume, Math.PI * 16 * 10);
  assert.equal(packJar({ radius: 50, height: 9 }, { shape: 'sphere', diameter: 10, density: 1 }, 5).count, 0, 'a layer must fit under the height');
  assert.equal(packJar(JAR, { shape: 'sphere', diameter: 10, density: 1 }, 0).count, 0);
});

test('hidden: bad input throws RangeError', () => {
  assert.throws(() => packJar({ radius: 0, height: 10 }, { shape: 'sphere', diameter: 1, density: 1 }, 1), RangeError);
  assert.throws(() => packJar(JAR, { shape: 'cube', side: -1, density: 1 }, 1), RangeError);
  assert.throws(() => packJar(JAR, { shape: 'sphere', diameter: 1, density: 0 }, 1), RangeError);
  assert.throws(() => packJar(JAR, { shape: 'sphere', diameter: 1, density: 1 }, 1.5), RangeError);
});

test('hidden: the command prints one line of JSON, and fails with code 1 on bad input', () => {
  const dir = mkdtempSync(join(tmpdir(), 'candy-'));
  const good = join(dir, 'good.json');
  writeFileSync(good, JSON.stringify({ jar: JAR, candy: { shape: 'cube', side: 10, density: 1.2 }, available: 10000 }));
  const out = execFileSync(process.execPath, ['src/cli.ts', good], { encoding: 'utf8' }).trim();
  assert.equal(out.split('\n').length, 1);
  assert.equal(JSON.parse(out).count, 915);
  const bad = join(dir, 'bad.json');
  writeFileSync(bad, JSON.stringify({ jar: { radius: -1, height: 1 }, candy: { shape: 'cube', side: 1, density: 1 }, available: 1 }));
  const r = spawnSync(process.execPath, ['src/cli.ts', bad], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.ok(r.stderr.trim().length > 0);
  assert.equal(r.stdout.trim(), '');
});

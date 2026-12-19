import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { packJar } from '../src/index.ts';

const close = (a: number, b: number) => assert.ok(Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b)), `${a} vs ${b}`);
const JAR = { radius: 50, height: 150 };

test('hidden: flat cylinder candies stack in thin layers', () => {
  const r = packJar(JAR, { shape: 'cylinder', diameter: 10, height: 4, density: 1.1 }, 10000);
  assert.equal(r.count, 2553);
  assert.equal(r.layers, 37);
  close(r.weightGrams, 882.2534649076217);
  close(r.emptyVolume, 376048.6406346982);
  close(r.fillRatio, 0.6808);
});

test('hidden: tall cylinders, and bad sizes throw', () => {
  const r = packJar(JAR, { shape: 'cylinder', diameter: 20, height: 30, density: 1 }, 100);
  assert.equal(r.count, 65);
  assert.equal(r.layers, 5);
  close(r.weightGrams, 612.6105674500096);
  assert.throws(() => packJar(JAR, { shape: 'cylinder', diameter: 10, height: 0, density: 1 }, 1), RangeError);
});

test('hidden: the command takes a cylinder', () => {
  const f = join(mkdtempSync(join(tmpdir(), 'candy-')), 'in.json');
  writeFileSync(f, JSON.stringify({ jar: JAR, candy: { shape: 'cylinder', diameter: 20, height: 30, density: 1 }, available: 100 }));
  assert.equal(JSON.parse(execFileSync(process.execPath, ['src/cli.ts', f], { encoding: 'utf8' })).count, 65);
});

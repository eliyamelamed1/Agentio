#!/usr/bin/env node
'use strict';
// How long each test file takes, run alone one after another: node src/scripts/test-times.js [--top n] [--last] [file ...].
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const ROOT = path.resolve(__dirname, '..', '..');
const args = process.argv.slice(2); const ti = args.indexOf('--top'); const top = ti >= 0 ? Number(args.splice(ti, 2)[1]) || 10 : 10;
const fmt = (ms) => (ms / 1000).toFixed(1).padStart(6) + ' s';
if (args.includes('--last')) {
  let t; try { t = JSON.parse(fs.readFileSync(path.join(os.tmpdir(), 'agentio-test-times.json'), 'utf8')); } catch (e) { process.stderr.write('No times yet: run node run-tests.js first.\n'); process.exit(1); }
  for (const [f, ms] of Object.entries(t.files).sort((a, b) => b[1] - a[1]).slice(0, top)) console.log(fmt(ms) + '  ' + f);
  console.log('wall ' + fmt(t.wallMs).trim() + ' · ' + t.mode + ' · ' + t.workers + ' workers'); process.exit(0);
}
const files = args.length ? args.map((f) => path.resolve(f)) : require(path.join(ROOT, 'run-tests.js')).allFiles();
const times = [];
for (const f of files) {
  const t0 = Date.now(); const r = cp.spawnSync(process.execPath, ['--test', f], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: Object.assign({}, process.env, { AGENTIO_TEST: '1' }) });
  times.push([path.relative(ROOT, f).replace(/\\/g, '/'), Date.now() - t0, r.status]);
  process.stderr.write('.');
}
process.stderr.write('\n');
const total = times.reduce((n, x) => n + x[1], 0);
for (const [f, ms, code] of times.sort((a, b) => b[1] - a[1]).slice(0, top)) console.log(fmt(ms) + '  ' + f + (code ? '  (exit ' + code + ')' : ''));
console.log('total ' + fmt(total).trim() + ' over ' + times.length + ' files');

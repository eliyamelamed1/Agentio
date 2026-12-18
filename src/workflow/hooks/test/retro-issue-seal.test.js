'use strict';
// Retro issue (issue 125, flow 2): a retro lesson line "- Issue: <title>" becomes a Backlog issue. It used to be opened afterwards by
// src/scripts/retro-issues.js, which wrote " (#N)" into the retro record the engine had already sealed, and the flow stopped for the
// owner's "scope ok". Now STATE decision opens it before it writes and seals the record; offline it opens nothing, says so, and goes on.
const test = require('node:test'); const assert = require('node:assert'); const path = require('path');
const { fs, project, cli, at, state } = require('./helper');
const { tmp } = require('../../../guards/test/helper'); // a temp folder the helpers clean up
const S = require('../flow-seal');

/** A stand-in GitHub tool in a temp folder (a kit test runs no other): it opens issue 77 and logs the call. fail: it says no. */
function fakeGh(fail) {
  const g = tmp('ghretro-');
  fs.writeFileSync(g + '/gh-fake.js', "const fs=require('fs');fs.appendFileSync(__dirname+'/calls',process.argv.slice(2).join(' ')+'\\n');"
    + (fail ? "process.stderr.write('gh: could not resolve host (HTTP 0)\\n');process.exit(1);" : "process.stdout.write('77\\n');"));
  if (process.platform === 'win32') fs.writeFileSync(g + '/gh.cmd', '@"' + process.execPath + '" "%~dp0gh-fake.js" %*\r\n');
  else { fs.writeFileSync(g + '/gh', '#!/bin/sh\nexec "' + process.execPath + '" "$(dirname "$0")/gh-fake.js" "$@"\n'); fs.chmodSync(g + '/gh', 0o755); }
  return g;
}
function atRetro() {
  const d = project(); fs.writeFileSync(d + '/green', '');
  at(d, 'retro', { tasks: [{ id: 'T1', title: 'login', files: ['src/login.js'], tests: ['src/_tests/login.test.js'], redSeen: true, locked: false }], pace: { none: 'not under test here' } });
  fs.writeFileSync(d + '/.flow/RETRO.md', '- A lesson\n- Issue: Retro lines open their issue before the seal\n');
  return d;
}
const withPath = (dir, fn) => { const p0 = process.env.PATH; process.env.PATH = dir + path.delimiter + p0; try { return fn(); } finally { process.env.PATH = p0; } };

test('Retro issue: when the retro has an Issue line, should open it and leave nothing outside the seal', () => {
  const g = fakeGh(false); const d = atRetro();
  const r = withPath(g, () => cli(d, 'decision', '--none', 'nothing decided'));
  assert.equal(r.code, 0, r.err);
  const file = d + '/' + state(d).retroFile;
  assert.match(fs.readFileSync(file, 'utf8'), /^- Issue: Retro lines open their issue before the seal \(#77\)$/m);
  assert.match(fs.readFileSync(g + '/calls', 'utf8'), /issues .*title=Retro lines open their issue before the seal.*labels\[\]=Backlog/);
  assert.match(r.out, /#77/);
  assert.deepEqual(Array.from(S.check(d, state(d))), [], 'every seal holds: no scope ok, no stop');
  // The index counts nothing left to open.
  assert.doesNotMatch(fs.readFileSync(path.dirname(file) + '/INDEX.md', 'utf8'), /\| 1 \|$/m);
});

test('Retro issue: when offline, should open nothing, say so, and never stop', () => {
  const g = fakeGh(true); const d = atRetro();
  const r = withPath(g, () => cli(d, 'decision', '--none', 'nothing decided'));
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /not opened/i);
  assert.match(fs.readFileSync(d + '/' + state(d).retroFile, 'utf8'), /^- Issue: Retro lines open their issue before the seal$/m);
  assert.deepEqual(Array.from(S.check(d, state(d))), []);
});

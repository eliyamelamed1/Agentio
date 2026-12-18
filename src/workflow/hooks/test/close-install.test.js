'use strict';
// T3: the home's own flow closes with the user's approval of the result: the closing message says ship refreshes .claude/ itself
// (its plan's files waited in .claude/, scripts/install/waiting.js), only when nothing outside .claude/ changed since the last green verify.
const test = require('node:test'); const assert = require('node:assert');
const { fs, at, state, setState, homeRepo, hsay, project, cli } = require('./helper');
const H = require('../flow-home');
const LINE = /\[flow\] Ship refreshes \.claude\/ itself/;

/** A home with install.js whose own flow waits at the explain stop, its last green verify recorded as `outside` (a tree hash or none). */
function closing(outside) {
  const w = homeRepo(); fs.writeFileSync(w.home + '/install.js', '// the kit installer\n');
  at(w.home, 'explain'); setState(w.home, { verified: true, verifiedOutside: outside === undefined ? H.outsideHash(w.home) : outside });
  return w;
}

test('the home\'s own flow closes with an unchanged tree: the message says ship refreshes .claude/, no install by hand', () => {
  const w = closing(); const r = hsay(w.home, w.home, 'ok');
  assert.equal(state(w.home).active, false, r.out); assert.match(r.out, /The user approved the result/);
  assert.match(r.out, LINE); assert.doesNotMatch(r.out, /Now run `node install\.js --home`/);
});

test('a change outside .claude/ since the last green verify: ship will refuse, said in one line', () => {
  const w = closing('0000000000000000000000000000000000000000'); const r = hsay(w.home, w.home, 'ok');
  assert.equal(state(w.home).active, false, r.out); assert.doesNotMatch(r.out, LINE);
  assert.match(r.out, /Files changed since the last green check: ship refuses to refresh \.claude\//);
});

test('an auto run\'s result folder written after the green verify does not count as a change', () => {
  const w = closing(); fs.mkdirSync(w.home + '/docs/flow-runs/2026-12-18-x', { recursive: true }); fs.writeFileSync(w.home + '/docs/flow-runs/2026-12-18-x/result.html', '<html>\n');
  const r = hsay(w.home, w.home, 'ok'); assert.equal(state(w.home).active, false, r.out); assert.match(r.out, LINE);
});

test('a change inside .claude/ only does not count: the line stays', () => {
  const w = closing(); fs.mkdirSync(w.home + '/.claude/skills/flow', { recursive: true }); fs.writeFileSync(w.home + '/.claude/skills/flow/LESSONS.md', '- a lesson\n');
  const r = hsay(w.home, w.home, 'ok'); assert.equal(state(w.home).active, false, r.out); assert.match(r.out, LINE);
});

test('no green verify recorded: the line says ship will refuse to refresh .claude/', () => {
  const w = closing(null); const r = hsay(w.home, w.home, 'ok');
  assert.equal(state(w.home).active, false, r.out); assert.match(r.out, /No green check is recorded: ship refuses to refresh \.claude\//);
});

test('a project\'s flow closing, or a home without install.js: no install line', () => {
  const w = homeRepo(); fs.writeFileSync(w.home + '/install.js', '// the kit installer\n'); at(w.a, 'explain');
  let r = hsay(w.home, w.a, 'ok'); assert.equal(state(w.a).active, false, r.out); assert.doesNotMatch(r.out, LINE);
  const v = closing(); fs.rmSync(v.home + '/install.js'); setState(v.home, { verifiedOutside: H.outsideHash(v.home) });
  r = hsay(v.home, v.home, 'ok'); assert.equal(state(v.home).active, false, r.out); assert.doesNotMatch(r.out, LINE);
});

test('a green verify records the tree outside .claude/; a red one records nothing', () => {
  const d = project(); at(d, 'verify'); fs.writeFileSync(d + '/green', '');
  assert.equal(cli(d, 'verify').code, 0); assert.equal(state(d).verifiedOutside, H.outsideHash(d));
  fs.rmSync(d + '/green'); cli(d, 'verify'); assert.equal(state(d).verifiedOutside, null);
});

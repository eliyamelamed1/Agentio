'use strict';
// Proposals from the flow numbers become Backlog issues once (docs/decisions/0034).
const test = require('node:test'); const assert = require('node:assert');
const { propose, file, marker } = require('../proposals');

const flow = (i, judged) => ({ file: 'f' + i, type: 'feature', workMs: 1000, phases: { build: { workMs: 200 }, review: { workMs: 200 } }, blocks: { 'loud-check': 1, secrets: 1 },
  hooks: judged ? { 'loud-check': { friction: 1 }, secrets: { friction: 1 } } : {} });

test('a check mostly judged friction over enough flows gives one proposal, opened once; the safety list and too few flows give none', () => {
  const recs = Array.from({ length: 10 }, (_, i) => flow(i, i < 9));
  const ps = propose(recs);
  assert.deepEqual(ps.map((p) => p.rule + ':' + p.key), ['check:loud-check'], 'secrets is on the safety list');
  assert.match(ps[0].numbers, /friction 9/);
  const opened = []; let bodies = '';
  const gh = (args) => {
    if (args[1].includes('state=open')) return { ok: true, out: bodies };
    opened.push(args); bodies += args.find((a) => a.startsWith('body=')); return { ok: true, out: String(70 + opened.length) };
  };
  assert.deepEqual(file(ps, 'o/r', gh).made, [71]);
  assert.ok(opened[0].includes('labels[]=Backlog') && opened[0].includes('title=Proposal: narrow or drop check loud-check'));
  assert.deepEqual(file(ps, 'o/r', gh).made, [], 'an open issue with the marker: not opened again');
  assert.ok(bodies.includes(marker(ps[0])));
  assert.deepEqual(propose(recs.slice(0, 7)), [], 'under 8 judged flows');
});

test('each other rule fires over its minimum and not under it; titles and bodies pass the report scrub', () => {
  const scrub = (line) => (/[\u0590-\u05FF]|\/home\/|[A-Za-z]:\\Users/.test(line) ? line : null); // no Hebrew, no personal paths
  const { bodyOf } = require('../proposals');
  const rec = (i) => ({ file: 'f' + i, type: 'feature', workMs: 1000, testMs: 200, phases: { build: { workMs: 500 }, plan: { workMs: 100 } },
    reviews: { byLens: { code: { rounds: 1, findings: 0 }, security: { rounds: 1, findings: 0 } } }, comfort: { pages: { plan: { mark: i % 2 ? 'long' : 'unclear' } } } });
  const keys = (rs) => propose(rs).map((p) => p.rule + ':' + p.key).sort();
  assert.deepEqual(keys(Array.from({ length: 8 }, (_, i) => rec(i))), ['lens:code', 'page:plan', 'phase:build', 'tests:share'], 'security is never proposed');
  assert.deepEqual(keys(Array.from({ length: 7 }, (_, i) => rec(i))), ['page:plan'], 'under 8 flows only the page rule (3 marks) fires');
  assert.deepEqual(keys(Array.from({ length: 2 }, (_, i) => rec(i))), [], 'under 3 page marks');
  for (const p of propose(Array.from({ length: 8 }, (_, i) => rec(i)))) {
    for (const line of ['Proposal: ' + p.title + ' (' + p.numbers + ')'].concat(bodyOf(p).split('\n').filter((l) => l && !l.startsWith('<!--')))) assert.equal(scrub(line), null, line);
  }
});

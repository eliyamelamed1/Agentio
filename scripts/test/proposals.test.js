'use strict';
// Proposals from the flow numbers become Backlog issues once (docs/decisions/0034).
const test = require('node:test'); const assert = require('node:assert');
const { propose, file, marker } = require('../proposals');

const flow = (i, judged) => ({ file: 'f' + i, type: 'feature', workMs: 1000, phases: { build: { workMs: 200 }, review: { workMs: 200 } }, blocks: { 'no-poll': 1, secrets: 1 },
  hooks: judged ? { 'no-poll': { friction: 1 }, secrets: { friction: 1 } } : {} });

test('a check mostly judged friction over enough flows gives one proposal, opened once; the safety list and too few flows give none', () => {
  const recs = Array.from({ length: 10 }, (_, i) => flow(i, i < 9));
  const ps = propose(recs);
  assert.deepEqual(ps.map((p) => p.rule + ':' + p.key), ['check:no-poll'], 'secrets is on the safety list');
  assert.match(ps[0].numbers, /friction 9/);
  const opened = []; let bodies = '';
  const gh = (args) => {
    if (args[1].includes('state=open')) return { ok: true, out: bodies };
    opened.push(args); bodies += args.find((a) => a.startsWith('body=')); return { ok: true, out: String(70 + opened.length) };
  };
  assert.deepEqual(file(ps, 'o/r', gh).made, [71]);
  assert.ok(opened[0].includes('labels[]=Backlog') && opened[0].includes('title=Proposal: narrow or drop check no-poll'));
  assert.deepEqual(file(ps, 'o/r', gh).made, [], 'an open issue with the marker: not opened again');
  assert.ok(bodies.includes(marker(ps[0])));
  assert.deepEqual(propose(recs.slice(0, 7)), [], 'under 8 judged flows');
});

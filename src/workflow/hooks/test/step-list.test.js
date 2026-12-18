'use strict';
// Step list (issue 125, flow 2): the owner reads the step list in the app, where lines without a list mark run together.
// The turn message hands it as a "- " list, one step per line, and says to keep it so.
const test = require('node:test'); const assert = require('node:assert');
const H = require('./helper');

test('Step list: when the turn message is built, should give one "- " line per step', () => {
  const d = H.project(); H.at(d, 'build');
  const r = H.say(d, 'go on');
  const lines = r.out.split('\n').filter((l) => /^- \d+ (Interview|Plan|Tests first|Build|Simplify|Verify|Review|Retro|Explain)\b/.test(l));
  assert.ok(lines.length >= 5, r.out);
  assert.ok(lines.some((l) => /^- \d+ Build \(Current\)$/.test(l)), r.out);
  assert.ok(lines.some((l) => /✅$/.test(l)), r.out);
  assert.match(r.out, /one step per line/i, 'the agent is told to keep the list');
});

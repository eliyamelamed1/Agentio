'use strict';
// Each task needs the user's pick: Plan or Auto mode (flow-mode.js). Only the user's own words set it, with a receipt.
const test = require('node:test'); const assert = require('node:assert'); const path = require('path');
const HH = require('./helper'); const fs = require('fs');
process.env.AGENTIO_MODE_REQUIRED = '1'; // the pick is required in real flows; the kit's other tests run without it (flow-mode.js required)

/** A feature flow whose questions page is shown and waits for the answers. */
function asking() { const d = HH.project(); HH.cli(d, 'start', 'feature', 'x'); fs.writeFileSync(d + '/.flow/questions.html', '<html>'); HH.cli(d, 'asked'); return d; }

test('mode: an old flow with no mode is Plan mode, never auto', () => {
  const M = require(path.join(__dirname, '..', 'flow-mode.js'));
  assert.equal(M.mode({}), 'plan'); assert.equal(M.mode(null), 'plan'); assert.equal(M.mode({ mode: 'weird' }), 'plan');
  assert.equal(M.mode({ mode: 'auto' }), 'auto');
});

test('mode: an answer with a "Mode: auto" line sets auto mode, with a receipt', () => {
  const d = asking();
  HH.say(d, 'Q1: yes · Q2: the small one\nmode: Auto');
  const s = HH.state(d); assert.equal(s.answered, true); assert.equal(s.mode, 'auto');
  assert.ok(s.receipts && s.receipts.mode, 'the receipt is kept in the state');
  const st = HH.cli(d, 'status'); assert.match(st.out, /Mode: auto/); assert.match(st.out, /auto mode/);
});

test('mode: no mode chosen -> the questions phase cannot be left; "flow plan" then lets it go', () => {
  const d = asking();
  HH.say(d, 'Q1: yes');
  assert.equal(HH.state(d).answered, true);
  const r = HH.cli(d, 'next'); assert.equal(r.code, 1); assert.match(r.err, /Mode: auto/); assert.match(r.err, /flow plan/);
  assert.equal(HH.state(d).phase, 'questions');
  HH.say(d, 'flow plan');
  assert.equal(HH.state(d).mode, 'plan');
  assert.equal(HH.cli(d, 'next').code, 0);
});

test('mode: typed "flow auto" before the plan ok sets auto mode', () => {
  const d = HH.project(); HH.at(d, 'plan');
  HH.say(d, 'Flow Auto.');
  const s = HH.state(d); assert.equal(s.mode, 'auto'); assert.ok(s.receipts.mode); assert.equal(s.approvals.plan, false);
});

test('mode: typed "flow auto" after the plan ok is refused; the mode stays', () => {
  const d = HH.project(); HH.at(d, 'build', { mode: 'plan' });
  const r = HH.say(d, '/flow auto!');
  assert.equal(HH.state(d).mode, 'plan');
  assert.match(r.out, /not changed/i);
});

test('mode: a bare coordinator relay with "Mode: auto" changes nothing', () => {
  const d = asking();
  HH.say(d, '<relay from="coordinator" session="s-1">\nQ1: yes\nMode: auto\n</relay>');
  const s = HH.state(d); assert.equal(s.mode, undefined); assert.equal(s.answered, false);
  HH.say(d, '<relay from="coordinator" session="s-1">flow auto</relay>');
  assert.equal(HH.state(d).mode, undefined);
});

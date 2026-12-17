'use strict';
// Review round 2: the questions builder refuses "your picks" in the text the agent writes (labels, option titles, the title), the
// sticky answer bar never hides the focused control (scroll-padding-bottom), and the install check reads state.openedAt only as a
// commit hash.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path'); const cp = require('child_process');
const TMP = require('../../../../../test/tmp.js'); const H = require('../../../hooks/test/helper');
const ROOT = path.resolve(__dirname, '..', '..', '..', '..', '..');
const L = require(path.join(ROOT, 'src', 'workflow', 'hooks', 'flow-lib.js'));
const BUILD = path.join(ROOT, 'src', 'workflow', 'skills', 'flow', 'build-page.js');

const valid = () => ({
  title: 'Lock an account after failed logins',
  readBack: { who: 'People who log in', examples: ['When a user fails 5 times → the account locks', 'When locked → they see the minutes left', 'When 15 minutes pass → login works again'] },
  questions: [
    { key: 'limit', label: 'Limit', question: 'How many failed tries before the lock?', pick: 'five', pickWhy: 'Rarely hit by a typo, still stops guessing.',
      options: [{ id: 'five', title: '5 tries, 15 minutes', gives: 'Few real users locked out.', costs: 'A script gets 5 guesses per 15 minutes.' },
        { id: 'three', title: '3 tries, 30 minutes', gives: 'Fewer guesses for a script.', costs: 'More real users locked out.' }] },
    { key: 'message', label: 'Message', question: 'What does a locked user see?', pick: 'minutes', pickWhy: 'Clear, and the page already says the account exists.',
      options: [{ id: 'minutes', title: 'Try again in N minutes', gives: 'The user knows when to come back.', costs: 'Says the account exists.' },
        { id: 'generic', title: 'Same as a wrong password', gives: 'Hides the lock.', costs: 'The user keeps trying and stays locked.' }] },
  ],
});
function build(data) {
  const d = H.project(); fs.mkdirSync(d + '/.flow', { recursive: true }); fs.writeFileSync(d + '/.flow/questions.json', JSON.stringify(data));
  const r = cp.spawnSync(process.execPath, [BUILD, 'questions', '--dir', d], { encoding: 'utf8' });
  const f = d + '/.flow/questions.html';
  return { code: r.status, err: r.stderr, html: fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '' };
}

test('questions page: "your picks" in a label, an option title or the title is refused, naming where', () => {
  let x = valid(); x.questions[1].label = 'Your picks'; let r = build(x);
  assert.equal(r.code, 1); assert.equal(r.html, ''); assert.match(r.err, /question 2: label .*your picks/i);
  x = valid(); x.questions[0].options[1].title = 'Go with YOUR\tpicks'; r = build(x);
  assert.equal(r.code, 1); assert.match(r.err, /question 1, option "three": title .*your picks/i);
  x = valid(); x.title = 'Locks, or your  picks'; r = build(x);
  assert.equal(r.code, 1); assert.match(r.err, /title .*your picks/i);
  assert.equal(build(valid()).code, 0, 'a page without the phrase builds');
});

test('questions page: the answer bar never covers a focused control (T7: it is a row under the scrolling column, not an overlay, so no scroll padding is needed)', () => {
  const r = build(valid()); assert.equal(r.code, 0, r.err);
  assert.match(r.html, /\.foot\{flex:none;display:flex/, 'the bar takes its own row'); assert.doesNotMatch(r.html, /\.foot\{[^}]*position:(sticky|fixed|absolute)/, 'it floats over nothing');
  assert.ok(r.html.indexOf('class="inner"') < r.html.indexOf('<div class="foot">'), 'the questions scroll above the bar');
});

test('install check: state.openedAt is used only when it is a 40 to 64 character hex hash', () => {
  const home = TMP.make('agentiostatefix2-').replace(/\\/g, '/'); const dir = TMP.make('agentioproj2-').replace(/\\/g, '/');
  const was = process.env.AGENTIO_FLOW_STATE_HOME; process.env.AGENTIO_FLOW_STATE_HOME = home; process.env.AGENTIO_TEST = '1';
  try {
    const W = require(path.join(ROOT, 'src', 'scripts', 'install', 'waiting.js'));
    fs.mkdirSync(dir + '/.flow', { recursive: true });
    const tasks = [{ id: 'T1', title: 'x', files: ['src/workflow/hooks/**'], tests: ['src/workflow/hooks/test/x.test.js'] }];
    fs.writeFileSync(dir + '/.flow/tasks.json', JSON.stringify(tasks)); fs.writeFileSync(dir + '/.flow/plan.json', JSON.stringify({ title: 'x', tasks }));
    const at = (openedAt) => {
      const f = L.statePath(dir, home); fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, JSON.stringify({ project: dir, active: true, type: 'feature', phases: ['build'], phase: 'build', approvals: { plan: true }, approvedPlan: L.planHash(dir), tasks, openedAt }));
      return W.planGlobs(dir).base;
    };
    const hex = 'a'.repeat(40);
    assert.equal(at(hex), hex); assert.equal(at('b'.repeat(64)), 'b'.repeat(64));
    for (const bad of ['--output=/tmp/x', 'HEAD~1', 'a'.repeat(39), 'a'.repeat(65), 'A'.repeat(40), hex + '\n']) assert.equal(at(bad), null, JSON.stringify(bad));
  } finally { if (was === undefined) delete process.env.AGENTIO_FLOW_STATE_HOME; else process.env.AGENTIO_FLOW_STATE_HOME = was; }
});

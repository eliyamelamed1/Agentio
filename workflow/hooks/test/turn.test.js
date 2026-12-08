'use strict';
const test = require('node:test'); const assert = require('node:assert');
const { project, cli, state, say, at } = require('./helper');

test('no flow open: tells the agent to start one by itself for a planned task', () => {
  const dir = project(); const r = say(dir, 'add a login page with tests');
  assert.equal(r.code, 0); assert.match(r.out, /flow-state\.js"? start/); assert.match(r.out, /quick/i);
});
test('flow open: every turn gets the step list with the current phase', () => {
  const dir = project(); cli(dir, 'start', 'feature', 'add login');
  const r = say(dir, 'continue');
  assert.match(r.out, /1 Interview \(Current\)/); assert.match(r.out, /9 Explain/);
});
test('questions shown: the next turn before any answer shows NEED YOU', () => {
  const L = require('../flow-lib'); const s = { phase: 'questions', asked: true, answered: false, approvals: {} };
  assert.match(L.waiting(s), /questions page/); s.answered = true; assert.equal(L.waiting(s), null);
});
test('plan waits for the user: NEED YOU line is shown', () => {
  const dir = project(); at(dir, 'plan');
  assert.match(say(dir, 'hi').out, /NEED YOU: approve the plan page/);
});
test('/flow ok approves the plan only when the plan is what waits', () => {
  const dir = project(); at(dir, 'plan'); say(dir, '/flow ok');
  assert.equal(state(dir).approvals.plan, true);
  const d2 = project(); at(d2, 'questions'); say(d2, '/flow ok');
  assert.equal(state(d2).approvals.plan, false);
});
test('plain "ok" approves only while something waits', () => {
  const dir = project(); at(dir, 'plan'); say(dir, 'Ok i approve');
  assert.equal(state(dir).approvals.plan, true);
  const d2 = project(); at(d2, 'build'); say(d2, 'ok');
  assert.equal(state(d2).approvals.explain, false);
});
test('"ok but change X" is not an approval', () => {
  const dir = project(); at(dir, 'plan'); say(dir, 'ok but change task 2');
  assert.equal(state(dir).approvals.plan, false);
});
test('/flow ok on the explain page closes the flow', () => {
  const dir = project(); at(dir, 'explain'); say(dir, '/flow ok');
  assert.equal(state(dir).approvals.explain, true); assert.equal(state(dir).active, false);
});
test('/flow off pauses and /flow on resumes', () => {
  const dir = project(); at(dir, 'build'); say(dir, '/flow off');
  assert.equal(state(dir).paused, true); assert.doesNotMatch(say(dir, 'x').out, /\(Current\)/);
  say(dir, '/flow on'); assert.equal(state(dir).paused, false);
});
test('/flow type changes the type and its phases', () => {
  const dir = project(); cli(dir, 'start', 'feature', 'fix flaky login test'); say(dir, '/flow type bug');
  assert.equal(state(dir).type, 'bug'); assert.equal(state(dir).phase, 'questions'); assert.equal(state(dir).phases[1], 'reproduce');
});
test('/flow unlock unlocks the current task tests and keeps its red', () => {
  const dir = project(); at(dir, 'build'); const s = state(dir); s.tasks[0].redSeen = true; s.tasks[0].locked = true;
  require('./helper').L.writeState(dir, s); say(dir, '/flow unlock');
  assert.equal(state(dir).tasks[0].locked, false); assert.equal(state(dir).tasks[0].redSeen, true);
});
test('/flow <task> forces a start instruction', () => {
  const dir = project(); assert.match(say(dir, '/flow add export to csv').out, /MUST start the flow/);
});
test('a lone "." or "?" or "ok?" is not an approval', () => {
  for (const p of ['.', '?', 'ok?', 'ok so what about X']) { const dir = project(); at(dir, 'plan'); say(dir, p); assert.equal(state(dir).approvals.plan, false, p); }
  for (const p of ['ok', 'OK.', 'אוקיי', 'מאשר', 'ok i approve']) { const dir = project(); at(dir, 'plan'); say(dir, p); assert.equal(state(dir).approvals.plan, true, p); }
});
test('the turn message prints both command paths', () => { const dir = project(); cli(dir, 'start', 'bug', 'x'); assert.match(say(dir, 'go').out, /PAGE = node ".*skills\/flow\/build-page\.js"/); });

test('commands must be the whole message', () => {
  for (const p of ['/flow ok but first rename T2', '/flow ok?']) { const d = project(); at(d, 'plan'); say(d, p); assert.equal(state(d).approvals.plan, false, p); }
  const d = project(); at(d, 'build'); say(d, 'flow off the rails bug'); assert.equal(state(d).paused, false);
  for (const p of ['yes', 'כן']) { const d2 = project(); at(d2, 'plan'); say(d2, p); assert.equal(state(d2).approvals.plan, true, p); }
});
test('/flow stop closes the flow so a new one can start; /flow add adds a file to the current task', () => {
  const d = project(); at(d, 'build'); say(d, '/flow add src/helpers.js'); assert.ok(state(d).tasks[0].files.includes('src/helpers.js'));
  say(d, '/flow off'); say(d, '/flow stop'); assert.equal(state(d).active, false); assert.equal(cli(d, 'start', 'bug', 'next one').code, 0);
});
test('a question the flow asked is shown once with the answer, then cleared', () => {
  const d = project(); at(d, 'build', { needYou: 'tests still red' });
  assert.match(say(d, 'hello').out, /You had asked the user: "tests still red"/); assert.equal(state(d).needYou, null);
});
test('from a subfolder without CLAUDE_PROJECT_DIR the flow is still found', () => {
  const d = project(); cli(d, 'start', 'bug', 'x'); require('fs').mkdirSync(d + '/src/deep', { recursive: true });
  const cp = require('child_process'); const env = Object.assign({}, process.env); delete env.CLAUDE_PROJECT_DIR;
  const r = cp.spawnSync(process.execPath, [require('path').resolve(__dirname, '..', 'flow-state.js'), 'status'], { cwd: d + '/src/deep', encoding: 'utf8', env });
  assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /Reproduce/);
});

test('a stop and a question wait together: the turn text lists both and says what to type; a bare ok approves the STOP and leaves the question open', () => {
  const dir = project(); at(dir, 'plan'); cli(dir, 'need', 'Which page after login?');
  const shown = say(dir, '/flow add src/x.js').out; // a command: it neither approves nor answers
  assert.match(shown, /NEED YOU: 2 things wait/); assert.match(shown, /1\. Question: "Which page after login\?" — answer it in words/); assert.match(shown, /2\. Stop: approve the plan page \(\.flow\/plan\.html\) — `ok` approves the plan, it does not answer the question/);
  const r = say(dir, 'ok'); assert.match(r.out, /The user approved the plan/); assert.match(r.out, /Approved by the user's message: the plan/);
  const s = state(dir); assert.equal(s.approvals.plan, true); assert.equal(s.needYou, 'Which page after login?', 'the question is still open'); assert.ok(s.receipts.plan, 'receipt kept');
  assert.match(r.out, /Still open for the user: "Which page after login\?"/); assert.doesNotMatch(r.out, /This message is their answer/);
  assert.match(say(dir, '/flow add src/y.js').out, /NEED YOU: Which page after login\?/, 'shown again on the next turn');
  const a = say(dir, 'the dashboard'); assert.match(a.out, /This message is their answer/); assert.equal(state(dir).needYou, null);
});
test('a question alone: a plain ok is still its answer (nothing changes without a stop)', () => {
  const dir = project(); at(dir, 'build'); cli(dir, 'need', 'Keep the old route?');
  assert.match(say(dir, 'ok').out, /This message is their answer/); assert.equal(state(dir).needYou, null);
});

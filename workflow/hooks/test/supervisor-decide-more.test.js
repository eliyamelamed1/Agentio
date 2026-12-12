'use strict';
// T11, part 2: an open decision (STATE need, or a parked point) settled by the supervisor's verdict in .flow/SETTLE.md, then STATE
// settle: one verdict per point, a refusal final, only within the approved plan; what only the user can give stays parked for them.
const test = require('node:test'); const assert = require('node:assert'); const crypto = require('crypto');
const { fs, at, project, hook, cli, state, setState, TASKS, L } = require('./helper');

const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
const ROLE = fs.readFileSync(require('path').join(__dirname, '..', '..', '..', 'team', 'roles', 'codebase-owner.md'));
const POINT = 'which layout the invoice page uses: compact or wide';
const WHY = 'the plan asks for a readable invoice; compact fits the phone screen it names';
function write(d, who, type, rel, text) {
  const r = hook('flow-guard.js', d, Object.assign({ hook_event_name: 'PreToolUse', tool_name: 'Write', tool_input: { file_path: d + '/' + rel, content: text } }, who ? { agent_id: who } : {}, type ? { agent_type: type } : {}));
  if (r.code === 0) fs.writeFileSync(d + '/' + rel, text);
  return r;
}
/** A project in build with the role installed; T1 red; builder-1 wrote code (strong mode). */
function repo(config) {
  const d = project(); if (config) fs.writeFileSync(d + '/agentio.config.json', JSON.stringify(config));
  fs.mkdirSync(d + '/.claude/agents', { recursive: true }); fs.writeFileSync(d + '/.claude/agents/codebase-owner.md', ROLE);
  fs.writeFileSync(d + '/.claude/agentio-installed.json', JSON.stringify({ agents: ['codebase-owner'], hashes: { 'agents/codebase-owner.md': sha(ROLE) } }));
  fs.mkdirSync(d + '/src', { recursive: true }); fs.writeFileSync(d + '/src/login.js', '');
  at(d, 'build'); setState(d, { tasks: TASKS.map((t, i) => Object.assign({}, t, { redSeen: i === 0 })) });
  assert.equal(write(d, 'builder-1', 'builder', 'src/login.js', 'code').code, 0);
  return d;
}
const record = (d, o) => 'Reviewer: codebase-owner\nModel: test\nI did not write this.\nReviewed: plan ' + (o.plan || L.planHash(d)) + '\nPoint: ' + (o.point || POINT) + '\nVerdict: ' + (o.verdict || 'settle')
  + '\nAnswer: ' + (o.answer || 'the compact layout') + '\nWhy: ' + WHY + '\n';
const sign = (d, who, o) => assert.equal(write(d, who || 'sup-1', (o && o.type) || 'codebase-owner', '.flow/SETTLE.md', record(d, o || {})).code, 0);
function refused(d, words) { const r = cli(d, 'settle'); assert.notEqual(r.code, 0, r.out); assert.match(r.err, words); assert.equal((state(d).settled || []).length, 0); return r; }

test('an open question (STATE need) settled by the supervisor: the question is gone, the verdict kept with its reason', () => {
  const d = repo(); assert.equal(cli(d, 'need', POINT).code, 0); sign(d);
  const r = cli(d, 'settle'); assert.equal(r.code, 0, r.err); assert.match(r.out, /Settled by the supervisor/);
  const s = state(d); assert.equal(s.needYou, null); assert.equal(s.settled.length, 1);
  assert.deepEqual([s.settled[0].point, s.settled[0].answer, s.settled[0].why, s.settled[0].by], [POINT, 'the compact layout', WHY, 'sup-1']);
});
test('a parked product choice settled: off the parked list, its task no longer waits', () => {
  const d = repo(); assert.equal(cli(d, 'park', POINT, '--why', 'the plan names no layout for the invoice').code, 0); assert.equal(state(d).tasks[0].parked, true);
  sign(d); assert.equal(cli(d, 'settle').code, 0);
  assert.equal(state(d).parked.length, 0); assert.equal(state(d).tasks[0].parked, false);
});
test('a secret, an access, a push, spending or deleting data stays parked for the user', () => {
  for (const what of ['the password of the staging database', 'access to the payments dashboard', 'whether to push the branch to main', 'whether to spend money on a paid map service', 'whether to delete the old user records']) {
    const d = repo(); assert.equal(cli(d, 'park', what, '--why', 'only the user can answer this one').code, 0); sign(d, null, { point: what });
    refused(d, /only the user can give that/); assert.equal(state(d).parked.length, 1);
  }
});
test('a change to scope, files or acceptance is a plan change, not a decision', () => {
  const d = repo(); cli(d, 'need', POINT); sign(d, null, { answer: 'add a new task for a wide layout too' }); refused(d, /plan change/);
});
test('one verdict per point: a refusal is final, a retry by another run is refused', () => {
  const d = repo(); cli(d, 'need', POINT); sign(d, 'sup-1', { verdict: 'refuse' });
  // REVIEW-2: the refused question is parked for the user (STATE need can no longer clear or reword it), not left in needYou.
  const r = cli(d, 'settle'); assert.equal(r.code, 0, r.err); assert.match(r.out, /refused/); assert.equal(state(d).parked[0].what, POINT, 'it waits for the user');
  sign(d, 'sup-2'); const again = cli(d, 'settle'); assert.notEqual(again.code, 0); assert.match(again.err, /one verdict per point/);
  assert.equal(state(d).parked.length, 1); assert.equal(state(d).needYou, null);
});
test('refused: no open point quoted, another plan signed, another role, the switch off, no approved plan', () => {
  let d = repo(); sign(d); refused(d, /open point word for word/);
  d = repo(); cli(d, 'need', POINT); sign(d, null, { plan: 'a'.repeat(40) }); refused(d, /approved/);
  d = repo(); cli(d, 'need', POINT); sign(d, null, { type: 'builder' }); refused(d, /not codebase-owner/);
  d = repo({ flow: { supervisor: false } }); cli(d, 'need', POINT); sign(d); refused(d, /switched off/);
  d = repo(); cli(d, 'need', POINT); sign(d); assert.equal(cli(d, 'replan', '--start').code, 0); refused(d, /approved plan/);
});
test('the result page lists the settled decision first, with its reason and its answer', () => {
  const path = require('path'); const cp = require('child_process');
  const d = repo(); cli(d, 'need', POINT); sign(d); assert.equal(cli(d, 'settle').code, 0); setState(d, { phase: 'explain' });
  const x = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'skills', 'flow', 'test', 'fixtures', 'explain.json'), 'utf8'));
  const build = (sup) => { x.supervisor = sup; fs.writeFileSync(d + '/.flow/explain.json', JSON.stringify(x)); fs.rmSync(d + '/.flow/explain.html', { force: true });
    const r = cp.spawnSync(process.execPath, [path.join(__dirname, '..', '..', 'skills', 'flow', 'build-page.js'), 'explain', '--dir', d], { encoding: 'utf8' });
    let html = ''; try { html = fs.readFileSync(d + '/.flow/explain.html', 'utf8'); } catch (e) { /* none */ } return { code: r.status, err: r.stderr, html }; };
  assert.equal(build([]).code, 1, 'the verdict must be listed');
  const r = build([{ what: POINT, verdict: 'settle', why: WHY }]); assert.equal(r.code, 0, r.err);
  assert.match(r.html, /var X=\[\{"id":"sup"/); assert.ok(r.html.includes('Decision: ' + POINT) && r.html.includes('Decided: the compact layout') && r.html.includes(WHY));
});
test('the park text names the supervisor for a product choice; the locked-test refusal names the supervisor', () => {
  const d = repo(); const r = cli(d, 'park', POINT, '--why', 'the plan names no layout for the invoice'); assert.match(r.out, /supervisor may settle it/);
  assert.match(cli(d, 'park', 'the locked test is wrong', '--why', 'the test expects the wrong text').err, /the supervisor \(codebase-owner\) signs the fix/);
});

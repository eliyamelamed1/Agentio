'use strict';
// T11, part 3: a plan change approved by the supervisor for the user's own message, kept by the hooks (flow-turn: the replan nudge's
// condition), through the steps of the user's ok; each refusal (items a-f of the brief); the result page lists it first.
const test = require('node:test'); const assert = require('node:assert'); const crypto = require('crypto');
const path = require('path'); const cp = require('child_process');
const { fs, at, project, hook, cli, state, setState, say, page, TASKS, L, TRANSCRIPT } = require('./helper');

const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
const ROLE = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'team', 'roles', 'codebase-owner.md'));
const ASK = 'please also add a remember me box to the login form';
const T3 = { id: 'T3', title: 'remember me', files: ['src/remember.js'], tests: ['src/_tests/remember.test.js'] };
const WHY = 'the user asked for the remember me box; T3 adds exactly that and nothing else';
function write(d, who, type, rel, text) {
  const r = hook('flow-guard.js', d, Object.assign({ hook_event_name: 'PreToolUse', tool_name: 'Write', tool_input: { file_path: d + '/' + rel, content: text } }, who ? { agent_id: who } : {}, type ? { agent_type: type } : {}));
  if (r.code === 0) fs.writeFileSync(d + '/' + rel, text);
  return r;
}
/** A project in build (strong mode: builder-1 wrote code), the role installed, T1 red; the user wrote ASK (o.ask: other words). */
function repo(o) {
  o = o || {}; const d = project(); if (o.config) fs.writeFileSync(d + '/agentio.config.json', JSON.stringify(o.config));
  fs.mkdirSync(d + '/.claude/agents', { recursive: true }); fs.writeFileSync(d + '/.claude/agents/codebase-owner.md', ROLE);
  fs.writeFileSync(d + '/.claude/agentio-installed.json', JSON.stringify({ agents: ['codebase-owner'], hashes: { 'agents/codebase-owner.md': sha(ROLE) } }));
  fs.mkdirSync(d + '/src', { recursive: true }); fs.writeFileSync(d + '/src/login.js', '');
  at(d, 'build'); setState(d, { tasks: TASKS.map((t, i) => Object.assign({}, t, { redSeen: i === 0 })) });
  assert.equal(write(d, 'builder-1', 'builder', 'src/login.js', 'code').code, 0);
  if (o.ask !== null) said(d, o.ask || ASK);
  return d;
}
/** The user typed `text`: Claude Code's transcript holds it as a user entry (the supervisor's plan change checks it there), then the hook. */
function said(d, text) { fs.appendFileSync(TRANSCRIPT, JSON.stringify({ type: 'user', message: { role: 'user', content: text } }) + '\n'); return say(d, text); }
/** The agent's replan, checked: --start, the plan files, the page, a fresh plan critic, STATE replan. */
function changePlan(d, add) {
  const tasks = TASKS.concat(add || T3); assert.equal(cli(d, 'replan', '--start').code, 0);
  fs.writeFileSync(d + '/.flow/tasks.json', JSON.stringify(tasks));
  fs.writeFileSync(d + '/.flow/plan.json', JSON.stringify({ title: 'x', tasks: tasks.map((t) => ({ id: t.id, files: t.files.concat(t.tests) })) }));
  page(d);
  assert.equal(write(d, 'critic-1', 'definition-checker', '.flow/PLAN-CRITIC.md', 'Reviewer: definition-checker\nModel: test\nI did not write this.\nReviewed: plan ' + L.planHash(d) + '\n- no finding\n').code, 0);
  const r = cli(d, 'replan'); assert.equal(r.code, 0, r.err);
}
const record = (d, o) => 'Reviewer: codebase-owner\nModel: test\nI did not write this.\nReviewed: plan ' + (o.plan || L.planHash(d)) + '\nVerdict: ' + (o.verdict || 'approve') + '\nMessage sha256: ' + sha(o.msg || ASK)
  + '\nAdded: ' + (o.added || 'T3') + '\nChanged: none\nDropped: none\nWhy: ' + WHY + '\n> ' + (o.quote || o.msg || ASK) + '\n';
const sign = (d, o) => assert.equal(write(d, (o && o.who) || 'sup-1', (o && o.type) || 'codebase-owner', '.flow/REPLAN-OK.md', record(d, o || {})).code, 0);
function refused(d, words) { const r = cli(d, 'replan', '--supervisor'); assert.notEqual(r.code, 0, r.out); assert.match(r.err, words); assert.equal(state(d).approvals.plan, false); return r; }

test('the supervisor approves a plan change the user\'s own message asked for: applied like the user\'s ok, with its own receipt', () => {
  const d = repo(); assert.equal(state(d).userAsks[0].text, ASK); changePlan(d); sign(d);
  const r = cli(d, 'replan', '--supervisor'); assert.equal(r.code, 0, r.err); assert.match(r.out, /The supervisor approved the changed plan/);
  const s = state(d); assert.equal(s.approvals.plan, true); assert.equal(s.approvedPlan, L.planHash(d)); assert.equal(s.replan, undefined);
  assert.deepEqual(s.tasks.map((t) => t.id), ['T1', 'T2', 'T3']); assert.equal(s.tasks[0].redSeen, true, 'T1 keeps its red');
  assert.equal(s.receipts.supervisorPlan.by, 'sup-1'); assert.equal(s.receipts.plan, undefined, 'not the user\'s receipt');
  assert.deepEqual([s.superReplans[0].message, s.superReplans[0].added, s.superReplans[0].files], [ASK, ['T3'], ['src/remember.js', 'src/_tests/remember.test.js']]);
  assert.deepEqual(s.userPlan.map((t) => t.id), ['T1', 'T2'], 'the plan the user approved is kept');
});
test('a: only the user\'s words mid-work are kept: a /flow ok, an ok, three words are not', () => {
  const d = repo({ ask: null }); for (const p of ['/flow ok', 'ok', 'yes do it']) say(d, p);
  assert.equal((state(d).userAsks || []).length, 0);
  changePlan(d); sign(d, { msg: '/flow ok' }); refused(d, /no message of the user is kept/);
});
test('b: no message newer than the last plan approval; one message backs one plan change', () => {
  let d = repo(); setState(d, { receipts: { plan: { at: '2999-01-01T00:00:00.000Z' } } }); changePlan(d); sign(d); refused(d, /no message of the user is kept/);
  d = repo(); changePlan(d); sign(d); assert.equal(cli(d, 'replan', '--supervisor').code, 0);
  changePlan(d, Object.assign({}, T3, { id: 'T4', files: ['src/four.js'], tests: ['src/_tests/four.test.js'] })); sign(d, { added: 'T4', who: 'sup-2' }); refused(d, /no message of the user is kept/);
});
test('c: the record quotes the message word for word, names the plan and the added, changed and dropped tasks as they are', () => {
  let d = repo(); changePlan(d); sign(d, { quote: ASK + ' and a dark mode' }); refused(d, /word for word/);
  d = repo(); changePlan(d); sign(d, { added: 'none' }); refused(d, /Added:/);
  d = repo(); changePlan(d); sign(d, { plan: 'b'.repeat(40) }); refused(d, /another plan/);
  d = repo(); changePlan(d); sign(d, { msg: 'some words the user never wrote here' }); refused(d, /names no message/);
});
test('d: only a ready replan; a refusal waits for the user; another role or the switch off is refused', () => {
  let d = repo(); assert.equal(cli(d, 'replan', '--start').code, 0); refused(d, /ready/);
  d = repo(); changePlan(d); sign(d, { verdict: 'refuse' }); const r = cli(d, 'replan', '--supervisor'); assert.equal(r.code, 0, r.err); assert.match(r.out, /refused this plan change.*waits for the user/s);
  assert.equal(state(d).approvals.plan, false); sign(d, { who: 'sup-2' }); refused(d, /one verdict per point|no message/);
  d = repo(); changePlan(d); sign(d, { type: 'builder' }); refused(d, /not codebase-owner/);
  d = repo({ config: { flow: { supervisor: false } } }); changePlan(d); sign(d); refused(d, /switched off/);
});
test('e: never the first plan approval, a changed kit, a check file, a kit file or a glob', () => {
  let d = project(); at(d, 'plan'); assert.notEqual(cli(d, 'replan', '--supervisor').code, 0);
  d = repo(); changePlan(d); sign(d); setState(d, { kitChanged: 'hooks/flow-guard.js' }); refused(d, /kit changed/);
  for (const f of ['package.json', '.claude/agents/mine.md', 'src/**']) {
    d = repo(); changePlan(d, Object.assign({}, T3, { files: [f] })); sign(d); const r = refused(d, new RegExp('the changed plan adds ' + f.replace(/[.*]/g, '\\$&') + '.*waits for the user'));
    if (f.startsWith('.claude')) assert.match(r.err, /adds \.claude\/agents\/mine\.md: \.claude\/ is the running copy of the kit/, 'the refusal quoted whole, not cut at its first "."');
  }
});
const FX = path.join(__dirname, '..', '..', 'skills', 'flow', 'test', 'fixtures', 'explain.json');
function buildExplain(d, sup) {
  const x = JSON.parse(fs.readFileSync(FX, 'utf8')); if (sup) x.supervisor = sup; fs.writeFileSync(d + '/.flow/explain.json', JSON.stringify(x));
  fs.rmSync(d + '/.flow/explain.html', { force: true });
  const r = cp.spawnSync(process.execPath, [path.join(__dirname, '..', '..', 'skills', 'flow', 'build-page.js'), 'explain', '--dir', d], { encoding: 'utf8', env: process.env });
  let html = ''; try { html = fs.readFileSync(d + '/.flow/explain.html', 'utf8'); } catch (e) { /* not built */ }
  return { code: r.status, err: r.stderr, html };
}
test('the result page lists the supervisor\'s plan change first, with the message, its tasks and the files added; explain refuses another list', () => {
  const d = repo(); changePlan(d); sign(d); assert.equal(cli(d, 'replan', '--supervisor').code, 0); setState(d, { phase: 'explain' });
  let r = buildExplain(d, null); assert.equal(r.code, 1); assert.match(r.err, /supervisor:/);
  r = buildExplain(d, [{ what: ASK, verdict: 'approve', why: 'another reason' }]); assert.equal(r.code, 1);
  r = buildExplain(d, [{ what: ASK, verdict: 'approve', why: WHY }]); assert.equal(r.code, 0, r.err);
  assert.match(r.html, /var X=\[\{"id":"sup"/, 'first');
  assert.ok(r.html.includes('Plan change, your words: ' + ASK) && r.html.includes('src/remember.js') && r.html.includes('Tasks added: T3'), 'message, files, tasks');
  assert.match(cli(d, 'status').out, /"verdict":"approve"/);
});

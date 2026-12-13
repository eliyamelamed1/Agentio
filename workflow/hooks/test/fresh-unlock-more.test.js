'use strict';
// T4, the rest of the cases (fresh-unlock.test.js holds the two locked ones): who may sign an unlock, once per test, only the exact
// signed text is written, the test is sealed again after the fix, the timeline, the result page, STATE status and /flow unlock.
const test = require('node:test'); const assert = require('node:assert'); const crypto = require('crypto');
const path = require('path'); const cp = require('child_process');
const { fs, at, project, hook, bash, cli, state, setState, say, TASKS, L } = require('./helper');
const T = require('../flow-timeline'); const S = require('../flow-seal');

const TEST = 'src/_tests/login.test.js'; const OLD = 'old test text\n'; const NEW = 'new test text\n';
const WHY = 'the test expects the wrong text; the fix keeps every check it makes';
const HEADING = 'Tests I fixed after they were locked (a second agent approved each)';
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
const t1 = (d) => state(d).tasks.find((t) => t.id === 'T1');
/** A write through the guard as an agent (who null: the main agent); the file lands only when the guard lets it through. */
function write(d, who, rel, text, type) {
  const r = hook('flow-guard.js', d, Object.assign({ hook_event_name: 'PreToolUse', tool_name: 'Write', tool_input: { file_path: d + '/' + rel, content: text } }, who ? { agent_id: who } : {}, type ? { agent_type: type } : {}));
  if (r.code === 0) fs.writeFileSync(d + '/' + rel, text);
  return r;
}
/** An Edit through the guard; applied to the file only when the guard lets it through. */
function editTool(d, who, rel, from, to) {
  const r = hook('flow-guard.js', d, { hook_event_name: 'PreToolUse', agent_id: who, tool_name: 'Edit', tool_input: { file_path: d + '/' + rel, old_string: from, new_string: to } });
  if (r.code === 0) fs.writeFileSync(d + '/' + rel, fs.readFileSync(d + '/' + rel, 'utf8').replace(from, to));
  return r;
}
/** A plain repo in build, T1 red and locked; builder-1 wrote src/login.js (none in weak mode: no write carried an agent id). The owner
 *  wrote flow.agentUnlock: true (on by default since T11; early-review-fixes.test.js has the off cases). The signer is the supervisor:
 *  agent type codebase-owner (supervisor-unlock-more.test.js has the role checks). */
function repo(opts) {
  const d = project(); fs.writeFileSync(d + '/agentio.config.json', JSON.stringify({ flow: { agentUnlock: true } })); fs.mkdirSync(d + '/src/_tests', { recursive: true }); fs.writeFileSync(d + '/' + TEST, OLD); fs.writeFileSync(d + '/src/login.js', '');
  at(d, 'build'); setState(d, { tasks: TASKS.map((t, i) => Object.assign({}, t, { redSeen: i === 0, locked: i === 0 })) });
  assert.equal(write(d, opts && opts.weak ? null : 'builder-1', 'src/login.js', 'code').code, 0);
  return d;
}
const record = (o) => 'Reviewer: ' + (o.role || 'codebase-owner') + '\nModel: test\nI did not write this.\nReviewed: tests ' + (o.old || sha(OLD)) + '\nTest: ' + (o.test || TEST) + '\nVerdict: open\nNew text sha256: ' + (o.sha || sha(NEW)) + '\nWhy: ' + (o.why || WHY) + '\nLines:\n- old test text\n+ new test text\n';
function sign(d, who, o) { const r = write(d, who, '.flow/UNLOCK-T1.md', record(o || {}), who ? 'codebase-owner' : null); assert.equal(r.code, 0, r.err); }
/** STATE unlock refused: exit not 0, the reason, and no unlock recorded (beyond `keep` earlier ones). */
function refused(d, words, file, keep) {
  const r = cli(d, 'unlock', file || TEST);
  assert.notEqual(r.code, 0, 'expected a refusal\n' + r.out); assert.match(r.err, words, r.err);
  assert.equal((state(d).unlocks || []).length, keep || 0, 'nothing recorded');
  return r;
}
const unlocked = (d) => { sign(d, 'fresh-2'); const r = cli(d, 'unlock', TEST); assert.equal(r.code, 0, r.err); return r; };

test('refused: the writer of the code signs, the main agent signs, a role that does not review tests signs', () => {
  let d = repo(); sign(d, 'builder-1'); refused(d, /builder-1.*supervisor/s);
  d = repo(); sign(d, null); refused(d, /main agent/);
  d = repo(); sign(d, 'fresh-2', { role: 'builder' }); refused(d, /builder.*tests/s);
});
test('refused in weak mode (the hooks named no agent), and it says why', () => {
  const d = repo({ weak: true }); sign(d, null); refused(d, /weak mode/i);
});
test('refused: a record changed outside its recorded Write, a stale hash, another test named, no real why, no change', () => {
  let d = repo(); sign(d, 'fresh-2'); fs.writeFileSync(d + '/.flow/UNLOCK-T1.md', record({ sha: sha('other\n') })); refused(d, /Write tool/);
  d = repo(); sign(d, 'fresh-2', { old: sha('older text\n') }); refused(d, /stale|text now/i);
  d = repo(); sign(d, 'fresh-2', { test: 'src/_tests/other.test.js' }); refused(d, /Test:/);
  d = repo(); sign(d, 'fresh-2', { why: 'wrong' }); refused(d, /Why:/);
  d = repo(); sign(d, 'fresh-2', { sha: sha(OLD) }); refused(d, /same|no change|changes nothing/i);
  d = repo(); refused(d, /UNLOCK-T1\.md.*missing|missing.*UNLOCK-T1\.md/s);
});
test('refused: a second unlock of the same test', () => {
  const d = repo(); unlocked(d); sign(d, 'fresh-3'); refused(d, /already/i, TEST, 1);
});
test('refused: a test that is not locked, a file that is no test of the plan, the wrong phase, an open replan', () => {
  let d = repo(); setState(d, { tasks: TASKS.map((t) => Object.assign({}, t, { redSeen: true, locked: false })) }); sign(d, 'fresh-2'); refused(d, /not locked/i);
  d = repo(); sign(d, 'fresh-2'); refused(d, /src\/login\.js/, 'src/login.js');
  d = repo(); sign(d, 'fresh-2'); setState(d, { phase: 'review' }); refused(d, /tests, build, verify (and|or) simplify/);
  d = repo(); sign(d, 'fresh-2'); assert.equal(cli(d, 'replan', '--start').code, 0); refused(d, /replan/i);
});
test('the fix: only the signed text is written, by Write or Edit; another text and a shell write are blocked', () => {
  const d = repo(); unlocked(d);
  assert.equal(S.check(d, state(d)).length, 0, 'no broken seal while the fix waits');
  assert.equal(write(d, 'builder-1', TEST, 'other text\n').code, 2, 'another text');
  assert.equal(editTool(d, 'builder-1', TEST, 'old', 'wrong').code, 2, 'an edit to another text');
  assert.equal(bash(d, 'echo x > ' + TEST).code, 2, 'a shell write');
  assert.equal(fs.readFileSync(d + '/' + TEST, 'utf8'), OLD);
  const r = editTool(d, 'builder-1', TEST, 'old', 'new'); assert.equal(r.code, 0, r.err);
  assert.equal(fs.readFileSync(d + '/' + TEST, 'utf8'), NEW);
});
test('a Write of the exact signed text is let through too', () => {
  const d = repo(); unlocked(d); const r = write(d, 'builder-1', TEST, NEW); assert.equal(r.code, 0, r.err);
});
test('after the fix the test is sealed again with its new text and stays locked; it opens no second time', () => {
  const d = repo(); unlocked(d); assert.equal(write(d, 'builder-1', TEST, NEW).code, 0);
  assert.deepEqual(S.check(d, state(d)), [], 'no SEAL BROKEN, no "seal ok" needed');
  assert.equal(L.readJson(S.sealPath(d), {}).tests.T1[TEST].h, sha(NEW), 'the seal holds the new text');
  assert.equal(t1(d).locked, true, 'still locked');
  assert.equal(write(d, 'builder-1', TEST, NEW).code, 2, 'a second write, same text');
  assert.equal(write(d, 'builder-1', TEST, 'again\n').code, 2, 'a second write, other text');
  fs.writeFileSync(d + '/' + TEST, OLD); assert.deepEqual(S.check(d, state(d)), [TEST], 'the old text back is a broken seal');
});
test('the timeline has the unlock', () => {
  const d = repo(); unlocked(d);
  assert.ok(T.read(d).some((e) => e.k === 'unlock' && e.test === TEST && e.task === 'T1'));
});
test('STATE status lists the unlock with its why and its signer', () => {
  const d = repo(); unlocked(d); const r = cli(d, 'status'); assert.equal(r.code, 0, r.err);
  assert.ok(r.out.includes(TEST) && r.out.includes(WHY) && r.out.includes('fresh-2'), r.out);
});
const FX = path.join(__dirname, '..', '..', 'skills', 'flow', 'test', 'fixtures', 'explain.json');
/** The result page with these unlocks; the supervisor's verdicts (T11) listed as STATE status prints them. */
function buildExplain(d, unlocks) {
  const x = JSON.parse(fs.readFileSync(FX, 'utf8')); if (unlocks) x.unlocks = unlocks; const st = state(d);
  if ((st.unlocks || []).length) x.supervisor = [{ what: TEST, verdict: 'open', why: WHY }];
  fs.writeFileSync(d + '/.flow/explain.json', JSON.stringify(x));
  fs.rmSync(d + '/.flow/explain.html', { force: true });
  const r = cp.spawnSync(process.execPath, [path.join(__dirname, '..', '..', 'skills', 'flow', 'build-page.js'), 'explain', '--dir', d], { encoding: 'utf8', env: process.env });
  let html = ''; try { html = fs.readFileSync(d + '/.flow/explain.html', 'utf8'); } catch (e) { /* not built */ }
  return { code: r.status, err: r.stderr, html };
}
test('PAGE explain: refused without the unlocks as recorded; built with them under the plain heading, first when there is no extra file', () => {
  const n = repo(); setState(n, { phase: 'explain' }); let r = buildExplain(n, null); assert.equal(r.code, 0, r.err); assert.ok(!r.html.includes(HEADING));
  const d = repo(); unlocked(d); setState(d, { phase: 'explain' });
  r = buildExplain(d, null); assert.equal(r.code, 1); assert.match(r.err, /unlocks/); assert.ok(r.err.includes(TEST), r.err);
  r = buildExplain(d, [{ test: TEST, why: 'another reason' }]); assert.equal(r.code, 1, 'the why must match the record');
  r = buildExplain(d, [{ test: TEST, why: WHY }, { test: 'src/_tests/never.test.js', why: WHY }]); assert.equal(r.code, 1, 'no unlock the state lacks');
  r = buildExplain(d, [{ test: TEST, why: WHY }]); assert.equal(r.code, 0, r.err);
  assert.ok(r.html.includes(HEADING) && r.html.includes(TEST) && r.html.includes(WHY));
  assert.match(r.html, /var X=\[\{"id":"sup".*?\},\{"id":"unl"/s, 'right after the supervisor\'s verdicts (T11), with no extra file before it');
});
test('the user\'s /flow unlock still opens the current task\'s tests', () => {
  const d = repo(); say(d, '/flow unlock'); assert.equal(t1(d).locked, false);
  assert.equal(write(d, 'builder-1', TEST, 'anything\n').code, 0);
});

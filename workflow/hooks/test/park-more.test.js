'use strict';
// T6, more cases beside the locked park.test.js: what the flow itself owns is never parked, the parked task is not done, parking
// never lets a red turn end, and the result page opens with the parked points.
const test = require('node:test'); const assert = require('node:assert');
const path = require('path'); const cp = require('child_process');
const { fs, project, cli, hook, state, setState, say, at } = require('./helper');
const T = require('../flow-timeline');

const WHAT = 'the password of the staging database';
const WHY = 'only you hold the staging database password';
const HEADING = 'Needs you (I finished everything else first)';
const repo = (phase) => { const d = project(); at(d, phase || 'build'); return d; };
const park = (d, what, why, ...more) => cli(d, 'park', what, '--why', why, ...more);
/** A refusal: exit not 0, one plain line naming the cause, and nothing parked. */
function refused(d, what, why, words) {
  const r = park(d, what, why);
  assert.notEqual(r.code, 0, what + ' / ' + why + ': expected a refusal\n' + r.out);
  assert.equal(r.err.trim().split('\n').length, 1, 'one line\n' + r.err); assert.doesNotMatch(r.err, /usage:/, 'a refusal, not the usage');
  assert.match(r.err, words, what + ' / ' + why + '\n' + r.err);
  assert.equal((state(d).parked || []).length, 0, 'nothing parked');
  assert.ok(!state(d).needYou, 'no question for the user');
}

test('refused: what the flow itself owns (red or failing checks, a locked test, a file not in the plan, an alarm, the guard, a review)', () => {
  const d = repo();
  refused(d, 'the tests are red after my change', WHY, /red|fail/i);
  refused(d, 'the failing lint check on login', WHY, /red|fail/i);
  refused(d, 'the login tests fail on this machine', WHY, /red|fail/i);
  refused(d, 'the locked test of T1 is wrong', WHY, /STATE unlock/);
  refused(d, 'permission to unlock the login test', WHY, /STATE unlock/);
  refused(d, 'src/other.js is not in the plan', WHY, /STATE extra/);
  refused(d, 'the seal of the login tests broke', WHY, /seal|kit|scope/i);
  refused(d, 'the kit changed during this flow', WHY, /seal|kit|scope/i);
  refused(d, 'the scope alarm on the login task', WHY, /seal|kit|scope/i);
  refused(d, 'the guard stops my write to the hook', WHY, /guard|blocked/i);
  refused(d, 'my edit of src/login.js is blocked', WHY, /guard|blocked/i);
  refused(d, 'a review finding I do not agree with', WHY, /review/i);
  refused(d, WHAT, 'because the tests fail without it', /red|fail/i);
});
test('refused: a what or a why shorter than 15 characters, a missing --why, an unknown task', () => {
  const d = repo();
  refused(d, 'a password', WHY, /15 characters/);
  refused(d, WHAT, 'only you', /15 characters/);
  const r = cli(d, 'park', WHAT); assert.notEqual(r.code, 0); assert.match(r.err, /--why/); assert.equal((state(d).parked || []).length, 0);
  const t = park(d, WHAT, WHY, '--task', 'T9'); assert.notEqual(t.code, 0); assert.match(t.err, /T9/); assert.equal((state(d).parked || []).length, 0);
});
test('allowed in tests, build, verify and simplify; refused in the plan and review phases', () => {
  for (const phase of ['tests', 'verify', 'simplify']) { const d = repo(phase); assert.equal(park(d, WHAT, WHY).code, 0, phase); assert.equal(state(d).parked.length, 1, phase); }
  for (const phase of ['plan', 'review']) refused(repo(phase), WHAT, WHY, /tests, build, verify and simplify/);
});
test('the timeline gets a park event, with the time on the record', () => {
  const d = repo(); assert.equal(park(d, WHAT, WHY).code, 0);
  assert.ok(T.read(d).some((e) => e.k === 'park' && e.task === 'T1'), 'the park event');
  assert.ok(!Number.isNaN(Date.parse(state(d).parked[0].at)), 'the time');
});
test('the parked task is marked parked: the current one by default, or the one --task names', () => {
  const d = repo(); assert.equal(park(d, WHAT, WHY).code, 0);
  let s = state(d); assert.equal(s.tasks.find((t) => t.id === 'T1').parked, true); assert.ok(!s.tasks.find((t) => t.id === 'T2').parked);
  assert.equal(park(d, 'an access key for the mail service', WHY, '--task', 'T2').code, 0);
  s = state(d); assert.equal(s.tasks.find((t) => t.id === 'T2').parked, true); assert.equal(s.parked[1].task, 'T2');
});
test('tests red and a parked point: the Stop hook still blocks the turn, as without it', () => {
  const d = repo(); assert.equal(park(d, WHAT, WHY).code, 0);
  for (const round of [1, 2]) {
    const r = hook('flow-proof.js', d, { hook_event_name: 'Stop', session_id: 's-park' });
    assert.equal(r.code, 2, 'round ' + round + '\n' + r.err); assert.match(r.err, /checks are red/i);
  }
  assert.ok(!state(d).needYou);
});
test('STATE status lists the parked points; the per-turn text says nothing new', () => {
  const d = repo(); assert.equal(park(d, WHAT, WHY).code, 0);
  const r = cli(d, 'status'); assert.equal(r.code, 0, r.err);
  assert.match(r.out, /Parked/i); assert.ok(r.out.includes(WHAT) && r.out.includes(WHY) && r.out.includes('T1'), r.out);
  const t = say(d, 'go on'); assert.ok(!(t.out + t.err).includes(WHAT), 'not in the turn text');
});
const FX = path.join(__dirname, '..', '..', 'skills', 'flow', 'test', 'fixtures', 'explain.json');
function buildExplain(d, patch) {
  const x = Object.assign(JSON.parse(fs.readFileSync(FX, 'utf8')), patch || {}); fs.writeFileSync(d + '/.flow/explain.json', JSON.stringify(x));
  fs.rmSync(d + '/.flow/explain.html', { force: true });
  const r = cp.spawnSync(process.execPath, [path.join(__dirname, '..', '..', 'skills', 'flow', 'build-page.js'), 'explain', '--dir', d], { encoding: 'utf8', env: process.env });
  let html = ''; try { html = fs.readFileSync(d + '/.flow/explain.html', 'utf8'); } catch (e) { /* not built */ }
  return { code: r.status, err: r.stderr, html };
}
test('PAGE explain: refused without the parked points as recorded; built with them, shown first, above the extra files', () => {
  const d = repo(); assert.equal(park(d, WHAT, WHY).code, 0);
  assert.equal(cli(d, 'extra', 'src/other.js', 'the login form needs the shared validator').code, 0);
  const extras = state(d).extras.map((e) => ({ file: e.file, why: e.why }));
  setState(d, { phase: 'explain' });
  let r = buildExplain(d, { extras }); assert.equal(r.code, 1); assert.match(r.err, /parked/); assert.ok(r.err.includes(WHAT)); assert.equal(r.html, '');
  r = buildExplain(d, { extras, parked: [{ what: WHAT, why: 'another reason for it' }] }); assert.equal(r.code, 1, 'the why must match the record');
  r = buildExplain(d, { extras, parked: [{ what: WHAT, why: WHY }, { what: 'a point never parked here', why: WHY }] }); assert.equal(r.code, 1, 'no point the state lacks'); assert.match(r.err, /never parked here/);
  r = buildExplain(d, { extras, parked: [{ what: WHAT, why: WHY }] }); assert.equal(r.code, 0, r.err);
  assert.ok(r.html.includes(HEADING), 'the plain heading'); assert.match(r.html, /var X=\[\{"id":"park"/, 'the parked points come first');
  assert.ok(r.html.indexOf('"id":"park"') < r.html.indexOf('"id":"ext"'), 'above the extra files');
  assert.ok(r.html.includes(WHAT) && r.html.includes(WHY));
  assert.match(r.html, /T1[^"]*not finished: waits for you/, 'the parked task is not done');
});
test('the docs: SKILL.md says park first, STATE need only when no task can move; pages.md has "parked"; the usage names park', () => {
  const skill = fs.readFileSync(path.join(__dirname, '..', '..', 'skills', 'flow', 'SKILL.md'), 'utf8');
  assert.match(skill, /STATE park/); assert.match(skill, /STATE need[^\n]*only when no task can move/);
  assert.match(fs.readFileSync(path.join(__dirname, '..', '..', 'skills', 'flow', 'pages.md'), 'utf8'), /"parked": \[\{ "what", "why" \}\]/);
  const u = cli(repo(), 'nonsense'); assert.match(u.err, /park "<what>" --why "<why>"/); assert.match(u.err, /park first/i);
});

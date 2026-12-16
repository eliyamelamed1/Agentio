'use strict';
// T3: a file the approved plan missed is recorded by the agent with its reason (STATE extra <file> "<why>"), opened for the current
// task, and shown first at the final approval; never a call to the user. The files that check the agent's own work and the hard
// locks are never opened that way (else an agent could record the test runner as an extra file and switch the checks off).
const test = require('node:test'); const assert = require('node:assert');
const path = require('path'); const cp = require('child_process');
const { fs, at, project, edit, cli, state, setState, say, TASKS } = require('./helper');
const T = require('../flow-timeline');

const WHY = 'the login form needs the shared validator';
const HEADING = 'Extra files I changed (not in the plan you approved)';
/** A plain repo in the given phase (build by default), task T1 (src/login.js) current and red seen. */
function repo(phase, patch) {
  const d = project(); fs.mkdirSync(d + '/src/_tests', { recursive: true });
  fs.writeFileSync(d + '/src/login.js', ''); fs.writeFileSync(d + '/src/_tests/login.test.js', '');
  at(d, phase || 'build'); setState(d, Object.assign({ tasks: TASKS.map((t, i) => Object.assign({}, t, { redSeen: i === 0 })), current: 'T1' }, patch || {}));
  return d;
}
const t1 = (d) => state(d).tasks.find((t) => t.id === 'T1');
/** A refusal: exit not 0, one clear line with the reason, and nothing recorded or opened. */
function refused(d, file, why, words) {
  const before = JSON.stringify(t1(d).files);
  const r = cli(d, 'extra', file, why || WHY);
  assert.notEqual(r.code, 0, file + ': expected a refusal\n' + r.out);
  if (words) assert.match(r.err, words, file + ': the reason\n' + r.err);
  assert.equal(JSON.stringify(t1(d).files), before, file + ': the task\'s files are unchanged');
  assert.equal((state(d).extras || []).length, 0, file + ': nothing recorded');
  return r;
}

test('build: a file outside the task is blocked, and the block names STATE extra', () => {
  const d = repo(); const r = edit(d, 'src/other.js');
  assert.equal(r.code, 2, r.err);
  assert.match(r.err, /record it with .*extra src\/other\.js "<why>" and go on/);
});
test('STATE extra opens the file for the current task, records it with its reason and the timeline; the plan files do not change', () => {
  const d = repo(); const plan = fs.readFileSync(d + '/.flow/plan.json', 'utf8'); const tasks = fs.readFileSync(d + '/.flow/tasks.json', 'utf8');
  const r = cli(d, 'extra', 'src/other.js', WHY); assert.equal(r.code, 0, r.err);
  assert.match(r.out, /src\/other\.js/);
  assert.equal(edit(d, 'src/other.js').code, 0, 'the same write is now allowed');
  const s = state(d); assert.ok(t1(d).files.includes('src/other.js'), 'in the current task\'s files');
  assert.equal(s.extras.length, 1); assert.deepEqual({ file: s.extras[0].file, why: s.extras[0].why, task: s.extras[0].task }, { file: 'src/other.js', why: WHY, task: 'T1' });
  assert.ok(!Number.isNaN(Date.parse(s.extras[0].at)), 'with the time');
  assert.ok(T.read(d).some((e) => e.k === 'extra' && e.file === 'src/other.js'), 'the timeline has the extra event');
  assert.equal(fs.readFileSync(d + '/.flow/plan.json', 'utf8'), plan); assert.equal(fs.readFileSync(d + '/.flow/tasks.json', 'utf8'), tasks);
});
test('STATE extra works in tests, verify and simplify too; a file already in the task: said so, nothing recorded', () => {
  for (const phase of ['tests', 'verify', 'simplify']) {
    const d = repo(phase); assert.equal(cli(d, 'extra', 'src/other.js', WHY).code, 0, phase); assert.equal(state(d).extras.length, 1, phase);
  }
  const d = repo(); const r = cli(d, 'extra', 'src/login.js', WHY);
  assert.equal(r.code, 0, r.err); assert.match(r.out, /already/i); assert.equal((state(d).extras || []).length, 0);
});
test('refused: the files that check the agent\'s own work and the hard locks, each with its reason', () => {
  const d = repo();
  refused(d, 'src/workflow/hooks/flow-guard.js', null, /flow-guard\.js.*refused.*hook/i);
  refused(d, 'src/guards/launch.js', null, /guards\/launch\.js.*refused.*guard/i);
  refused(d, 'run-tests.js', null, /run-tests\.js.*refused.*test runner/i);
  refused(d, 'install.js', null, /install\.js.*refused.*installer/i);
  refused(d, '.claude/hooks/flow-guard.js', null, /\.claude\/hooks\/flow-guard\.js.*refused.*\.claude/i);
  refused(d, '.flow/plan.json', null, /\.flow\/plan\.json.*refused.*plan.*approved/i);
  refused(d, '.flow/LATER.md', null, /\.flow\/LATER\.md.*refused.*\.flow/i);
  refused(d, 'agentio.config.json', null, /agentio\.config\.json.*refused.*config/i);
  refused(d, 'package.json', null, /package\.json.*refused/i);
  refused(d, 'src/evals/check.js', null, /evals\/check\.js.*refused.*eval/i);
  refused(d, 'src/evals/baseline.json', null, /evals\/baseline\.json.*refused.*eval/i);
  refused(d, 'src/scripts/install/copy.js', null, /scripts\/install\/copy\.js.*refused.*install/i);
  refused(d, 'src/workflow/hooks/test/helper.js', null, /helper\.js.*refused/i);
  refused(d, 'test/installed/helper.js', null, /helper\.js.*refused.*test helper/i);
  for (const r of [refused(d, 'run-tests.js'), refused(d, 'install.js')]) assert.match(r.err, /LATER\.md/, 'what to do instead');
});
test('refused: a locked test', () => {
  const d = repo('build', { tasks: TASKS.map((t, i) => Object.assign({}, t, { redSeen: i === 0, locked: i === 0 })) });
  refused(d, 'src/_tests/login.test.js', null, /login\.test\.js.*refused.*locked/i);
});
test('refused: a glob, a folder, a path with .., a path outside the project, a reason under 10 characters', () => {
  const d = repo(); fs.mkdirSync(d + '/src/lib');
  refused(d, 'src/*.js', null, /one file.*glob|glob.*one file/i);
  refused(d, 'src/lib', null, /folder/i);
  refused(d, 'src/../../x.js', null, /\.\./);
  refused(d, '../x.js', null, /\.\./);
  refused(d, path.dirname(d) + '/elsewhere.js', null, /inside the project/i);
  refused(d, 'src/other.js', 'too short', /10 characters/);
  refused(d, 'src/other.js', ' ', /10 characters/);
});
test('refused: an open replan, and the plan phase', () => {
  const d = repo(); assert.equal(cli(d, 'replan', '--start').code, 0);
  const p = project(); at(p, 'plan');
  refused(d, 'src/other.js', null, /replan is open/i);
  const r = cli(p, 'extra', 'src/other.js', WHY);
  assert.notEqual(r.code, 0); assert.match(r.err, /tests, build, verify and simplify/); assert.equal((state(p).extras || []).length, 0);
});
test('refused: a file a flow.checkFiles glob of the project config names', () => {
  const d = repo(); fs.writeFileSync(d + '/agentio.config.json', JSON.stringify({ flow: { checkFiles: ['config/ci/**'] } }));
  assert.equal(cli(d, 'status').code, 0, 'the config does not upset the flow');
  refused(d, 'config/ci/check.yml', null, /config\/ci\/check\.yml.*refused.*flow\.checkFiles/i);
  assert.equal(cli(d, 'extra', 'config/app.yml', WHY).code, 0, 'a file no glob names is fine');
});
const FX = path.join(__dirname, '..', '..', 'skills', 'flow', 'test', 'fixtures', 'explain.json');
function buildExplain(d, extras) {
  const x = JSON.parse(fs.readFileSync(FX, 'utf8')); if (extras) x.extras = extras; fs.writeFileSync(d + '/.flow/explain.json', JSON.stringify(x));
  fs.rmSync(d + '/.flow/explain.html', { force: true });
  const r = cp.spawnSync(process.execPath, [path.join(__dirname, '..', '..', 'skills', 'flow', 'build-page.js'), 'explain', '--dir', d], { encoding: 'utf8', env: process.env });
  let html = ''; try { html = fs.readFileSync(d + '/.flow/explain.html', 'utf8'); } catch (e) { /* not built */ }
  return { code: r.status, err: r.stderr, html };
}
test('PAGE explain: refused without the extras exactly as recorded; built with them, shown first under the plain heading', () => {
  const n = repo(); setState(n, { phase: 'explain' }); let r = buildExplain(n, null); assert.equal(r.code, 0, 'no extras: the page is as before\n' + r.err); assert.ok(!r.html.includes(HEADING));
  const d = repo(); assert.equal(cli(d, 'extra', 'src/other.js', WHY).code, 0); setState(d, { phase: 'explain' });
  r = buildExplain(d, null); assert.equal(r.code, 1); assert.match(r.err, /extras/); assert.match(r.err, /src\/other\.js/); assert.equal(r.html, '');
  r = buildExplain(d, [{ file: 'src/other.js', why: 'another reason' }]); assert.equal(r.code, 1, 'the reason must match the record'); assert.match(r.err, /src\/other\.js/);
  r = buildExplain(d, [{ file: 'src/other.js', why: WHY }, { file: 'src/never.js', why: 'never recorded as extra' }]); assert.equal(r.code, 1, 'no extra the state lacks'); assert.match(r.err, /src\/never\.js/);
  r = buildExplain(d, [{ file: 'src/other.js', why: WHY }]); assert.equal(r.code, 0, r.err);
  assert.ok(r.html.includes(HEADING), 'the plain heading'); assert.match(r.html, /var X=\[\{"id":"ext"/, 'the extras come first');
  assert.ok(r.html.includes('src/other.js') && r.html.includes(WHY));
});
test('STATE status lists the extra files with their reasons', () => {
  const d = repo(); assert.equal(cli(d, 'extra', 'src/other.js', WHY).code, 0);
  const r = cli(d, 'status'); assert.equal(r.code, 0, r.err);
  assert.match(r.out, /Extra files/); assert.ok(r.out.includes('src/other.js') && r.out.includes(WHY), r.out);
});
test('/flow add, the user\'s command, still adds a file to the current task', () => {
  const d = repo(); say(d, '/flow add src/more.js'); assert.ok(t1(d).files.includes('src/more.js'));
  assert.equal(edit(d, 'src/more.js').code, 0);
});

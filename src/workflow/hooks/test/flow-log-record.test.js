'use strict';
// T1 (flow logs): the record shows where and why a flow stopped. Driven the way a user drives it: the launcher's Stop ends a turn, the
// next prompt ends the wait, "flow stop" closes the flow early, and the record lands in the project's docs/flow-stats/.
//  - Each wait carries its step and its cause; a wait outside the three planned stops is listed as an unplanned stop.
//  - A flow the user stops early leaves its record (closed: stopped).
//  - The record names the way, the project's kind (from its files, or flow.projectKind in the config), its languages and size, and
//    the texts to learn from (task, plan summary, agreed lines, decision record, advice, lessons, pace changes), each line capped.
const test = require('node:test'); const assert = require('node:assert');
const { fs, path, project, config, cli, stop, say, state, setState, L, TASKS, atPlan, tmp, ROOT } = require('../../../guards/test/helper');
const ST = require(path.join(ROOT, 'src', 'workflow', 'hooks', 'flow-stats.js'));

/** A feature flow in the build step, its tests green, the plan approved. */
function inBuild(cfg) {
  const d = project(cfg); fs.mkdirSync(d + '/src/_tests', { recursive: true }); fs.writeFileSync(d + '/src/login.js', '1'); fs.writeFileSync(d + '/green', '');
  cli(d, 'start', 'feature', 'add login');
  setState(d, { phase: 'build', tasks: TASKS.map((t) => Object.assign({ redSeen: true, locked: false }, t)), current: 'T1', approvals: { plan: true, explain: false } });
  return d;
}
/** The record the engine wrote for this flow. */
const record = (d) => { const f = state(d).statsFile; assert.ok(f, 'no record was written'); return JSON.parse(fs.readFileSync(d + '/' + f, 'utf8')); };
const stops = (r) => (r.unplanned || []).map((u) => [u.step, u.cause]);

test('Unplanned stop: a wait in the build step with nothing asked; the record lists 1 unplanned stop: build, turn ended', () => {
  const d = inBuild();
  const s = stop(d); assert.equal(s.code, 0, s.err);
  assert.equal(say(d, 'go on').code, 0);
  const r = say(d, 'flow stop'); assert.equal(r.code, 0, r.err); assert.equal(state(d).active, false);
  const rec = record(d);
  assert.deepEqual(stops(rec), [['build', 'turn ended']]);
  assert.equal(rec.closed, 'stopped', 'a flow stopped early has its record');
  assert.match(state(d).statsFile, /^docs\/flow-stats\/\d{4}-\d{2}-\d{2}-add-login\.json$/);
});

test('A question the agent asked mid-build is an unplanned stop with its cause; a wait at the plan stop is planned and not listed', () => {
  const p = project(); atPlan(p);
  assert.equal(stop(p).code, 0); say(p, 'what does step two do'); say(p, 'flow stop');
  const a = record(p); assert.deepEqual(stops(a), [], 'the plan stop is one of the three planned stops'); assert.equal(a.stops, 1, 'still counted as a stop');
  const d = inBuild(); assert.equal(cli(d, 'need', 'which login page?').code, 0);
  assert.equal(stop(d).code, 0); say(d, 'the first one'); say(d, 'flow stop');
  assert.deepEqual(stops(record(d)), [['build', 'agent asked']]);
});

test('The record names the way, the project\'s kind, languages and size; the owner\'s flow.projectKind wins over the files', () => {
  const d = inBuild(); fs.writeFileSync(d + '/package.json', JSON.stringify({ name: 'toy', scripts: { test: 'node check.js' }, dependencies: { react: '18' } }));
  fs.writeFileSync(d + '/src/app.ts', ''); fs.writeFileSync(d + '/src/b.ts', ''); fs.writeFileSync(d + '/src/c.ts', ''); fs.writeFileSync(d + '/src/style.css', '');
  say(d, 'flow stop'); const rec = record(d);
  assert.equal(rec.way, 'strict', 'the kit\'s tests run the strict way');
  assert.equal(rec.project.kind, 'web app'); assert.equal(rec.project.kindFrom, 'files');
  assert.deepEqual(rec.project.languages.slice(0, 2), ['TypeScript', 'JavaScript'], 'by file count, from a fixed list of extensions');
  assert.equal(typeof rec.project.files, 'number'); assert.ok(rec.project.files >= 6, String(rec.project.files));
  const g = inBuild({ flow: { projectKind: 'game' } }); say(g, 'flow stop'); assert.deepEqual([record(g).project.kind, record(g).project.kindFrom], ['game', 'config']);
  const kinds = (files) => { const x = tmp('kindproj-'); for (const [f, t] of Object.entries(files)) { fs.mkdirSync(path.dirname(x + '/' + f), { recursive: true }); fs.writeFileSync(x + '/' + f, t); } return ST.projectOf(x).kind; };
  assert.equal(kinds({ 'project.godot': '' }), 'game'); assert.equal(kinds({ 'package.json': JSON.stringify({ dependencies: { 'react-native': '1' } }) }), 'mobile app');
  assert.equal(kinds({ 'package.json': JSON.stringify({ bin: { x: 'x.js' } }) }), 'tool'); assert.equal(kinds({ 'package.json': JSON.stringify({ main: 'i.js' }) }), 'library');
  assert.equal(kinds({ 'notes.txt': '' }), 'other'); assert.equal(kinds({ 'agentio.config.json': JSON.stringify({ flow: { projectKind: 'spaceship' } }) }), 'other', 'an unknown kind in the config is not taken');
});

test('The record holds the texts read when it is built: task, plan summary, agreed lines, decision, advice, lessons, pace changes; each line capped at 220', () => {
  const d = inBuild(); const f = d + '/.flow/';
  fs.writeFileSync(f + 'plan.json', JSON.stringify({ title: 'x', spec: { title: 'Login for members', why: 'Members cannot sign in.', how: 'A form and a session.', agreed: ['When a member signs in → the home page shows', 'When the password is wrong → one line says so'] }, tasks: [] }));
  fs.writeFileSync(f + 'decision.json', JSON.stringify({ title: 'Sessions in a cookie', decisions: ['Keep the session in a cookie'], why: 'No server store.', rejected: ['A token in local storage'] }));
  fs.writeFileSync(f + 'explain.json', JSON.stringify({ improve: ['Run the slow test file alone', 'x'.repeat(300)] }));
  fs.writeFileSync(f + 'RETRO.md', '# RETRO\n\n- The red test caught a wrong field\n- A second lesson\n');
  fs.writeFileSync(f + 'PACE.md', '# PACE\nWork time: 1h · waiting for you: 5m\n## Time sinks\n1. Review: 20m\n## Changes\n1. Change: split the e2e file · Saves: ~5m · Risk: low\n');
  say(d, 'flow stop'); const t = record(d).texts;
  assert.equal(t.task, 'add login');
  assert.deepEqual(t.plan, ['Login for members', 'Members cannot sign in.', 'A form and a session.']);
  assert.deepEqual(t.agreed, ['When a member signs in → the home page shows', 'When the password is wrong → one line says so']);
  assert.deepEqual(t.decision, ['Sessions in a cookie', 'Keep the session in a cookie', 'Why: No server store.', 'Rejected: A token in local storage']);
  assert.deepEqual(t.advice, ['Run the slow test file alone', 'x'.repeat(220)], 'a line is capped at 220 characters');
  assert.deepEqual(t.lessons, ['The red test caught a wrong field', 'A second lesson']);
  assert.deepEqual(t.pace, ['Change: split the e2e file · Saves: ~5m · Risk: low']);
  assert.deepEqual(ST.texts(d, state(d)), t, 'one function for the page and the copy');
  const n = inBuild(); setState(n, { decision: { none: 'a one-line fix' } }); fs.writeFileSync(n + '/.flow/decision.json', JSON.stringify({ title: 'old draft', decisions: ['x'], why: 'y', rejected: [] }));
  say(n, 'flow stop'); const u = record(n).texts;
  assert.deepEqual([u.decision, u.advice, u.lessons, u.pace, u.agreed], [[], [], [], [], []], 'decision --none: no decision text; missing files: empty, never a guess');
});

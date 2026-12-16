'use strict';
// T7, beside the locked loose-between.test.js: the files of the flow that just closed are free in the loose way (not those of a
// stopped flow, and not in the strict way); the hook's line asks the agent to name the files in the same reply; the next flow takes the
// log into its record; the count forgets what came before an earlier flow; PACE.md's writer and form are recorded in the loose way.
const test = require('node:test'); const assert = require('node:assert');
const path = require('path'); const cp = require('child_process');
const { fs, L, project, say, cli, state, setState, at } = require('./helper');
const LO = require('../flow-loose'); const P = require('../flow-pace');
const ROOT = path.resolve(__dirname, '..', '..', '..', '..');
const LAUNCH = process.env.AGENTIO_TEST_LAUNCH ? path.resolve(process.env.AGENTIO_TEST_LAUNCH) : path.join(ROOT, 'src', 'guards', 'launch.js');
const FF = L.guard('rules/flow-first');
const FILES = ['src/a.js', 'src/b.js', 'src/login.js', 'src/logout.js'];
function repo(way) {
  const d = project(); say(d, way === 'loose' ? 'flow trust' : 'flow strict'); fs.mkdirSync(d + '/src');
  for (const f of FILES) fs.writeFileSync(d + '/' + f, '1');
  for (const a of [['init', '-q'], ['add', '-A'], ['-c', 'user.email=a@b', '-c', 'user.name=t', 'commit', '-qm', 'init']]) if (cp.spawnSync('git', a, { cwd: d }).status !== 0) break; return d;
}
function pre(d, tool, rel, sid) {
  const env = Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: d }); delete env.FLOW_HOOK;
  const ti = tool === 'Edit' ? { file_path: d + '/' + rel, old_string: '1', new_string: '2' } : { file_path: d + '/' + rel, content: 'x' };
  const r = require('../../../../test/inproc.js').spawnSync(process.execPath, [LAUNCH, 'PreToolUse'], { input: JSON.stringify({ cwd: d, hook_event_name: 'PreToolUse', session_id: sid || 's-between', tool_name: tool, tool_input: ti }), encoding: 'utf8', env });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
const edit = (d, rel, sid) => pre(d, 'Edit', rel, sid);
/** The flow in this repo closed: approved at its result page (done), or stopped. Its tasks: src/login.js and src/logout.js (helper TASKS). */
function closed(d, how) {
  at(d, 'explain'); const r = say(d, how === 'stopped' ? 'flow stop' : 'ok');
  assert.match(r.out, how === 'stopped' ? /The user stopped the flow/ : /The user approved the result/); assert.equal(state(d).active, false);
}

test('the loose way: the files of the flow that just closed are free, not counted and not recorded; other files are', () => {
  const d = repo('loose'); closed(d);
  for (const f of ['src/login.js', 'src/logout.js', 'src/_tests/login.test.js']) { const r = f.includes('_tests') ? pre(d, 'Write', f) : edit(d, f); assert.equal(r.code, 0, f + r.err); assert.equal(r.out, '', f + ': nothing to say'); }
  assert.deepEqual(FF.noFlowLog(L, d), []);
  assert.equal(edit(d, 'src/a.js').code, 0); const r = edit(d, 'src/b.js'); assert.equal(r.code, 0, r.err);
  assert.deepEqual(FF.noFlowLog(L, d).map((x) => x.file), ['src/b.js'], 'the first file is the one-file tweak; the second is recorded');
});
test('the strict way, or a stopped flow: the closed flow\'s files are not free', () => {
  const s = repo('strict'); closed(s);
  assert.equal(edit(s, 'src/login.js').code, 0); assert.equal(edit(s, 'src/logout.js').code, 2, 'strict: today\'s block');
  const d = repo('loose'); closed(d, 'stopped');
  assert.equal(edit(d, 'src/login.js').code, 0); assert.equal(edit(d, 'src/logout.js').code, 0);
  assert.deepEqual(FF.noFlowLog(L, d).map((x) => x.file), ['src/logout.js'], 'a stopped flow was not reviewed: recorded'); say(d, 'flow strict');
});
test('the hook\'s line tells the agent to name every recorded file to the user in the same reply; a new file is recorded as one', () => {
  const d = repo('loose'); edit(d, 'src/a.js'); edit(d, 'src/b.js'); const r = pre(d, 'Write', 'src/new.js'); assert.equal(r.code, 0, r.err);
  const ctx = JSON.parse(r.out).hookSpecificOutput.additionalContext;
  assert.match(ctx, /^\[flow-first\] No flow is open: src\/new\.js is edited past the rule/); assert.match(ctx, /In this same reply, tell the user in one line: "Edited with no flow open: src\/b\.js, src\/new\.js\."/);
  assert.deepEqual(FF.noFlowLog(L, d).map((x) => [x.file, x.why]), [['src/b.js', 'a change across files'], ['src/new.js', 'a new file']]);
  assert.equal(edit(d, 'src/b.js').code, 0); assert.equal(FF.noFlowLog(L, d).length, 2, 'the same file again: no new record'); say(d, 'flow strict');
});
test('the next flow takes the log into its record: its result page lists it, the state home keeps nothing', () => {
  const d = repo('loose'); edit(d, 'src/a.js'); edit(d, 'src/b.js');
  const r = cli(d, 'start', 'feature', 'the next one'); assert.equal(r.code, 0, r.err); assert.match(r.out, /1 file edited with no flow open since the last flow: taken into this flow's record/);
  const rec = state(d).loosened.filter((x) => x.kind === 'no-flow'); assert.equal(rec.length, 1); assert.equal(rec[0].what, 'src/b.js'); assert.match(rec[0].detail, /^edited with no flow open \(a change across files\) on \d{4}-/);
  assert.deepEqual(FF.noFlowLog(L, d), []); assert.deepEqual(LO.groups(state(d).loosened).map((g) => g.label), ['Edits with no flow open']);
  say(d, 'flow strict');
});
test('the count is per session since the last flow opened: a file counted before an earlier flow does not count after it', () => {
  const d = repo('strict'); assert.equal(edit(d, 'src/a.js').code, 0);
  closed(d); assert.equal(edit(d, 'src/b.js').code, 0, 'the first file since that flow'); assert.equal(edit(d, 'src/a.js').code, 2, 'then a second one');
  assert.equal(edit(d, 'src/a.js', 's-other').code, 0, 'another session counts on its own');
});

/** retroWhy with a writer log: the main agent wrote PACE.md, in strong mode. */
const IND = { readLog: () => [{ file: '.flow/PACE.md', who: 'main' }], strong: () => true };
const GOOD = '# PACE\nWork time: 1h · waiting for you: 0m\n## Time sinks\n- review took 20m\n## Changes\n- none: a small flow\n';
function pace(text) { const d = project(); fs.mkdirSync(d + '/.flow'); if (text !== null) fs.writeFileSync(d + '/.flow/PACE.md', text); return d; }
test('PACE.md: the strict way refuses the main agent\'s record and its form problems; the loose way records them and goes on', () => {
  say(project(), 'flow strict');
  assert.match(P.retroWhy(pace(GOOD), ROOT, { depthOk: true }, IND, 'STATE'), /must be written by a fresh agent/);
  assert.match(P.retroWhy(pace('# PACE\n'), ROOT, { depthOk: true }, IND, 'STATE'), /PACE\.md is refused/);
  say(project(), 'flow trust');
  const st = { depthOk: true, current: null, phase: 'retro' }; assert.equal(P.retroWhy(pace(GOOD), ROOT, st, IND, 'STATE'), null);
  assert.deepEqual(st.loosened.map((x) => [x.kind, x.what]), [['pace', '.flow/PACE.md']]); assert.match(st.loosened[0].detail, /last written by the main agent/);
  const bad = { depthOk: true }; const text = GOOD.replace('- none: a small flow', '- Change: skip the review · Saves: 20m · Risk: none');
  assert.equal(P.retroWhy(pace(text), ROOT, bad, IND, 'STATE'), null); assert.match(bad.loosened[0].detail, /kept with these problems: change 1 removes a safety step/);
  assert.match(P.retroWhy(pace(null), ROOT, { depthOk: true }, IND, 'STATE'), /PACE\.md is missing/, 'a missing record still refuses');
  say(project(), 'flow strict');
});

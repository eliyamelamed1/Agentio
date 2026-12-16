'use strict';
// T7, between flows: with no flow open, the loose way lets a change across files through, records it in the state home and has the
// hook name it for the reply; the strict way blocks the second file as today. More cases (the files of the flow that just closed are
// free; the reply-naming line; the next flow takes the log in; the count forgets what came before an earlier flow; PACE.md's writer
// is recorded): loose-between-more.test.js.
const test = require('node:test'); const assert = require('node:assert');
const path = require('path'); const cp = require('child_process');
const { fs, L, project, say } = require('./helper');
const ROOT = path.resolve(__dirname, '..', '..', '..', '..');
const LAUNCH = process.env.AGENTIO_TEST_LAUNCH ? path.resolve(process.env.AGENTIO_TEST_LAUNCH) : path.join(ROOT, 'src', 'guards', 'launch.js');
const FF = L.guard('rules/flow-first');
/** A code repo (git, a test command) with two files and no flow. */
function repo() {
  const d = project(); fs.mkdirSync(d + '/src'); fs.writeFileSync(d + '/src/a.js', '1'); fs.writeFileSync(d + '/src/b.js', '1');
  for (const a of [['init', '-q'], ['add', '-A'], ['-c', 'user.email=a@b', '-c', 'user.name=t', 'commit', '-qm', 'init']]) if (cp.spawnSync('git', a, { cwd: d }).status !== 0) break; return d;
}
function edit(d, rel) {
  const env = Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: d }); delete env.FLOW_HOOK;
  const r = require('../../../../test/inproc.js').spawnSync(process.execPath, [LAUNCH, 'PreToolUse'], { input: JSON.stringify({ cwd: d, hook_event_name: 'PreToolUse', session_id: 's-between', tool_name: 'Edit', tool_input: { file_path: d + '/' + rel, old_string: '1', new_string: '2' } }), encoding: 'utf8', env });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

test('the loose way: a second file with no flow open is edited, not blocked, and recorded in the state home', () => {
  const d = repo(); assert.match(say(d, 'flow trust').out, /the loose way/);
  assert.equal(edit(d, 'src/a.js').code, 0);
  const r = edit(d, 'src/b.js'); assert.equal(r.code, 0, r.err); assert.match(r.out, /src\/b\.js/);
  assert.deepEqual(FF.noFlowLog(L, d).map((x) => x.file), ['src/b.js']);
});
test('the strict way: the second file is blocked as today, and nothing is recorded', () => {
  const d = repo(); say(d, 'flow strict');
  assert.equal(edit(d, 'src/a.js').code, 0);
  const r = edit(d, 'src/b.js'); assert.equal(r.code, 2); assert.match(r.err, /^\[flow-first\] Blocked: this is a second file \(src\/b\.js\)/);
  assert.deepEqual(FF.noFlowLog(L, d), []);
});

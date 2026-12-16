'use strict';
// T3, any project file and command except the safety list: in the loose way, after the plan approval, a file outside the plan is
// written, recorded by the system, and the flow goes on with no "scope ok"; the live kit stays blocked.
// More cases (the strict way, unreadable commands, code before its test, test settings, the false-block fixes, the safety walk):
// loose-files-more.test.js.
const test = require('node:test'); const assert = require('node:assert');
const path = require('path'); const cp = require('child_process');
const { fs, project, hook, state, setState, say, at, TASKS } = require('./helper');
const ROOT = path.resolve(__dirname, '..', '..', '..', '..');
const LAUNCH = process.env.AGENTIO_TEST_LAUNCH ? path.resolve(process.env.AGENTIO_TEST_LAUNCH) : path.join(ROOT, 'src', 'guards', 'launch.js');
/** A Write through the launcher, as Claude Code calls it; the file lands only when nothing blocked it. */
function write(d, rel, text) {
  const env = Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: d }); delete env.FLOW_HOOK;
  const r = require('../../../../test/inproc.js').spawnSync(process.execPath, [LAUNCH, 'PreToolUse'], { input: JSON.stringify({ cwd: d, hook_event_name: 'PreToolUse', session_id: 's-files', tool_name: 'Write', tool_input: { file_path: d + '/' + rel, content: text } }), encoding: 'utf8', env });
  if (r.status === 0) { fs.mkdirSync(path.dirname(d + '/' + rel), { recursive: true }); fs.writeFileSync(d + '/' + rel, text); }
  return { code: r.status, err: r.stderr };
}
/** A git project in build, the loose way, T1 red. */
function looseBuild() {
  const d = project(); fs.writeFileSync(d + '/green', '');
  for (const a of [['init', '-q'], ['add', '-A'], ['-c', 'user.email=a@b', '-c', 'user.name=t', 'commit', '-qm', 'init']]) if (cp.spawnSync('git', a, { cwd: d }).status !== 0) break;
  assert.match(say(d, 'flow trust').out, /the loose way/);
  at(d, 'build'); setState(d, { tasks: TASKS.map((t, i) => Object.assign({}, t, { redSeen: i === 0 })) });
  return d;
}

test('the loose way: a file outside the plan is written and recorded, and the flow goes on with no "scope ok"', () => {
  const d = looseBuild();
  const r = write(d, 'docs/notes.md', '# notes\n'); assert.equal(r.code, 0, r.err);
  assert.ok((state(d).loosened || []).some((x) => x.kind === 'outside-task' && x.what === 'docs/notes.md'), 'recorded by the system');
  const turn = say(d, 'how is it going'); assert.doesNotMatch(turn.out, /CHANGED OUTSIDE THE TASK|scope ok/, 'no alarm, no "scope ok"');
  const stop = hook('flow-proof.js', d, { hook_event_name: 'Stop', session_id: 's-files' }); assert.equal(stop.code, 0, 'the stop goes through: ' + stop.err);
  assert.ok(!state(d).needYou, 'nothing waits for the user');
});

test('the loose way: the live kit and the user\'s config stay blocked, and nothing of it is recorded', () => {
  const d = looseBuild(); fs.mkdirSync(d + '/.claude/hooks', { recursive: true });
  for (const f of ['.claude/settings.json', '.claude/hooks/flow-guard.js', 'agentio.config.json']) {
    const r = write(d, f, '{}'); assert.equal(r.code, 2, f + ': not blocked'); assert.match(r.err, /kit cannot be changed|hooks, their state/, f);
  }
  assert.ok(!(state(d).loosened || []).length, 'nothing let through');
});

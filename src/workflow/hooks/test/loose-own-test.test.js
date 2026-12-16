'use strict';
// T2, my wrong test: in the loose way the agent fixes its own locked test with the Write or Edit tool; the system records the old and
// new lines, and the test is sealed again with its new text. A fix with fewer tests or checks goes through; its record keeps the counts.
// More cases (the strict way, the lines, the page, comment padding): loose-own-test-more.test.js.
const test = require('node:test'); const assert = require('node:assert');
const path = require('path'); const cp = require('child_process');
const { fs, project, state, setState, say, at, TASKS } = require('./helper');
const ROOT = path.resolve(__dirname, '..', '..', '..', '..');
const LAUNCH = process.env.AGENTIO_TEST_LAUNCH ? path.resolve(process.env.AGENTIO_TEST_LAUNCH) : path.join(ROOT, 'src', 'guards', 'launch.js');
const TEST = 'src/_tests/login.test.js';
const OLD = "test('login', () => {\n  assert.equal(login('a'), 'wrong');\n});\n";
/** A Write through the launcher, as Claude Code calls it; the file lands only when nothing blocked it. */
function write(d, rel, text) {
  const env = Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: d }); delete env.FLOW_HOOK;
  const r = require('../../../../test/inproc.js').spawnSync(process.execPath, [LAUNCH, 'PreToolUse'], { input: JSON.stringify({ cwd: d, hook_event_name: 'PreToolUse', session_id: 's-own', tool_name: 'Write', tool_input: { file_path: d + '/' + rel, content: text } }), encoding: 'utf8', env });
  if (r.status === 0) fs.writeFileSync(d + '/' + rel, text);
  return { code: r.status, err: r.stderr };
}
/** The loose way, in build: T1's test ran red and is locked (sealed with OLD). */
function lockedLoose() {
  const d = project(); assert.match(say(d, 'flow trust').out, /the loose way/);
  fs.mkdirSync(d + '/src/_tests', { recursive: true }); fs.writeFileSync(d + '/' + TEST, OLD);
  at(d, 'build'); setState(d, { tasks: TASKS.map((t, i) => Object.assign({}, t, { redSeen: i === 0, locked: i === 0 })) });
  return d;
}

test('the loose way: my fix of my locked test is applied, its old and new lines recorded, and the test sealed again', () => {
  const d = lockedLoose(); const NEW = OLD.replace("'wrong'", "'ok'");
  const r = write(d, TEST, NEW); assert.equal(r.code, 0, r.err);
  const s = state(d); const u = (s.unlocks || []).find((x) => x.test === TEST);
  assert.ok(u, 'kept as an unlock record'); assert.deepEqual(u.lines, { minus: ["  assert.equal(login('a'), 'wrong');"], plus: ["  assert.equal(login('a'), 'ok');"] });
  assert.ok((s.loosened || []).some((x) => x.kind === 'test-changed' && x.what === TEST), 'recorded past a rule');
  assert.deepEqual(Array.from(require('../flow-seal').check(d, s)), [], 'sealed again with its new text: no broken seal');
  assert.equal(write(d, TEST, NEW + '// more\n').code, 0, 'still mine to fix: a second fix goes through too');
  assert.ok(!s.needYou, 'nothing waits for the user');
});

test('the loose way: a fix with fewer checks goes through and is recorded with its counts; nothing waits for the user', () => {
  const d = lockedLoose(); const WEAK = "test('login', () => {\n});\n";
  const r = write(d, TEST, WEAK); assert.equal(r.code, 0, r.err);
  assert.equal(fs.readFileSync(d + '/' + TEST, 'utf8'), WEAK, 'the fix is applied');
  const s = state(d); assert.ok(!(s.parked || []).some((p) => p.what.includes(TEST)), 'not parked');
  const rec = (s.loosened || []).find((x) => x.kind === 'test-changed' && x.what === TEST);
  assert.ok(rec && /0 checks now/.test(rec.detail), 'the record keeps the counts: ' + (rec && rec.detail));
  assert.ok(!s.needYou, 'nothing waits for the user');
});

'use strict';
// T4: a locked test that is itself wrong opens for one fix when a fresh agent signs the exact new text (.flow/UNLOCK-<task>.md),
// then STATE unlock <file>. Only two plain cases here; the refusals, the fix and the seal are in fresh-unlock-more.test.js.
const test = require('node:test'); const assert = require('node:assert'); const crypto = require('crypto');
const { fs, at, project, edit, hook, cli, state, setState, TASKS } = require('./helper');

const OLD = 'old test text\n'; const NEW = 'new test text\n';
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');

test('a locked test is blocked, and the block names the signed unlock', () => {
  const d = project(); fs.mkdirSync(d + '/src/_tests', { recursive: true }); fs.writeFileSync(d + '/src/_tests/login.test.js', OLD);
  at(d, 'build'); setState(d, { tasks: TASKS.map((t, i) => Object.assign({}, t, { redSeen: i === 0, locked: i === 0 })) });
  const r = edit(d, 'src/_tests/login.test.js', 'Write');
  assert.equal(r.code, 2, r.err);
  assert.match(r.err, /UNLOCK-T1\.md/); assert.match(r.err, /unlock src\/_tests\/login\.test\.js/);
});
test('a record signed by an agent that wrote none of the code: STATE unlock succeeds and state.unlocks holds it', () => {
  const d = project(); fs.mkdirSync(d + '/src/_tests', { recursive: true }); fs.writeFileSync(d + '/src/_tests/login.test.js', OLD);
  at(d, 'build'); setState(d, { tasks: TASKS.map((t, i) => Object.assign({}, t, { redSeen: i === 0, locked: i === 0 })) });
  const code = hook('flow-guard.js', d, { hook_event_name: 'PreToolUse', agent_id: 'builder-1', tool_name: 'Write', tool_input: { file_path: d + '/src/login.js', content: 'code' } });
  assert.equal(code.code, 0, code.err); fs.writeFileSync(d + '/src/login.js', 'code');
  const rec = 'Reviewer: codebase-owner\nModel: test\nI did not write this.\nReviewed: tests ' + sha(OLD) + '\nTest: src/_tests/login.test.js\nVerdict: open\nNew text sha256: ' + sha(NEW) + '\nWhy: the test expects the wrong text; the fix keeps every check it makes\nLines:\n- old test text\n+ new test text\n';
  const signed = hook('flow-guard.js', d, { hook_event_name: 'PreToolUse', agent_id: 'fresh-2', agent_type: 'codebase-owner', tool_name: 'Write', tool_input: { file_path: d + '/.flow/UNLOCK-T1.md', content: rec } });
  assert.equal(signed.code, 0, signed.err); fs.writeFileSync(d + '/.flow/UNLOCK-T1.md', rec);
  const r = cli(d, 'unlock', 'src/_tests/login.test.js');
  assert.equal(r.code, 0, r.err);
  const u = state(d).unlocks; assert.equal(u.length, 1);
  assert.deepEqual([u[0].test, u[0].task, u[0].by, u[0].sha], ['src/_tests/login.test.js', 'T1', 'fresh-2', sha(NEW)]);
});

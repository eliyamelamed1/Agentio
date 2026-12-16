'use strict';
// A locked test two tasks list (T1 owns it, T2 changes it too): each locked task keeps its own seal of the file. The one signed unlock
// recorded for the test counts in every seal that holds it, whichever of the two tasks is current: the fix is never SEAL BROKEN.
const test = require('node:test'); const assert = require('node:assert'); const crypto = require('crypto');
const { fs, at, project, hook, cli, state, setState, say, TASKS, L } = require('./helper');
const S = require('../flow-seal');

const TEST = 'src/_tests/login.test.js'; const OLD = 'old test text\n'; const NEW = 'new test text\n';
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
/** A Write through the guard as an agent; the file lands only when the guard lets it through. */
function write(d, who, rel, text, type) {
  const r = hook('flow-guard.js', d, Object.assign({ hook_event_name: 'PreToolUse', tool_name: 'Write', tool_input: { file_path: d + '/' + rel, content: text }, agent_id: who }, type ? { agent_type: type } : {}));
  if (r.code === 0) fs.writeFileSync(d + '/' + rel, text);
  return r;
}
/** Build, both tasks red and locked, both listing TEST; `current` is the task being built. `order`: the tasks as the plan holds them. */
function repo(current, order) {
  const d = project(); fs.writeFileSync(d + '/agentio.config.json', JSON.stringify({ flow: { agentUnlock: true } }));
  fs.mkdirSync(d + '/src/_tests', { recursive: true }); fs.writeFileSync(d + '/' + TEST, OLD); fs.writeFileSync(d + '/src/_tests/logout.test.js', 'logout\n'); fs.writeFileSync(d + '/src/login.js', '');
  const tasks = TASKS.map((t) => Object.assign({}, t, { redSeen: true, locked: true, tests: t.id === 'T2' ? t.tests.concat(TEST) : t.tests }));
  at(d, 'build'); setState(d, { tasks: order ? order.map((id) => tasks.find((t) => t.id === id)) : tasks, current });
  assert.equal(write(d, 'builder-1', current === 'T1' ? 'src/login.js' : 'src/logout.js', 'code').code, 0);
  const seals = L.readJson(S.sealPath(d), {}).tests; assert.equal(seals.T1[TEST].h, sha(OLD)); assert.equal(seals.T2[TEST].h, sha(OLD), 'both tasks sealed the shared test');
  return d;
}
/** The supervisor signs the fix, STATE unlock records it, the signed text is written: the allowed way, start to end. */
function fix(d) {
  const owner = state(d).tasks.find((t) => t.tests.includes(TEST)).id;
  const rec = 'Reviewer: codebase-owner\nModel: test\nI did not write this.\nReviewed: tests ' + sha(OLD) + '\nTest: ' + TEST + '\nVerdict: open\nNew text sha256: ' + sha(NEW) + '\nWhy: the test expects the wrong text; the fix keeps every check it makes\nLines:\n- old test text\n+ new test text\n';
  let r = write(d, 'fresh-2', '.flow/UNLOCK-' + owner + '.md', rec, 'codebase-owner'); assert.equal(r.code, 0, r.err);
  r = cli(d, 'unlock', TEST); assert.equal(r.code, 0, r.err);
  r = write(d, 'builder-1', TEST, NEW); assert.equal(r.code, 0, r.err);
}

for (const current of ['T1', 'T2']) {
  test('a locked test two tasks list, unlocked the allowed way while ' + current + ' is current: no SEAL BROKEN', () => {
    const d = repo(current); fix(d);
    assert.deepEqual(Array.from(S.check(d, state(d))), [], 'the signed text is the seal of every task that lists the test');
    const seals = L.readJson(S.sealPath(d), {}).tests; assert.equal(seals.T1[TEST].h, sha(NEW)); assert.equal(seals.T2[TEST].h, sha(NEW));
    assert.doesNotMatch(say(d, 'go on').out, /SEAL BROKEN/);
    assert.equal(write(d, 'builder-1', TEST, 'again\n').code, 2, 'the test stays locked');
    fs.writeFileSync(d + '/' + TEST, 'tampered\n'); assert.deepEqual(Array.from(S.check(d, state(d))), [TEST], 'any other text is still a broken seal');
  });
}
test('the task that lists the shared test first in the plan is not the one that locked it: the unlock still opens it', () => {
  const d = repo('T2', ['T2', 'T1']); setState(d, { tasks: state(d).tasks.map((t) => (t.id === 'T2' ? Object.assign({}, t, { locked: false }) : t)) });
  const rec = 'Reviewer: codebase-owner\nModel: test\nI did not write this.\nReviewed: tests ' + sha(OLD) + '\nTest: ' + TEST + '\nVerdict: open\nNew text sha256: ' + sha(NEW) + '\nWhy: the test expects the wrong text; the fix keeps every check it makes\nLines:\n- old test text\n+ new test text\n';
  let r = write(d, 'fresh-2', '.flow/UNLOCK-T1.md', rec, 'codebase-owner'); assert.equal(r.code, 0, r.err);
  r = cli(d, 'unlock', TEST); assert.equal(r.code, 0, 'the locked task (T1) is the one the unlock is recorded for\n' + r.err);
  assert.equal(state(d).unlocks[0].task, 'T1');
  r = write(d, 'builder-1', TEST, NEW); assert.equal(r.code, 0, r.err);
  assert.deepEqual(Array.from(S.check(d, state(d))), []);
});

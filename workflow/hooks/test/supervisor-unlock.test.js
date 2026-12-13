'use strict';
// T11: the supervisor (the kit's codebase-owner role, unchanged as the kit installed it) opens a wrong locked test, with no call to
// the user and no config key (on by default). Two plain cases here; the rest is in supervisor-unlock-more.test.js.
const test = require('node:test'); const assert = require('node:assert'); const crypto = require('crypto'); const path = require('path');
const { fs, at, project, hook, cli, state, setState, TASKS } = require('./helper');

const TEST = 'src/_tests/login.test.js'; const OLD = 'old test text\n'; const NEW = 'new test text\n';
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
const ROLE = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'team', 'roles', 'codebase-owner.md'));
/** A Write through the guard by one agent; the file lands only when the guard lets it through. */
function write(d, who, type, rel, text) {
  const r = hook('flow-guard.js', d, { hook_event_name: 'PreToolUse', agent_id: who, agent_type: type, tool_name: 'Write', tool_input: { file_path: d + '/' + rel, content: text } });
  if (r.code === 0) fs.writeFileSync(d + '/' + rel, text);
  return r;
}
/** A project with the kit's codebase-owner role installed unchanged (its manifest hash), in build: T1 red and locked, code by builder-1. */
function repo() {
  const d = project(); fs.mkdirSync(d + '/.claude/agents', { recursive: true }); fs.writeFileSync(d + '/.claude/agents/codebase-owner.md', ROLE);
  fs.writeFileSync(d + '/.claude/agentio-installed.json', JSON.stringify({ agents: ['codebase-owner'], hashes: { 'agents/codebase-owner.md': sha(ROLE) } }));
  fs.mkdirSync(d + '/src/_tests', { recursive: true }); fs.writeFileSync(d + '/' + TEST, OLD); fs.writeFileSync(d + '/src/login.js', '');
  at(d, 'build'); setState(d, { tasks: TASKS.map((t, i) => Object.assign({}, t, { redSeen: i === 0, locked: i === 0 })) });
  assert.equal(write(d, 'builder-1', 'builder', 'src/login.js', 'code').code, 0);
  return d;
}
const RECORD = 'Reviewer: codebase-owner\nModel: test\nI did not write this.\nReviewed: tests ' + sha(OLD) + '\nTest: ' + TEST + '\nVerdict: open\nNew text sha256: ' + sha(NEW)
  + '\nWhy: the test expects the wrong text; the fix keeps every check it makes\nLines:\n- old test text\n+ new test text\n';

test('a signer that is not the codebase-owner role is refused, and nothing opens', () => {
  const d = repo(); assert.equal(write(d, 'fresh-2', 'general-purpose', '.flow/UNLOCK-T1.md', RECORD).code, 0);
  const r = cli(d, 'unlock', TEST);
  assert.notEqual(r.code, 0); assert.match(r.err, /not codebase-owner/);
  assert.equal((state(d).unlocks || []).length, 0);
});
test('the unchanged codebase-owner role opens the test for its one signed fix, once', () => {
  const d = repo(); assert.equal(write(d, 'sup-1', 'codebase-owner', '.flow/UNLOCK-T1.md', RECORD).code, 0);
  const r = cli(d, 'unlock', TEST); assert.equal(r.code, 0, r.err);
  assert.equal(state(d).unlocks.length, 1); assert.equal(state(d).unlocks[0].by, 'sup-1');
  assert.equal(write(d, 'builder-1', 'builder', TEST, NEW).code, 0);
  assert.equal(write(d, 'builder-1', 'builder', TEST, 'again\n').code, 2, 'open for one fix only');
});

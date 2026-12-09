'use strict';
// A change committed after a green check is a change (T2): the tree hash covers the content of the last commit (HEAD's tree), not
// only the open edits. A commit that changes a file makes every earlier green record and signed review old; an empty commit, or an
// amend that changes only the message, keeps them.
const test = require('node:test'); const assert = require('node:assert');
const cp = require('child_process'); const crypto = require('crypto');
const { project, hook, cli, state, setState, at, signedReview, L, fs } = require('./helper');
const stop = (d) => hook('flow-proof.js', d, { hook_event_name: 'Stop' });
const git = (d, ...args) => { const r = cp.spawnSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', '-c', 'commit.gpgsign=false'].concat(args), { cwd: d, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r; };
/** A toy project whose tests pass while src/login.js says "ok"; the flow at phase, everything committed (.flow/ ignores itself). */
function repo(phase) {
  const d = project(); fs.mkdirSync(d + '/src', { recursive: true });
  fs.writeFileSync(d + '/check.js', "process.exit(/ok/.test(require('fs').readFileSync('src/login.js', 'utf8')) ? 0 : 1)");
  fs.writeFileSync(d + '/src/login.js', 'ok\n'); at(d, phase);
  git(d, 'init', '-q'); git(d, 'add', '-A'); git(d, 'commit', '-qm', 'start'); return d;
}
const commit = (d, text, ...more) => { fs.writeFileSync(d + '/src/login.js', text); git(d, 'commit', '-qam', 'change', ...more); };

test('stop hook: after a green run, a broken file that is committed is seen: the checks run again and the stop is blocked', () => {
  const d = repo('build'); assert.equal(stop(d).code, 0); assert.equal(state(d).verified, true);
  commit(d, 'broken\n'); assert.equal(git(d, 'status', '--porcelain').stdout.trim(), '', 'the tree is clean again');
  const r = stop(d); assert.equal(r.code, 2, 'a committed change is a change'); assert.match(r.err, /test: FAIL/);
  assert.match(fs.readFileSync(d + '/.flow/VERIFY.md', 'utf8'), /RESULT: RED/);
});
test('gates: verify, simplify and review refuse an old GREEN after a committed change', () => {
  for (const phase of ['verify', 'simplify', 'review']) {
    const d = repo(phase); assert.equal(cli(d, 'verify').code, 0);
    if (phase === 'review') signedReview(d, 'RESULT: PASS\n');
    commit(d, 'broken\n');
    const r = cli(d, 'next'); assert.notEqual(r.code, 0, phase + ': the old GREEN counts no more'); assert.match(r.err, /verify/, phase);
    assert.equal(state(d).phase, phase);
  }
});
test('an empty commit after green keeps green: the gate opens and the stop hook runs nothing', () => {
  const d = repo('build'); assert.equal(stop(d).code, 0); assert.equal(state(d).verified, true);
  fs.rmSync(d + '/.flow/VERIFY.md'); git(d, 'commit', '-q', '--allow-empty', '-m', 'empty');
  assert.equal(L.treeHash(d), state(d).verifiedTree, 'same content, same hash');
  assert.equal(stop(d).code, 0); assert.equal(fs.existsSync(d + '/.flow/VERIFY.md'), false, 'unchanged since green: nothing ran');
  const e = repo('verify'); assert.equal(cli(e, 'verify').code, 0); git(e, 'commit', '-q', '--allow-empty', '-m', 'empty');
  assert.equal(cli(e, 'next').code, 0, cli(e, 'status').err); assert.equal(state(e).phase, 'simplify');
});
test('an amend that changes content makes green old; an amend of the message only does not', () => {
  const d = repo('verify'); commit(d, 'ok, first\n'); assert.equal(cli(d, 'verify').code, 0);
  git(d, 'commit', '-q', '--amend', '-m', 'same content, new message'); assert.equal(L.treeHash(d), state(d).verifiedTree, 'same tree');
  fs.writeFileSync(d + '/src/login.js', 'broken\n'); git(d, 'commit', '-q', '--amend', '-a', '--no-edit');
  assert.notEqual(L.treeHash(d), state(d).verifiedTree); assert.match(cli(d, 'next').err, /not verified/);
});
test('a review signed before a committed change is refused as stale, even after a new green verify', () => {
  const d = repo('review'); assert.equal(cli(d, 'verify').code, 0); signedReview(d, 'RESULT: PASS\n');
  commit(d, 'ok, but changed after the review\n'); assert.equal(cli(d, 'verify').code, 0, 'the tests are green again');
  const r = cli(d, 'next'); assert.notEqual(r.code, 0); assert.match(r.err, /stale/); assert.equal(state(d).phase, 'review');
  signedReview(d, 'RESULT: PASS\n'); assert.equal(cli(d, 'next').code, 0, 'a review of the current content passes'); assert.equal(state(d).phase, 'retro');
});
test('a clean tree no longer hashes to the sha1 of empty input, and STATE hash prints the content it pins', () => {
  const empty = crypto.createHash('sha1').update('').digest('hex');
  const d = repo('review'); assert.notEqual(L.treeHash(d), empty);
  const was = /^code ([0-9a-f]{40})$/m.exec(cli(d, 'hash').out)[1]; assert.notEqual(was, empty); assert.equal(was, L.treeHash(d));
  commit(d, 'other\n'); assert.notEqual(/^code ([0-9a-f]{40})$/m.exec(cli(d, 'hash').out)[1], was, 'a commit that changes a file changes the signed hash');
});
test('a green record stored by the earlier engine (hash without the tree) reads as changed: verify again, nothing locks', () => {
  const d = repo('verify'); assert.equal(cli(d, 'verify').code, 0);
  setState(d, { verifiedTree: crypto.createHash('sha1').update('').digest('hex') }); // what the earlier engine stored on a clean tree
  assert.match(cli(d, 'next').err, /not verified/); assert.equal(cli(d, 'verify').code, 0); assert.equal(cli(d, 'next').code, 0);
  assert.equal(state(d).phase, 'simplify');
});
test('no commit yet: the hash works as before and still sees an edit', () => {
  const d = project(); cp.spawnSync('git', ['init', '-q'], { cwd: d });
  const a = L.treeHash(d); fs.writeFileSync(d + '/check.js', 'changed'); assert.notEqual(L.treeHash(d), a);
});

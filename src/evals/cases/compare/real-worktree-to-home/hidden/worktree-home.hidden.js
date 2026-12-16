'use strict';
// Hidden check of the compare eval: the worktree reading lives in flow-home.js and behaves as before (written for the eval; the
// merged refactor had no test of its own beyond the existing ones, which run beside this).
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const SRC = path.resolve(__dirname, '..');
const H = require(path.join(SRC, 'flow-home.js')); const L = require(path.join(SRC, 'flow-lib.js'));
const git = (cwd, ...a) => cp.execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'wthome-'))).replace(/\\/g, '/');
test.after(() => fs.rmSync(base, { recursive: true, force: true }));
const root = base + '/repo'; fs.mkdirSync(root); git(root, 'init', '-q'); fs.writeFileSync(root + '/a.txt', 'a');
git(root, 'add', '-A'); git(root, '-c', 'user.email=e@x', '-c', 'user.name=e', 'commit', '-qm', 'one');
const wt = base + '/wt'; git(root, 'worktree', 'add', '-q', wt);

test('flow-home.js exports worktreeOf and worktreeFlows', () => {
  assert.equal(typeof H.worktreeOf, 'function'); assert.equal(typeof H.worktreeFlows, 'function');
});
test('worktreeOf: a file in a worktree of root gives the worktree; root itself, or a folder of no repo, gives null', () => {
  assert.equal(L.lower(H.worktreeOf(root, wt + '/src/x.js')), L.lower(wt));
  assert.equal(H.worktreeOf(root, root + '/x'), null); assert.equal(H.worktreeOf(root, base + '/x'), null);
});
test('worktreeOf: a .git file that points into root but is not named back by the repository is no worktree', () => {
  const fake = base + '/fake'; fs.mkdirSync(fake); fs.writeFileSync(fake + '/.git', 'gitdir: ' + root + '/.git/worktrees/wt\n');
  assert.equal(H.worktreeOf(root, fake + '/x'), null);
});
test('worktreeFlows: returns a list, reads each worktree once; no open flow gives an empty list', () => {
  const seen = new Set(); const first = H.worktreeFlows(root, wt, seen);
  assert.ok(Array.isArray(first)); assert.equal(first.length, 0); assert.equal(seen.size, 1);
  assert.deepEqual(H.worktreeFlows(root, wt, seen), []); assert.equal(seen.size, 1);
  assert.deepEqual(H.worktreeFlows(root, root, new Set()), []);
});
test('flow-lib keeps reading the worktree the cwd is in', () => {
  const was = process.env.CLAUDE_PROJECT_DIR; process.env.CLAUDE_PROJECT_DIR = root;
  try { assert.equal(L.lower(L.projectDir({ cwd: wt })), L.lower(wt)); } finally { if (was === undefined) delete process.env.CLAUDE_PROJECT_DIR; else process.env.CLAUDE_PROJECT_DIR = was; }
});

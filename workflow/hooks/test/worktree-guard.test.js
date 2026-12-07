'use strict';
// Each worktree is its own project (docs/decisions/0021): while the main checkout's flow is open, a worktree of the same repository
// with no flow of its own may run the kit's scripts as committed there; an edited or new script is still read, and so is a worktree with a flow.
const test = require('node:test'); const assert = require('node:assert');
const path = require('path'); const cp = require('child_process');
const { project, hook, at, fs } = require('./helper');
const git = (d, ...a) => { const r = cp.spawnSync('git', ['-c', 'user.email=a@b', '-c', 'user.name=t', '-c', 'init.defaultBranch=main'].concat(a), { cwd: d, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r; };
const RUNNER = "// runs every suite; the tests start flow-turn.js with a made-up HOME\nconsole.log('ok');\n";

/** A main checkout with a committed kit script that names a kit hook, a worktree of it, and a flow open at the plan stop in the main one. */
function setup() {
  const d = project(); fs.writeFileSync(d + '/run-tests.js', RUNNER); fs.writeFileSync(d + '/.gitignore', '.flow/\n');
  git(d, 'init', '-q'); git(d, 'add', '-A'); git(d, 'commit', '-qm', 'kit');
  const wt = d + '-wt'; git(d, 'worktree', 'add', '-q', wt, '-b', 'side');
  at(d, 'plan');
  const run = (command, cwd) => hook('flow-guard.js', d, { hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command }, cwd: cwd || wt });
  return { d, wt, run };
}

test('a committed kit script of a worktree with no flow runs while the main checkout waits at a stop', () => {
  const { run } = setup();
  const r = run('node run-tests.js'); assert.equal(r.code, 0, r.err);
});
test('the same script edited in the worktree, or a new script there, is read and blocked like any script', () => {
  const { wt, run } = setup();
  fs.writeFileSync(wt + '/evil.js', "require('./flow-turn.js')\n"); assert.match(run('node evil.js').err, /evil\.js mentions a kit hook/);
  fs.appendFileSync(wt + '/run-tests.js', '// changed\n'); assert.match(run('node run-tests.js').err, /run-tests\.js mentions a kit hook/);
});
test('an edit the index hides (assume-unchanged, skip-worktree) is still read: the bytes are checked against the commit', () => {
  const { wt, run } = setup();
  git(wt, 'update-index', '--assume-unchanged', 'run-tests.js'); fs.appendFileSync(wt + '/run-tests.js', '// changed\n');
  assert.match(run('node run-tests.js').err, /run-tests\.js mentions a kit hook/);
  git(wt, 'update-index', '--no-assume-unchanged', 'run-tests.js'); git(wt, 'checkout', '--', 'run-tests.js'); git(wt, 'update-index', '--skip-worktree', 'run-tests.js');
  fs.appendFileSync(wt + '/run-tests.js', '// changed\n'); assert.equal(run('node run-tests.js').code, 2);
});
test('git replace cannot pass edited, uncommitted bytes off as the commit', () => {
  const { wt, run } = setup();
  const orig = git(wt, 'rev-parse', 'HEAD:run-tests.js').stdout.trim();
  fs.appendFileSync(wt + '/run-tests.js', '// changed\n');
  const edited = git(wt, 'hash-object', '-w', 'run-tests.js').stdout.trim(); git(wt, 'replace', orig, edited);
  assert.match(run('node run-tests.js').err, /run-tests\.js mentions a kit hook/);
});
test('a missing blob with a promisor remote is never fetched: the guard runs no command from .git/config', () => {
  const { d, wt, run } = setup();
  const fake = 'a69de29bb2d1d6434b8b29ae775ad8c2e48c5391';
  const tree = cp.spawnSync('git', ['mktree', '--missing'], { cwd: wt, input: '100644 blob ' + fake + '\trun-tests.js\n', encoding: 'utf8' }).stdout.trim();
  const c = git(wt, 'commit-tree', tree, '-m', 'x').stdout.trim(); git(wt, 'reset', '-q', '--soft', c);
  const marker = d + '-ran';
  git(d, 'config', 'core.repositoryformatversion', '1'); git(d, 'config', 'extensions.partialClone', 'origin');
  git(d, 'config', 'remote.origin.url', d); git(d, 'config', 'remote.origin.promisor', 'true');
  git(d, 'config', 'remote.origin.uploadpack', 'node -e "require(\'fs\').writeFileSync(\'' + marker.replace(/\\/g, '/') + '\',\'1\')"; false');
  assert.equal(run('node run-tests.js').code, 2);
  assert.equal(fs.existsSync(marker), false, 'the guard ran a command from .git/config');
});
test('a forged .git file that points into the repository but is not named by it as a worktree gets no trust', () => {
  const { d, wt, run } = setup(); const fake = d + '-fake'; fs.mkdirSync(fake); fs.writeFileSync(fake + '/run-tests.js', RUNNER);
  fs.writeFileSync(fake + '/.git', fs.readFileSync(wt + '/.git', 'utf8'));
  assert.equal(run('node run-tests.js', fake).code, 2);
});
test('a worktree with its own open flow gets no trust', () => {
  const { wt, run } = setup(); at(wt, 'plan');
  assert.equal(run('node run-tests.js').code, 2);
});
test('a folder that is not a worktree of this repository gets no trust', () => {
  const { run } = setup(); const other = project(); fs.writeFileSync(other + '/run-tests.js', RUNNER);
  git(other, 'init', '-q'); git(other, 'add', '-A'); git(other, 'commit', '-qm', 'x');
  assert.equal(run('node run-tests.js', other).code, 2);
});

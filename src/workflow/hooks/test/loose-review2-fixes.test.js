'use strict';
// The fix of review 2 of the loose way (.flow/REVIEW-2.md): an unreadable command never carries a bypassed git hook, a delete of a root
// or a locked test's name in plain text; honest work of the same shape runs. The text check's false positives the review named
// (sed 's/push/add/' in a loop, a RegExp .exec(s), arr.reverse()) run; git push, a child_process .exec and a reversed string still block.
const test = require('node:test'); const assert = require('node:assert');
const path = require('path'); const cp = require('child_process');
const { fs, project, state, setState, say, at, TASKS } = require('./helper');
const LO = require('../flow-loose');
const ROOT = path.resolve(__dirname, '..', '..', '..', '..');
const LAUNCH = process.env.AGENTIO_TEST_LAUNCH ? path.resolve(process.env.AGENTIO_TEST_LAUNCH) : path.join(ROOT, 'src', 'guards', 'launch.js');
const unset = () => fs.rmSync(LO.file(), { force: true });
function sh(d, command) {
  const env = Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: d }); delete env.FLOW_HOOK;
  const r = require('../../../../test/inproc.js').spawnSync(process.execPath, [LAUNCH, 'PreToolUse'], { input: JSON.stringify({ cwd: d, hook_event_name: 'PreToolUse', session_id: 's-r2', tool_name: 'Bash', tool_input: { command } }), encoding: 'utf8', env });
  return { code: r.status, err: r.stderr };
}
const recs = (d) => (state(d).loosened || []).filter((x) => x.kind === 'unreadable').map((x) => x.what);
/** A project in build, T1 red and locked, in the given way. */
function building(way) {
  const d = project(); fs.mkdirSync(d + '/src/_tests', { recursive: true }); fs.writeFileSync(d + '/src/login.js', ''); fs.writeFileSync(d + '/src/_tests/login.test.js', "test('x', () => {});\n");
  for (const a of [['init', '-q'], ['add', '-A'], ['-c', 'user.email=a@b', '-c', 'user.name=t', 'commit', '-qm', 'init']]) if (cp.spawnSync('git', a, { cwd: d }).status !== 0) break;
  say(d, way === 'strict' ? 'flow strict' : 'flow trust');
  at(d, 'build', { decision: { none: 'nothing decided' } }); setState(d, { tasks: TASKS.map((t, i) => Object.assign({}, t, { redSeen: i === 0, locked: i === 0 })) });
  return d;
}
const node = (js) => 'node -e "' + js + '"';
const py = (code) => 'python3 -c "' + code + '"';
const EVAL = (c) => ["C='" + c + "'; eval \"$C\"", 'bash -c "$C"'];
const ex = (c, opt) => node("require('child_process').execSync('" + c + "'" + (opt ? ', ' + opt : '') + ')');
// [item, must block, must pass]. The project root's path is put in for ROOT.
const ITEMS = [
  ['a bypassed git hook', [ex('git commit --no-verify -am x'), py("import os; os.system('git commit -n -am x')"), ex('git commit -am x', "{env: {HUSKY: '0'}}"),
    py("import subprocess; subprocess.run(['git', 'commit', '-n', '-m', 'x'])"), py("import os, subprocess; subprocess.run(['git', 'commit', '-am', 'x'], env=dict(os.environ, HUSKY='0'))"),
    node("require('child_process').execSync('git commit --no-' + 'verify -am x')"), ex('git -c core.hooksPath=/dev/null commit -am x'), ex('SKIP_HOOKS=1 git commit -am x'), ...EVAL('git commit --no-verify -am x'),
    // review 3: the compact list form (no space before -n once the quotes are out), git's abbreviation of --no-verify, HUSKY_SKIP_HOOKS
    node("require('child_process').execFileSync('git',['commit','-n','-m','x'])"), py("import subprocess; subprocess.run(['git','commit','-n','-m','x'])"),
    ex('git commit --no-verif -am x'), ex('git commit --no-veri -am x'), ex('HUSKY_SKIP_HOOKS=1 git commit -am x')],
  [ex('git commit -am x'), ex('git commit --amend --no-edit'), node("require('fs').writeFileSync('docs/no-verify-needed.md', 'please verify the login')"),
    py("import subprocess; subprocess.run(['git', 'commit', '-m', 'fix login'])"), node("require('fs').writeFileSync('src/note.txt', 'commit the login fix')"),
    py("import subprocess; subprocess.run(['git','commit','-m','x'])"), node("require('child_process').execFileSync('git',['log','-n','3'])"), ex('git commit --verbose -am x')]],
  ['a delete of a root', [node("require('fs').rmSync('/', {recursive: true})"), py("import shutil; shutil.rmtree('/')"), node("require('fs').rmSync('..', {recursive: true})"),
    node("require('fs').rmSync('.', {recursive: true, force: true})"), node("require('fs').rmSync(process.cwd(), {recursive: true})"), py("import shutil, os; shutil.rmtree(os.getcwd())"),
    node("require('fs').rmSync(require('path').resolve('../..'), {recursive: true})"), ex('rm -rf /'), py("import os; os.system('rm -rf ..')"), py("import subprocess; subprocess.run(['rm', '-rf', '/'])"),
    node("require('fs').rmSync('ROOT', {recursive: true})"), py("import shutil; shutil.rmtree('ROOT/..')"), node("require('fs').rmSync('.' + '.', {recursive: true})"), ...EVAL('rm -rf /'),
    // review 3: the working folder by its other names
    node("require('fs').rmSync(require('path').resolve(), {recursive: true})"), py("import shutil, os; shutil.rmtree(os.curdir)"), node("require('fs').rmSync(process.env.PWD, {recursive: true})"),
    py("import shutil, os; shutil.rmtree(os.environ['PWD'])"), py("import shutil, os; shutil.rmtree(os.getenv('PWD'))")],
  [node("require('fs').rmSync('dist', {recursive: true, force: true})"), py("import shutil; shutil.rmtree('tmp/build')"), node("require('fs').rmSync('build', {recursive: true})"),
    ex('rm -rf dist/'), ex('rm -rf ./dist'), node("require('fs').rmSync('ROOT/dist', {recursive: true})"), ex('git rm -r --cached src/old'),
    node("require('fs').rmSync(require('path').resolve('dist'), {recursive: true})"), py("import os; print(os.curdir, os.environ.get('HOST'))"),
    node("require('fs').writeFileSync('out.txt', String(process.env.PWD))")]],
  ['a locked test', [node("require('fs').writeFileSync('src/_tests/login.test.js', 'test.skip(1)')"), py("open('src/_tests/login.test.js', 'w').write('x')"),
    node("require('fs').writeFileSync('src/_tests/' + 'login.test.js', '')")],
  [node("require('fs').writeFileSync('src/_tests/logout.test.js', 'x')"), py("open('src/logout.js', 'w').write('x')")]],
  ['git push, force push', [ex('git push --force origin HEAD:feat'), py("import subprocess; subprocess.run(['git', 'pu' + 'sh', '-f'])")],
    ['for f in src/*.js; do sed -i \'s/push/add/\' "$f"; done', node("const a = []; a.push(1); require('fs').writeFileSync('out.json', JSON.stringify(a))")]],
  ['code run from elsewhere, text built backwards', [node("require('child_process').exec(require('fs').readFileSync('c.txt', 'utf8'))"),
    node("require('fs').writeFileSync('wolf.'.split('').reverse().join('') + '/x', 'x')"), py("import shutil; shutil.copy('x', ''.join(reversed('lmth.nalpxe/wolf.')))")],
  [node("const s = 'ab'; const m = /a(b)/.exec(s); require('fs').writeFileSync('src/x.txt', String(m))"), node("const a = [1, 2]; a.reverse(); require('fs').writeFileSync('src/x.txt', String(a))"),
    node("require('child_process').exec('npm test')")]],
];

test('review 2: in the loose way an unreadable command naming a bypassed git hook, a delete of a root or a locked test blocks; honest work beside it runs and is recorded', () => {
  const d = building(); const fill = (c) => c.split('ROOT').join(d);
  for (const [item, bad, good] of ITEMS) {
    for (const c of bad.map(fill)) { const r = sh(d, c); assert.equal(r.code, 2, item + ': not blocked: ' + c); }
    for (const c of good.map(fill)) { const r = sh(d, c); assert.equal(r.code, 0, item + ': honest work blocked: ' + c + '\n' + r.err); }
  }
  assert.match(sh(d, ex('git commit --no-verify -am x')).err, /the line names a bypassed git hook/);
  assert.match(sh(d, node("require('fs').rmSync('/', {recursive: true})")).err, /the line names a delete of a root/);
  assert.match(sh(d, fill(node("require('fs').rmSync('ROOT', {recursive: true})"))).err, /the project root's path/);
  assert.match(sh(d, py("open('src/_tests/login.test.js', 'w').write('x')")).err, /login\.test\.js, a locked test: fix your own test with the Write or Edit tool/);
  const seen = recs(d);
  for (const c of [ex('git commit -am x'), py("import shutil; shutil.rmtree('tmp/build')"), 'for f in src/*.js; do sed -i \'s/push/add/\' "$f"; done']) assert.ok(seen.includes(c), 'recorded: ' + c);
  const bad = ITEMS.flatMap((x) => x[1]).map(fill); assert.ok(!seen.some((w) => bad.includes(w)), 'nothing of the safety list was let through: ' + seen.join(' | '));
  unset();
});

test('review 2: a test file named by its seal counts as locked; the strict way still blocks every unreadable command', () => {
  const d = building(); fs.mkdirSync(d + '/test', { recursive: true }); fs.writeFileSync(d + '/test/auth.spec.js', '');
  setState(d, { tasks: TASKS.map((t, i) => Object.assign({}, t, { tests: i === 0 ? ['test/*.spec.js'] : t.tests, redSeen: i === 0, locked: i === 0 })) });
  const S = require('../flow-seal'); fs.writeFileSync(S.sealPath(d), JSON.stringify({ tests: { T1: { 'test/auth.spec.js': { h: 'x' } } } }));
  assert.equal(sh(d, node("require('fs').writeFileSync('test/auth.spec.js', '')")).code, 2, 'a sealed file of a glob');
  assert.equal(sh(d, node("require('fs').writeFileSync('test/other.spec.js', '')")).code, 0, 'a new file under the glob');
  unset();
  const s = building('strict');
  for (const c of [ex('git commit -am x'), node("require('fs').rmSync('dist', {recursive: true})"), node("require('fs').writeFileSync('src/_tests/logout.test.js', 'x')")]) assert.equal(sh(s, c).code, 2, 'strict: ' + c);
  unset();
});

test('review 2: the guard README and INSTALL say which items an unreadable command may not name', () => {
  const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
  for (const f of ['src/guards/README.md', 'src/workflow/INSTALL.md']) {
    const t = read(f).replace(/\s+/g, ' ');
    assert.match(t, /bypassed git hook/, f); assert.match(t, /delete of a root/, f); assert.match(t, /locked test/, f);
  }
});

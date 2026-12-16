'use strict';
// A clone of the kit outside the session's project (a cloud session: CLAUDE_PROJECT_DIR is the user's home, the clone sits in /tmp).
// Its read-and-generate scripts (scripts/guide.js ...) run by exact path in the clone's root (it holds workflow/hooks/flow-lib.js and
// .git), with their listed arguments, when every line they add to the RUNNING kit's committed copy reaches nothing and feeds no hook.
// The clone's own HEAD counts for nothing: anyone can git init a folder with the marker and commit there.
const test = require('node:test'); const assert = require('node:assert');
const cp = require('child_process'); const path = require('path');
const { fs, hbash, project } = require('./helper');
const ROOT = path.resolve(__dirname, '../../../..'); // the kit these hooks run from

const GUIDE = cp.execFileSync('git', ['-C', ROOT, 'show', 'HEAD:src/scripts/guide.js'], { encoding: 'utf8', maxBuffer: 1 << 24 });
const MENTION = "// reads the launcher\nrequire('../guards/launch.js');\n";
const STDIN_FEED = "require('child_process').execSync('node /k/workflow/hooks/flow-turn.js < m.json');\n";
const INPUT_FEED = "require('child_process').spawnSync('node', ['/k/workflow/hooks/flow-turn.js'], { input: require('fs').readFileSync('m.json') });\n";
const tmp = () => project(); // a temp folder the helper removes
const put = (dir, f, text) => { fs.mkdirSync(path.dirname(dir + '/' + f), { recursive: true }); fs.writeFileSync(dir + '/' + f, text); };
const git = (dir, ...a) => cp.execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...a], { cwd: dir, stdio: 'pipe' });
/** A kit clone (marker, .git) whose scripts/guide.js is `text`, committed in the clone; `marker` false leaves the marker out. */
function clone(text, marker) {
  const c = tmp(); if (marker !== false) put(c, 'src/workflow/hooks/flow-lib.js', '');
  put(c, 'src/scripts/guide.js', text); git(c, 'init', '-q'); git(c, 'add', '-A'); git(c, 'commit', '-qm', 'kit');
  return c;
}
const blocked = (r, why) => { assert.equal(r.code, 2, why + ': expected a block\n' + r.err); assert.match(r.err, /reaches the kit/, why + '\n' + r.err); };
// The hooks under test run from a kit repo (workflow/hooks/flow-lib.js): its committed copy is the baseline. Installed in a project
// (the installed-tree suites), there is no kit to read a clone against, so a clone's script is read like any other: blocked.
const HOOKS = process.env.AGENTIO_TEST_HOOKS ? path.resolve(process.env.AGENTIO_TEST_HOOKS) : path.resolve(__dirname, '..');
const KIT = fs.existsSync(path.resolve(HOOKS, '..', '..', '..', 'src/workflow/hooks/flow-lib.js'));
const ok = (r, why) => (KIT ? assert.equal(r.code, 0, why + '\n' + r.err) : blocked(r, why + ' (installed: no kit to read it against)'));

test('the kit\'s guide.js in a clone outside the project runs: as the kit has it, or with plain lines added and not committed', () => {
  const home = tmp(); const c = clone(GUIDE);
  ok(hbash(home, c, 'node src/scripts/guide.js'), 'regenerate, from the clone root');
  ok(hbash(home, c, 'node src/scripts/guide.js --check'), 'with a listed argument');
  ok(hbash(home, home, 'node ' + c + '/src/scripts/guide.js --check'), 'by absolute path');
  fs.appendFileSync(c + '/src/scripts/guide.js', "// widgets: the iPhone widget's folder\nconst EXTRA_DIRS = ['widgets'];\n");
  ok(hbash(home, c, 'node src/scripts/guide.js'), 'a plain change, not committed');
});

test('a forged clone stays blocked: committed in the clone does not help when its added lines reach or feed a hook', () => {
  const home = tmp();
  blocked(hbash(home, clone(MENTION), 'node src/scripts/guide.js'), 'a foreign script naming the launcher');
  blocked(hbash(home, clone(GUIDE + STDIN_FEED), 'node src/scripts/guide.js'), 'the kit\'s text plus a hook fed through stdin');
  blocked(hbash(home, clone(GUIDE + INPUT_FEED), 'node src/scripts/guide.js'), 'the kit\'s text plus a hook fed through input:');
  const c = clone(GUIDE); fs.appendFileSync(c + '/src/scripts/guide.js', STDIN_FEED);
  blocked(hbash(home, c, 'node src/scripts/guide.js'), 'the same feed, not committed');
});

test('the project\'s own kit is no clone: a changed script that no task names stays blocked there (kitScript\'s rule)', () => {
  const real = cp.execFileSync('git', ['-C', ROOT, 'show', 'HEAD:src/scripts/decisions.js'], { encoding: 'utf8', maxBuffer: 1 << 24 });
  const c = clone(GUIDE); put(c, 'src/scripts/decisions.js', real); git(c, 'add', '-A'); git(c, 'commit', '-qm', 'decisions');
  fs.appendFileSync(c + '/src/scripts/decisions.js', "console.log('changed');\n");
  blocked(hbash(c, c, 'node src/scripts/decisions.js --write'), 'the kit is the project, the change is not committed');
});

test('outside the kit\'s rules a clone script stays blocked: no marker, an unlisted argument, another path', () => {
  const home = tmp();
  blocked(hbash(home, clone(GUIDE, false), 'node src/scripts/guide.js'), 'no kit marker: not a kit clone');
  const c = clone(GUIDE);
  blocked(hbash(home, c, 'node src/scripts/guide.js --write ' + home), 'an argument off its list');
  put(c, 'tools/guide.js', GUIDE);
  blocked(hbash(home, c, 'node tools/guide.js'), 'same text, another folder');
});

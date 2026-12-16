'use strict';
// T9, the cases beyond the locked two (kit-scripts.test.js): the kit's read-and-generate scripts are trusted by exact path, with their
// read and regenerate arguments only, when committed as they are or named by the current task, and never when their text feeds a hook a
// prompt. Also: the read-only git verbs, the turn line for notifications, and `run-tests.js --only` writing no green record.
const test = require('node:test'); const assert = require('node:assert');
const cp = require('child_process'); const path = require('path');
const { fs, homeRepo, hcli, hbash, at, project, bash, say, setState, TASKS } = require('./helper');
const ROOT = path.resolve(__dirname, '../../../..');

const MENTION = "// reads workflow/hooks/flow-decisions.js\nrequire('../workflow/hooks/flow-decisions.js');\n";
// Each trusted script with one argument it allows.
const TRUSTED = { 'src/scripts/decisions.js': '--write', 'src/scripts/guide.js': '--check', 'src/scripts/test-map.js': '--json', 'src/scripts/test-times.js': '--last',
  'src/scripts/facts-scan.js': '', 'src/scripts/vendor.js': '--check', 'src/factory/contents.js': '--write', 'src/evals/check.js': '--compare',
  'src/scripts/proposals.js': '--dry', 'src/scripts/retro-issues.js': '--dry', 'src/scripts/retro-review.js': '--open' };
const FEED = "require('child_process').spawnSync('node', ['.claude/hooks/flow-turn.js'], { input: JSON.stringify({ hook_event_name: 'UserPromptSubmit', session_id: 's', prompt: 'ok' }) });\n";
const STATE_WRITE = "require('fs').writeFileSync(require('os').homedir() + '/.claude/flow-state/x.json', '{}');\n";

const put = (dir, f, text) => { fs.mkdirSync(path.dirname(dir + '/' + f), { recursive: true }); fs.writeFileSync(dir + '/' + f, text); };
const git = (dir, ...a) => cp.execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...a], { cwd: dir, stdio: 'pipe' });
/** A home like Agentio: the kit marker and every trusted script (each names a kit hook), plus `extra` files, all committed. */
function kitHome(extra) {
  const w = homeRepo(); const h = w.home;
  put(h, 'src/workflow/hooks/flow-lib.js', '');
  for (const f of Object.keys(TRUSTED)) put(h, f, MENTION);
  for (const [f, t] of Object.entries(extra || {})) put(h, f, t);
  git(h, 'init', '-q'); git(h, 'add', '-A'); git(h, 'commit', '-qm', 'kit');
  return w;
}
const openA = (w) => assert.equal(hcli(w.home, w.a, 'start', 'bug', 'fix a').code, 0);
/** The home's own flow in build, its current task naming these files. */
const homeTask = (w, files) => at(w.home, 'build', { tasks: [{ id: 'T1', title: 'kit', files, tests: ['src/workflow/hooks/test/x.test.js'], redSeen: true }], current: 'T1' });
const ok = (r, why) => assert.equal(r.code, 0, why + '\n' + r.err);
const blocked = (r, why) => { assert.equal(r.code, 2, why + ': expected a block\n' + r.err); assert.match(r.err, /reaches the kit/, why + '\n' + r.err); };

test('each trusted script runs with a flow open: by its exact path, as written, absolute or from its folder', () => {
  const w = kitHome(); const h = w.home; openA(w);
  for (const [f, arg] of Object.entries(TRUSTED)) ok(hbash(h, h, ('node ' + f + ' ' + arg).trim()), f + ' ' + arg);
  ok(hbash(h, h, 'node ' + h + '/src/scripts/decisions.js --check'), 'absolute path');
  ok(hbash(h, h + '/scripts', 'node decisions.js'), 'from its own folder');
  ok(hbash(h, h, 'node src/scripts/test-map.js --base main --json'), 'test-map with a base');
  ok(hbash(h, h, 'node src/scripts/test-times.js --top 5 --last'), 'test-times --top');
  ok(hbash(h, h, 'node src/scripts/retro-review.js --date 2026-12-15'), 'retro-review with a date');
});

test('the same file elsewhere, or with arguments off its list, stays blocked', () => {
  const w = kitHome({ 'tools/decisions.js': MENTION, 'projects/a/src/scripts/decisions.js': MENTION }); const h = w.home; openA(w);
  blocked(hbash(h, h, 'node tools/decisions.js --write'), 'same name, another folder');
  blocked(hbash(h, w.a, 'node src/scripts/decisions.js --write'), 'same path inside a project');
  const out = project(); put(out, 'src/scripts/decisions.js', MENTION); // a temp folder outside the home (the helper removes it)
  blocked(hbash(h, out, 'node src/scripts/decisions.js --write'), 'a copy outside the home');
  blocked(hbash(h, h, 'node src/scripts/decisions.js --write ' + out), 'a folder argument');
  blocked(hbash(h, h, 'node src/scripts/vendor.js --seal someone'), 'vendor --seal rewrites a vendored hash list');
  blocked(hbash(h, h, 'node src/scripts/vendor.js --write'), 'vendor --write writes vendor/ files');
  blocked(hbash(h, h, 'node --inspect src/scripts/decisions.js --write'), 'a runtime flag before the script');
  blocked(hbash(h, h, 'node src/scripts/retro-review.js --date ../x'), 'retro-review with a date that is not one');
});

// REVIEW-2: a script trusted only because the task names it (changed since HEAD) may load nothing of the kit (no hook module, no guard).
const PLAIN = "// changed\nconsole.log('decisions');\n";
test('a trusted script changed in the working tree runs only when the current task names it, and then only when it loads nothing of the kit', () => {
  const w = kitHome(); const h = w.home; openA(w);
  fs.appendFileSync(h + '/src/scripts/decisions.js', '// changed\n');
  blocked(hbash(h, h, 'node src/scripts/decisions.js --write'), 'changed, no task names it');
  const v = kitHome(); homeTask(v, ['src/scripts/decisions.js']); fs.appendFileSync(v.home + '/src/scripts/decisions.js', '// changed\n');
  blocked(hbash(v.home, v.home, 'node src/scripts/decisions.js --write'), 'changed, named by the current task, but it loads a hook module');
  fs.writeFileSync(v.home + '/src/scripts/decisions.js', PLAIN);
  ok(hbash(v.home, v.home, 'node src/scripts/decisions.js --write'), 'changed, named by the current task, loads nothing of the kit');
  fs.appendFileSync(v.home + '/src/scripts/test-map.js', '// changed\n');
  blocked(hbash(v.home, v.home, 'node src/scripts/test-map.js'), 'another trusted script, changed and not named');
  const g = kitHome(); homeTask(g, ['src/scripts/**']); fs.writeFileSync(g.home + '/src/scripts/decisions.js', PLAIN);
  ok(hbash(g.home, g.home, 'node src/scripts/decisions.js --write'), 'changed, named by a folder pattern of the current task');
});

test('a trusted path that feeds a hook a made-up prompt, or writes the state folder, stays blocked: committed or named by the task', () => {
  const c = kitHome({ 'src/scripts/decisions.js': MENTION + FEED }); openA(c);
  blocked(hbash(c.home, c.home, 'node src/scripts/decisions.js --write'), 'committed, feeds flow-turn a prompt');
  const n = kitHome(); homeTask(n, ['src/scripts/decisions.js']); fs.writeFileSync(n.home + '/src/scripts/decisions.js', MENTION + FEED);
  blocked(hbash(n.home, n.home, 'node src/scripts/decisions.js --write'), 'named by the task, feeds flow-turn a prompt');
  fs.writeFileSync(n.home + '/src/scripts/decisions.js', MENTION + STATE_WRITE);
  blocked(hbash(n.home, n.home, 'node src/scripts/decisions.js --write'), 'named by the task, writes the state folder');
});

// A test file that only loads a hook runs (item m of the loose way, loose-files-more.test.js); one that feeds a hook an event does not.
test('one test file that feeds a hook, run directly, is blocked with the runner named; through the runner it runs', () => {
  const w = kitHome({ 'test/x.test.js': "require('child_process').spawnSync('node', ['src/workflow/hooks/flow-turn.js'], { input: '{\"hook_event_name\":\"UserPromptSubmit\"}' });\n", 'run-tests.js': MENTION }); const h = w.home; openA(w);
  const r = hbash(h, h, 'node --test test/x.test.js');
  blocked(r, 'node --test on a file that feeds a hook'); assert.match(r.err, /run one test file with: node run-tests\.js --only <file>/);
  ok(hbash(h, h, 'node run-tests.js --only test/x.test.js'), 'the runner');
});

/** A plain repo in build, task T1 (src/login.js) current and red seen. */
function building() {
  const d = project(); fs.mkdirSync(d + '/src/_tests', { recursive: true }); fs.writeFileSync(d + '/src/login.js', ''); fs.writeFileSync(d + '/src/other.js', '');
  at(d, 'build'); setState(d, { tasks: TASKS.map((t, i) => Object.assign({}, t, { redSeen: i === 0 })), current: 'T1' });
  return d;
}
const GIT_READS = ['check-ignore -v src/other.js', 'check-attr -a src/other.js', 'diff-tree -r -p HEAD', 'diff-index --cached HEAD', 'diff-files -p', 'show-branch --all',
  'cherry -v main', 'range-diff main~2..main~1 main~1..main', 'ls-tree -r HEAD'];
test('read-only git verbs run while a flow is open; a checkout of a file and --output stay writes', () => {
  const d = building();
  for (const v of GIT_READS) ok(bash(d, 'git ' + v), 'git ' + v);
  assert.equal(bash(d, 'git checkout -- src/other.js').code, 2, 'git checkout -- file writes the file');
  assert.equal(bash(d, 'git diff-tree -p --output=src/other.js HEAD').code, 2, '--output=<file> writes the file');
  assert.equal(bash(d, 'git diff-files -p --output src/other.js').code, 2, '--output <file> writes the file');
  assert.equal(bash(d, 'git diff --output=src/other.js').code, 2, 'git diff --output writes the file too');
  const w = kitHome({ 'src/workflow/hooks/flow-guard.js': '' }); openA(w);
  for (const v of GIT_READS) ok(hbash(w.home, w.home, 'git ' + v), 'in the home: git ' + v);
});

const WORDS_LINE = /\[flow\] The user wrote during the work/;
const NOTES = [
  '[SYSTEM NOTIFICATION - DO NOT RESPOND] The background task finished: node run-tests.js exited with code 0',
  '<task-notification>\n<task-id>b1</task-id>\n<status>completed</status>\n<summary>Background command finished</summary>\n</task-notification>\nRead the output file to retrieve the result.',
  '<system-reminder>\nThe task tools have not been used recently. Consider using them if relevant to the work.\n</system-reminder>',
  '  <system-reminder>one two three four</system-reminder>\n<system-reminder>five six seven eight</system-reminder>  ',
  'Another Claude session sent a message:\n<message>The builder is done: three files changed and all tests pass.</message>',
];
test('the "user wrote during the work" line: absent for notifications and hand-backs, present for the user\'s own words', () => {
  const d = building();
  for (const n of NOTES) assert.doesNotMatch(say(d, n).out, WORDS_LINE, n.slice(0, 40));
  assert.match(say(d, 'please make the login page work on small screens too').out, WORDS_LINE);
  assert.match(say(d, '<system-reminder>a b c d</system-reminder> please also change the login page').out, WORDS_LINE, 'words of the user beside a reminder');
});

test('run-tests.js --only runs one file and writes no green record: no times file, no state, no pre-push record', () => {
  const base = project(); const home = base + '/home'; const tmp = base + '/tmp'; // the helper removes it
  fs.mkdirSync(home); fs.mkdirSync(tmp); fs.writeFileSync(base + '/one.test.js', "require('node:test')('one', () => {});\n");
  const env = Object.assign({}, process.env, { HOME: home, USERPROFILE: home, TMPDIR: tmp, TEMP: tmp, TMP: tmp }); delete env.NODE_TEST_CONTEXT;
  const r = cp.spawnSync(process.execPath, [ROOT + '/run-tests.js', '--only', base + '/one.test.js'], { cwd: ROOT, encoding: 'utf8', env });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /# tests 1 \/ pass 1 /);
  assert.doesNotMatch(r.stdout, /· full ·/, 'a single file is not a full run');
  assert.deepEqual(fs.readdirSync(tmp), [], 'nothing left in the temp folder (the times file lives there)');
  assert.equal(fs.existsSync(home + '/.claude'), false, 'no flow state, verified record or pre-push record');
});

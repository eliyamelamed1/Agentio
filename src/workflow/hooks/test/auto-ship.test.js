'use strict';
// Auto mode ships to develop (workflow/hooks/flow-ship.js): the trunk is agentio.config.json branches.develop (else "develop"), so the
// diff, the required checks, the pull request's base and its auto-merge are develop's; a split plan stacks its parts on develop. STATE
// auto-ok at the result keeps the run in the project (docs/flow-runs/<id>/result.html and log.jsonl) and ship refuses until that
// folder is committed. A stopped auto flow pushes its branch only. Plan mode ships to main as before.
// The GitHub tool is a stand-in program first on the PATH that logs its calls; origin is a bare repo in a temp folder. No network.
const test = require('node:test'); const assert = require('node:assert'); const fs = require('fs'); const os = require('os'); const path = require('path');
const HH = require('./helper');
const { git } = require('../../../../test/git-words.js');

const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p)).replace(/\\/g, '/');
// ---- the stand-in GitHub tool: logs each call (and the body it got on stdin); files in its folder change the answers ----
const GH = tmp('fakegh-autoship-');
fs.writeFileSync(GH + '/gh-fake.js', `'use strict';
const fs = require('fs'); const D = ${JSON.stringify(GH)};
const args = process.argv.slice(2); const a = args.join(' ');
fs.appendFileSync(D + '/log.jsonl', JSON.stringify({ args }) + '\\n');
const has = (f) => fs.existsSync(D + '/' + f);
const PR = '{"number":12,"url":"https://github.com/o/r/pull/12"}';
if (/^pr list --head /.test(a)) { process.stdout.write(has('pr') ? '[' + PR + ']' : '[]'); process.exit(0); }
if (/^pr create /.test(a)) { if (args.includes('--body-file')) fs.writeFileSync(D + '/body', fs.readFileSync(0, 'utf8')); fs.writeFileSync(D + '/pr', ''); process.stdout.write('https://github.com/o/r/pull/12\\n'); process.exit(0); }
if (/^api repos\\/\\{owner\\}\\/\\{repo\\}\\/branches\\/[^/]+\\/protection$/.test(a)) { process.stdout.write('{"required_status_checks":{"strict":true,"contexts":["test"]}}'); process.exit(0); }
if (a === 'pr merge 12 --auto --merge') { process.exit(0); }
process.stderr.write('unknown gh call: ' + a + '\\n'); process.exit(2);
`);
if (process.platform === 'win32') fs.writeFileSync(GH + '/gh.cmd', '@"' + process.execPath + '" "%~dp0gh-fake.js" %*\r\n');
else { fs.writeFileSync(GH + '/gh', '#!/bin/sh\nexec "' + process.execPath + '" "$(dirname "$0")/gh-fake.js" "$@"\n'); fs.chmodSync(GH + '/gh', 0o755); }
process.env.PATH = GH + path.delimiter + process.env.PATH;
const reset = () => { for (const f of fs.readdirSync(GH)) if (!/^gh(\.cmd|-fake\.js)?$/.test(f)) fs.rmSync(GH + '/' + f); };
const calls = () => { try { return fs.readFileSync(GH + '/log.jsonl', 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l).args.join(' ')); } catch (e) { return []; } };
const body = () => (fs.existsSync(GH + '/body') ? fs.readFileSync(GH + '/body', 'utf8') : null);
const AUTO = 'pr merge 12 --auto --merge';

const ok = (r) => assert.equal(r.status, 0, r.stderr);
const remoteHas = (origin, branch) => git(origin, 'rev-parse -q --verify refs/heads/' + branch).status === 0;
const commit = (d, file, text) => { fs.mkdirSync(path.dirname(d + '/' + file), { recursive: true }); fs.writeFileSync(d + '/' + file, text); ok(git(d, 'add -A')); ok(git(d, 'commit -qm "change ' + file + '"')); };
/** A project on work branch `branch`, its origin a bare repo with main and the develop branch (`develop`, set in the config when not "develop"). */
function repo(opts) {
  const o = opts || {}; const origin = tmp('autoshiporigin-'); ok(git(origin, 'init -q --bare'));
  const d = HH.project(); fs.writeFileSync(d + '/.gitignore', '.flow/\n'); fs.writeFileSync(d + '/green', '');
  if (o.develop) fs.writeFileSync(d + '/agentio.config.json', JSON.stringify({ branches: { main: 'main', develop: o.develop } }));
  ok(git(d, 'init -q')); ok(git(d, 'add -A')); ok(git(d, 'commit -qm init'));
  ok(git(d, 'remote add origin "' + origin + '"')); ok(git(d, 'push -q origin main')); ok(git(d, 'push -q origin main:' + (o.develop || 'develop')));
  ok(git(d, 'switch -q -c ' + (o.branch || 'feat/x')));
  return { d, origin };
}
/** A flow in the mode the user typed, at the result stop: its work (`file`) committed, explain page built, green and verified. */
function atResult(d, mode, file, patch) {
  HH.at(d, 'plan'); HH.say(d, 'flow ' + mode);
  commit(d, file || 'src/login.js', 'module.exports = 1;\n');
  fs.writeFileSync(d + '/.flow/explain.html', '<html>the result of add login</html>');
  HH.setState(d, Object.assign({ phase: 'explain', approvals: { plan: true, explain: false }, approvedPlan: HH.L.planHash(d), decision: { none: 'set by the test' } }, patch || {}));
  require('../flow-seal').sealPlan(d, HH.state(d));
  assert.equal(HH.cli(d, 'verify').code, 0);
}
/** An auto flow closed by STATE auto-ok, its result folder committed. */
function autoClosed(d, file, patch) {
  atResult(d, 'auto', file, patch);
  const r = HH.cli(d, 'auto-ok'); assert.equal(r.code, 0, r.err);
  ok(git(d, 'add -A')); ok(git(d, 'commit -qm records')); reset();
}

test('auto-ship: auto-ok keeps the result page and the log in docs/flow-runs/<id>/; ship refuses until that folder is committed', () => {
  const { d, origin } = repo(); atResult(d, 'auto');
  const r = HH.cli(d, 'auto-ok'); assert.equal(r.code, 0, r.err);
  const s = HH.state(d); assert.match(s.runDir, /^docs\/flow-runs\/\d{4}-\d{2}-\d{2}-add-login/);
  assert.match(r.out, new RegExp(s.runDir.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')), 'auto-ok names the folder');
  assert.equal(fs.readFileSync(d + '/' + s.runDir + '/result.html', 'utf8'), '<html>the result of add login</html>', 'result.html is the explain page');
  const log = fs.readFileSync(d + '/' + s.runDir + '/log.jsonl', 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.ok(log.some((e) => e.k === 'end' && e.how === 'done'), 'the timeline is in the log, to its end');
  assert.ok(log.some((e) => e.k === 'stats' && e.record && e.record.closed === 'done'), 'the stats record is its last line');
  reset(); const no = HH.cli(d, 'ship'); assert.equal(no.code, 1); assert.match(no.err, /docs\/flow-runs\/.*not committed/);
  assert.ok(!remoteHas(origin, 'feat/x'), 'nothing pushed'); assert.deepEqual(calls(), []);
});

test('auto-ship: an auto flow ships to develop: diff, required checks, base and auto-merge all develop; the PR body lists what auto mode decided', () => {
  const at = new Date().toISOString();
  const { d, origin } = repo();
  autoClosed(d, 'src/login.js', { parked: [{ what: 'which colour the new button label should use', why: 'a product taste call', task: 'T1', at }] });
  const r = HH.cli(d, 'ship'); assert.equal(r.code, 0, r.err); assert.ok(remoteHas(origin, 'feat/x'));
  assert.deepEqual(calls(), ['pr list --head feat/x --base develop --state open --json number,url --limit 1', 'pr create --base develop --head feat/x --fill --title add login --body-file -',
    'api repos/{owner}/{repo}/branches/develop/protection', AUTO]);
  assert.match(r.out, /Merges when green/); assert.match(r.out, /develop/); assert.match(r.out, /docs\/flow-runs\/.*result\.html/);
  assert.match(body(), /which colour the new button label should use/); assert.match(body(), /a product taste call/);
  assert.match(body(), /docs\/flow-runs\/.*result\.html/);
});

test('auto-ship: the develop branch comes from agentio.config.json branches.develop', () => {
  const { d } = repo({ develop: 'staging' }); autoClosed(d);
  const r = HH.cli(d, 'ship'); assert.equal(r.code, 0, r.err);
  assert.ok(calls().includes('pr create --base staging --head feat/x --fill --title add login --body-file -'), calls().join(' | '));
  assert.ok(calls().includes('api repos/{owner}/{repo}/branches/staging/protection')); assert.ok(calls().includes(AUTO));
});

test('auto-ship: a change to what checks the work still waits for the owner\'s merge in auto mode', () => {
  const { d } = repo(); autoClosed(d, 'run-tests.js');
  const r = HH.cli(d, 'ship'); assert.equal(r.code, 0, r.err);
  assert.ok(calls().some((c) => /^pr create --base develop/.test(c))); assert.ok(!calls().some((c) => /^pr merge/.test(c)));
  assert.match(r.out, /You merge this one: it changes what checks the work/);
});

test('auto-ship: a split plan stacks on develop: part 1 goes to develop with auto-merge, part 2 on part 1\'s branch with none', () => {
  const { d } = repo({ branch: 'part-1' }); autoClosed(d);
  HH.setState(d, { parts: [{ n: 1, title: 'The counter', tasks: ['T1'] }, { n: 2, title: 'The lock', tasks: ['T2'] }] });
  const one = HH.cli(d, 'ship', '--part', '1'); assert.equal(one.code, 0, one.err);
  assert.ok(calls().includes('pr create --base develop --head part-1 --fill --title add login · part 1 of 2 --body-file -'), calls().join(' | '));
  assert.ok(calls().includes(AUTO)); assert.match(one.out, /Merges when green/);
  ok(git(d, 'switch -q -c part-2')); commit(d, 'src/logout.js', 'module.exports = 2;\n'); reset();
  const two = HH.cli(d, 'ship', '--part', '2'); assert.equal(two.code, 0, two.err);
  assert.ok(calls().includes('pr create --base part-1 --head part-2 --fill --title add login · part 2 of 2 --body-file -'), calls().join(' | '));
  assert.ok(!calls().some((c) => /^pr merge/.test(c)), 'no auto-merge into another part'); assert.match(two.out, /stacks on part-1/);
});

test('auto-ship: Plan mode ships to main as before (base, checks and auto-merge on main, no body of its own)', () => {
  const { d } = repo(); atResult(d, 'plan');
  assert.match(HH.say(d, '/flow ok').out, /The user approved the result/); ok(git(d, 'add -A')); ok(git(d, 'commit -qm records')); reset();
  assert.equal(HH.state(d).runDir, undefined, 'Plan mode keeps no run folder');
  const r = HH.cli(d, 'ship'); assert.equal(r.code, 0, r.err);
  assert.deepEqual(calls(), ['pr list --head feat/x --base main --state open --json number,url --limit 1', 'pr create --base main --head feat/x --fill --title add login',
    'api repos/{owner}/{repo}/branches/main/protection', AUTO]);
  assert.equal(body(), null);
});

test('auto-ship: a stopped auto flow pushes its branch only (no pull request, no merge) and says why; never from develop or main', () => {
  const { d, origin } = repo(); atResult(d, 'auto', 'src/login.js', { reviewOpen: true });
  assert.equal(HH.cli(d, 'auto-stop', 'the review still fails after two retries').code, 0); reset();
  const r = HH.cli(d, 'ship'); assert.equal(r.code, 0, r.err);
  assert.ok(remoteHas(origin, 'feat/x'), 'the branch is on origin'); assert.deepEqual(calls(), [], 'no pull request, no merge');
  assert.match(r.out, /branch only/i); assert.match(r.out, /the review still fails after two retries/);
  for (const b of ['develop', 'main']) {
    const m = repo(); atResult(m.d, 'auto', 'src/login.js', { reviewOpen: true });
    assert.equal(HH.cli(m.d, 'auto-stop', 'the review still fails').code, 0);
    ok(git(m.d, 'switch -q -C ' + b)); reset(); const before = git(m.origin, 'rev-parse refs/heads/' + b).stdout;
    const x = HH.cli(m.d, 'ship'); assert.equal(x.code, 1, b); assert.match(x.err, new RegExp(b));
    assert.deepEqual(calls(), []); assert.equal(git(m.origin, 'rev-parse refs/heads/' + b).stdout, before, b + ' untouched on origin');
  }
});

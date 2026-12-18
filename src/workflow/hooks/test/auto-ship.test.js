'use strict';
// Auto mode ships to develop (workflow/hooks/flow-ship.js): the trunk is agentio.config.json branches.develop (else "develop"), so the
// diff, the required checks, the pull request's base and its auto-merge are develop's; a split plan stacks its parts on develop. STATE
// auto-ok at the result keeps the run in the project (docs/flow-runs/<id>/result.html and log.jsonl) and ship refuses until that
// folder is committed. A stopped auto flow pushes its branch only. Plan mode ships to main as before.
// The GitHub tool is a stand-in program first on the PATH that logs its calls; origin is a bare repo in a temp folder. No network.
const test = require('node:test'); const assert = require('node:assert'); const fs = require('fs'); const path = require('path');
const HH = require('./helper');
/** A record written the way a separate agent writes it: the hooks see its agent id and type (strong mode). */
const agentWrite = (dir, rel, text, type) => {
  HH.L.guard('independence').record([{ dir, rel }], { tool_name: 'Write', agent_id: 'agent-' + type + '-1', agent_type: type, tool_input: { content: text } });
  fs.writeFileSync(dir + '/' + rel, text);
};
const strongCritic = (dir) => agentWrite(dir, '.flow/PLAN-CRITIC.md', 'Reviewer: definition-checker\nModel: test\nI did not write this.\nReviewed: plan ' + HH.L.planHash(dir) + '\n- no finding\n', 'definition-checker');
const strongReview = (dir) => agentWrite(dir, '.flow/REVIEW.md', 'Reviewer: codebase-owner\nModel: test\nI did not write this.\nReviewed: code ' + HH.L.treeHash(dir) + '\nRESULT: PASS\n', 'codebase-owner');
const { git } = require('../../../../test/git-words.js');

const tmp = (p) => require('../../../../test/tmp').make(p).replace(/\\/g, '/'); // removed when the file is done (test/tmp.js)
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
if (a === 'api -X POST repos/{owner}/{repo}/issues/12/labels -f labels[]=auto-merge') { fs.writeFileSync(D + '/auto', ''); process.stdout.write('[]'); process.exit(0); }
if (a === 'api repos/{owner}/{repo}/issues/12/labels') { process.stdout.write(has('auto') ? '[{"name":"auto-merge"}]' : '[]'); process.exit(0); }
if (a === 'api -X DELETE repos/{owner}/{repo}/issues/12/labels/auto-merge') { fs.rmSync(D + '/auto', { force: true }); process.stdout.write('[]'); process.exit(0); }
// The auto-merge Action is on the develop branches here (a file 'noaction' takes it away); main never has one asked.
if (/^api repos\\/\\{owner\\}\\/\\{repo\\}\\/contents\\/\\.github\\/workflows\\/auto-merge\\.yml\\?ref=/.test(a)) { if (has('noaction')) { process.stderr.write('gh: Not Found (HTTP 404)\\n'); process.exit(1); } process.stdout.write('{}'); process.exit(0); }
if (a === 'pr merge 12 --auto --merge') { process.exit(0); }
process.stderr.write('unknown gh call: ' + a + '\\n'); process.exit(2);
`);
if (process.platform === 'win32') fs.writeFileSync(GH + '/gh.cmd', '@"' + process.execPath + '" "%~dp0gh-fake.js" %*\r\n');
else { fs.writeFileSync(GH + '/gh', '#!/bin/sh\nexec "' + process.execPath + '" "$(dirname "$0")/gh-fake.js" "$@"\n'); fs.chmodSync(GH + '/gh', 0o755); }
process.env.PATH = GH + path.delimiter + process.env.PATH;
const reset = () => { for (const f of fs.readdirSync(GH)) if (!/^gh(\.cmd|-fake\.js)?$/.test(f)) fs.rmSync(GH + '/' + f); };
const calls = () => { try { return fs.readFileSync(GH + '/log.jsonl', 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l).args.join(' ')); } catch (e) { return []; } };
const body = () => (fs.existsSync(GH + '/body') ? fs.readFileSync(GH + '/body', 'utf8') : null);
const AUTO = 'api -X POST repos/{owner}/{repo}/issues/12/labels -f labels[]=auto-merge'; // the auto-merge label (issue 125)
const LABEL_OFF = 'api -X DELETE repos/{owner}/{repo}/issues/12/labels/auto-merge';
const NATIVE = 'pr merge 12 --auto --merge'; // GitHub's own auto-merge: where no auto-merge Action merges (main, a project without it)
const ACTION = (b) => 'api repos/{owner}/{repo}/contents/.github/workflows/auto-merge.yml?ref=' + b; // is the Action on that branch?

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
  HH.at(d, 'plan'); strongCritic(d); HH.say(d, 'flow ' + mode);
  commit(d, file || 'src/login.js', 'module.exports = 1;\n');
  fs.writeFileSync(d + '/.flow/explain.html', '<html>the result of add login</html>');
  HH.setState(d, Object.assign({ phase: 'explain', approvals: { plan: true, explain: false }, approvedPlan: HH.L.planHash(d), decision: { none: 'set by the test' }, reviewMode: 'strong' }, patch || {}));
  require('../flow-seal').sealPlan(d, HH.state(d));
  assert.equal(HH.cli(d, 'verify').code, 0);
  strongReview(d);
  HH.setState(d, { reviewed: require('../flow-approve').reviewed(d) }); // the project as the review gate saw it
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
    'api repos/{owner}/{repo}/branches/develop/protection', ACTION('develop'), AUTO]);
  assert.match(r.out, /Merges when green/); assert.match(r.out, /develop/); assert.match(r.out, /docs\/flow-runs\/.*result\.html/);
  assert.match(body(), /which colour the new button label should use/); assert.match(body(), /a product taste call/);
  assert.match(body(), /docs\/flow-runs\/.*result\.html/);
});

test('auto-ship: develop without the auto-merge Action (another project): GitHub\'s own auto-merge, never a label nothing would act on (review of #125)', () => {
  const { d } = repo(); autoClosed(d, 'src/login.js'); fs.writeFileSync(GH + '/noaction', '');
  const r = HH.cli(d, 'ship'); assert.equal(r.code, 0, r.err);
  assert.deepEqual(calls().slice(-2), [ACTION('develop'), NATIVE]); assert.ok(!calls().includes(AUTO));
  assert.match(r.out, /Merges when green/);
});

test('auto-ship: into develop the label comes off the way it went on: a push from outside ship, and a re-ship whose fix changes a test (review of #125)', () => {
  const { d } = repo(); autoClosed(d, 'src/login.js');
  assert.equal(HH.cli(d, 'ship').code, 0); assert.ok(calls().includes(AUTO));
  assert.equal(JSON.parse(fs.readFileSync(HH.L.statePath(d).replace(/\.json$/, '.ship.json'), 'utf8'))['feat/x'].via, 'label', 'the ship record keeps the way');
  reset(); fs.writeFileSync(GH + '/auto', '');
  const lines = require('../flow-ship').off(d, ['feat/x']);
  assert.deepEqual(calls(), [LABEL_OFF]); assert.match(lines.join('\n'), /is turned off/);
  fs.writeFileSync(GH + '/auto', ''); fs.writeFileSync(d + '/src/login.test.js', '// weaker\n'); ok(git(d, 'add -A')); ok(git(d, 'commit -qm weaker')); reset(); fs.writeFileSync(GH + '/auto', '');
  const r = HH.cli(d, 'ship'); assert.equal(r.code, 0, r.err); assert.match(r.out, /Needs a reviewer's PASS/);
  assert.ok(calls().includes(LABEL_OFF), 'the label goes off before the fix is pushed: ' + calls().join(' | ')); assert.ok(!calls().includes(AUTO));
});

test('auto-ship: an approved card\'s choices reach the pull request in Plan mode too (review of #125)', () => {
  const { d } = repo(); atResult(d, 'plan'); HH.setState(d, { choices: ['- Where the button goes: the footer — why: one place for actions'] });
  assert.match(HH.say(d, '/flow ok').out, /The user approved the result/); ok(git(d, 'add -A')); ok(git(d, 'commit -qm records')); reset();
  const r = HH.cli(d, 'ship'); assert.equal(r.code, 0, r.err);
  assert.match(body() || '', /Choices made with no interview[\s\S]*Where the button goes: the footer/);
});

test('auto-ship: Implement (the plan page press) ships like Auto, to develop, after the owner\'s ok of the result (review of #125)', () => {
  const { d } = repo(); atResult(d, 'plan'); HH.setState(d, { mode: 'implement' });
  assert.match(HH.say(d, '/flow ok').out, /The user approved the result/); ok(git(d, 'add -A')); ok(git(d, 'commit -qm records')); reset();
  assert.equal(HH.state(d).trunk, 'develop');
  const r = HH.cli(d, 'ship'); assert.equal(r.code, 0, r.err);
  assert.match(calls()[1], /^pr create --base develop /); assert.equal(calls()[calls().length - 1], AUTO);
  assert.match(body(), /Implement \(the user's press; the user approved the result\)/);
});

test('auto-ship: a change to the installed copy (.claude/) beside its sources still merges by itself: CI checks that copy against the sources (review of #125)', () => {
  const { d } = repo(); autoClosed(d, '.claude/hooks/flow-x.js');
  const r = HH.cli(d, 'ship'); assert.equal(r.code, 0, r.err);
  assert.ok(calls().includes(AUTO), calls().join(' | ')); assert.doesNotMatch(r.out, /You merge this one/);
});

test('auto-ship: the develop branch comes from agentio.config.json branches.develop', () => {
  const { d } = repo({ develop: 'staging' }); autoClosed(d);
  const r = HH.cli(d, 'ship'); assert.equal(r.code, 0, r.err);
  assert.ok(calls().includes('pr create --base staging --head feat/x --fill --title add login --body-file -'), calls().join(' | '));
  assert.ok(calls().includes('api repos/{owner}/{repo}/branches/staging/protection')); assert.ok(calls().includes(AUTO));
});

test('auto-ship: a change to what checks the work still waits for the owner\'s merge in auto mode', () => {
  const { d } = repo(); autoClosed(d, 'src/guards/rules/secrets.js');
  const r = HH.cli(d, 'ship'); assert.equal(r.code, 0, r.err);
  assert.ok(calls().some((c) => /^pr create --base develop/.test(c))); assert.ok(!calls().some((c) => /^pr merge/.test(c)));
  assert.match(r.out, /You merge this one: only the owner merges a change to /);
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
  assert.ok(!calls().includes(AUTO), 'no auto-merge into another part'); assert.match(two.out, /stacks on part-1/);
});

test('auto-ship: Plan mode ships to main as before (base, checks and auto-merge on main, no body of its own)', () => {
  const { d } = repo(); atResult(d, 'plan');
  assert.match(HH.say(d, '/flow ok').out, /The user approved the result/); ok(git(d, 'add -A')); ok(git(d, 'commit -qm records')); reset();
  assert.equal(HH.state(d).runDir, undefined, 'Plan mode keeps no run folder');
  const r = HH.cli(d, 'ship'); assert.equal(r.code, 0, r.err);
  assert.deepEqual(calls(), ['pr list --head feat/x --base main --state open --json number,url --limit 1', 'pr create --base main --head feat/x --fill --title add login',
    'api repos/{owner}/{repo}/branches/main/protection', NATIVE]); // into main no Action merges: GitHub's own auto-merge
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

// ---- review round 1 fixes (.flow/REVIEW.md) ----
test('auto-ship fix 1: this file makes its temp folders through test/tmp.js', () => {
  const t = fs.readFileSync(__filename, 'utf8'); assert.ok(!new RegExp('mkdtemp' + 'Sync').test(t)); assert.match(t, /test\/tmp/);
});

test('auto-ship fix 3: the user\'s own /flow ok at an auto flow\'s result still keeps the run folder; ship refuses until it is committed', () => {
  const { d, origin } = repo(); atResult(d, 'auto');
  assert.match(HH.say(d, '/flow ok').out, /approved the result/);
  const s = HH.state(d); assert.match(s.runDir, /^docs\/flow-runs\//); assert.ok(fs.existsSync(d + '/' + s.runDir + '/result.html'));
  const no = HH.cli(d, 'ship'); assert.equal(no.code, 1); assert.match(no.err, /not committed/); assert.ok(!remoteHas(origin, 'feat/x'));
  ok(git(d, 'add -A')); ok(git(d, 'commit -qm records')); reset();
  const r = HH.cli(d, 'ship'); assert.equal(r.code, 0, r.err); assert.ok(remoteHas(origin, 'feat/x'));
});

test('auto-ship fix 3: a closed auto flow with no run folder (the write failed): ship writes it itself, then refuses until it is committed', () => {
  const { d, origin } = repo(); atResult(d, 'auto'); assert.equal(HH.cli(d, 'auto-ok').code, 0);
  const was = HH.state(d).runDir; fs.rmSync(d + '/' + was, { recursive: true, force: true }); HH.setState(d, { runDir: undefined });
  assert.equal(HH.state(d).runDir, undefined);
  const no = HH.cli(d, 'ship'); assert.equal(no.code, 1); assert.doesNotMatch(no.err, /this flow has none/); assert.match(no.err, /not committed/);
  assert.equal(HH.state(d).runDir, was); assert.ok(fs.existsSync(d + '/' + was + '/result.html'), 'ship wrote the folder'); assert.ok(!remoteHas(origin, 'feat/x'));
  ok(git(d, 'add -A')); ok(git(d, 'commit -qm records')); reset();
  assert.equal(HH.cli(d, 'ship').code, 0); assert.ok(remoteHas(origin, 'feat/x'));
});

test('auto-ship fix 8: the develop branch is snapshotted at the close; ship refuses a changed, unsafe or main-like name, and pushes nothing', () => {
  const cases = [['main', /branches\.develop/], ['master', /branches\.develop/], ['--upload-pack=x', /branches\.develop/], ['staging', /changed/]];
  for (const [name, why] of cases) {
    const { d, origin } = repo(); autoClosed(d); assert.equal(HH.state(d).trunk, 'develop', 'the snapshot');
    fs.writeFileSync(d + '/agentio.config.json', JSON.stringify({ branches: { main: 'main', develop: name } })); ok(git(d, 'add -A')); ok(git(d, 'commit -qm cfg'));
    const r = HH.cli(d, 'ship'); assert.equal(r.code, 1, name); assert.match(r.err, why, name); assert.deepEqual(calls(), [], name); assert.ok(!remoteHas(origin, 'feat/x'), name);
  }
  const one = repo({ develop: 'main' }); autoClosed(one.d); // a single-trunk project: develop is main from the start
  const r = HH.cli(one.d, 'ship'); assert.equal(r.code, 1); assert.match(r.err, /branches\.develop/); assert.deepEqual(calls(), []); assert.ok(!remoteHas(one.origin, 'feat/x'));
  const good = repo({ develop: 'staging' }); autoClosed(good.d); assert.equal(HH.state(good.d).trunk, 'staging');
  assert.equal(HH.cli(good.d, 'ship').code, 0); assert.ok(calls().some((c) => /^pr create --base staging /.test(c)));
});

test('auto-ship fix 9: a stopped auto flow never pushes master, develop or origin\'s default branch', () => {
  for (const b of ['master', 'develop', 'trunk']) {
    const { d, origin } = repo({ develop: 'staging' }); atResult(d, 'auto', 'src/login.js', { reviewOpen: true });
    assert.equal(HH.cli(d, 'auto-stop', 'the review still fails').code, 0); ok(git(d, 'branch -m ' + b));
    if (b === 'trunk') ok(git(d, 'symbolic-ref refs/remotes/origin/HEAD refs/remotes/origin/trunk'));
    reset(); const r = HH.cli(d, 'ship'); assert.equal(r.code, 1, b); assert.match(r.err, new RegExp(b)); assert.ok(!remoteHas(origin, b), b); assert.deepEqual(calls(), []);
  }
});

test('auto-ship fix 10: a secret in the explain page or the log: docs/flow-runs is not written; ship says why and pushes nothing', () => {
  const key = 'gh' + 'p_' + 'Ab1Cd2Ef3Gh4Ij5Kl6Mn7Op8Qr9St0Uv1Wx2';
  const { d, origin } = repo(); atResult(d, 'auto'); fs.writeFileSync(d + '/.flow/explain.html', '<html>the token is ' + key + '</html>');
  const r = HH.cli(d, 'auto-ok'); assert.equal(r.code, 0, r.err); assert.match(r.out, /could not be written/); assert.match(r.out, /API key or token/);
  assert.ok(!fs.existsSync(d + '/docs/flow-runs'), 'no run folder'); assert.equal(HH.state(d).runDir, undefined);
  reset(); const s = HH.cli(d, 'ship'); assert.equal(s.code, 1); assert.match(s.err, /API key or token/); assert.deepEqual(calls(), []); assert.ok(!remoteHas(origin, 'feat/x'));
  fs.writeFileSync(d + '/.flow/explain.html', '<html>clean</html>'); require('../flow-timeline').add(d, { k: 'note', text: key }); // the log holds a key
  assert.throws(() => require('../flow-stats').writeRun(d, HH.state(d)), /API key or token/); assert.ok(!fs.existsSync(d + '/docs/flow-runs'), 'no folder left');
});

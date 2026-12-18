'use strict';
// STATE ship (workflow/hooks/flow-ship.js): after the final approval one command pushes the work branch, opens the pull request and
// turns GitHub's auto-merge on; the push gate turns it off again for any other push; STATE start names what is red on GitHub.
// The GitHub tool is a stand-in program put first on the PATH that logs its calls; origin is a bare repo in a temp folder.
// Nothing here reaches GitHub or the network.
const test = require('node:test'); const assert = require('node:assert');
const H = require('../../../guards/test/helper');
const { fs, path, project, cli, say, bash, state, setState, git, gitInit, tmp, L } = H;

// ---- the stand-in GitHub tool: logs each call and answers like gh; files in its folder change the answers ----
const GH = tmp('fakegh-');
fs.writeFileSync(GH + '/gh-fake.js', `'use strict';
const fs = require('fs'); const D = ${JSON.stringify(GH)};
const args = process.argv.slice(2); const a = args.join(' ');
fs.appendFileSync(D + '/log.jsonl', JSON.stringify({ args, cwd: process.cwd() }) + '\\n');
const has = (f) => fs.existsSync(D + '/' + f); const read = (f, d) => (has(f) ? fs.readFileSync(D + '/' + f, 'utf8') : d);
const PR = '{"number":12,"url":"https://github.com/o/r/pull/12"}';
const NOGQL = 'HTTP 403: GitHub GraphQL is not available from Claude Code sessions; use the REST API';
if (/^pr (list|create|view|merge) /.test(a) && has('nographql')) { process.stderr.write(NOGQL + '\\n'); process.exit(1); }
if (a === 'api repos/{owner}/{repo}/pulls/12') { process.stdout.write(JSON.stringify({ number: 12, auto_merge: has('auto') ? { merge_method: 'merge' } : null })); process.exit(0); }
if (a === 'pr merge 12 --auto --merge') { fs.writeFileSync(D + '/auto', ''); process.exit(0); }
if (a === 'pr merge 12 --disable-auto') { fs.rmSync(D + '/auto', { force: true }); process.exit(0); }
if (/^pr list --head /.test(a)) { process.stdout.write(has('pr') ? '[' + PR + ']' : '[]'); process.exit(0); }
if (/^pr create /.test(a)) { fs.writeFileSync(D + '/pr', ''); process.stdout.write('https://github.com/o/r/pull/12\\n'); process.exit(0); }
// REST: the open pull requests into a base, and a new one from the JSON on stdin.
if (/^api repos\\/\\{owner\\}\\/\\{repo\\}\\/pulls\\?state=open&base=[^ ]+&per_page=100$/.test(a)) {
  process.stdout.write(has('pr') ? '[{"number":12,"html_url":"https://github.com/o/r/pull/12","head":{"ref":"feat/x"}},{"number":9,"html_url":"https://github.com/o/r/pull/9","head":{"ref":"other"}}]' : '[]'); process.exit(0);
}
if (a === 'api -X POST repos/{owner}/{repo}/pulls --input -') {
  fs.writeFileSync(D + '/pr', ''); fs.writeFileSync(D + '/restbody', fs.readFileSync(0, 'utf8'));
  process.stdout.write('{"number":12,"html_url":"https://github.com/o/r/pull/12"}'); process.exit(0);
}
// The auto-merge label: on, off (404 when it is not there), read.
if (a === 'api -X POST repos/{owner}/{repo}/issues/12/labels -f labels[]=auto-merge') { fs.writeFileSync(D + '/auto', ''); process.stdout.write('[{"name":"auto-merge"}]'); process.exit(0); }
if (a === 'api -X DELETE repos/{owner}/{repo}/issues/12/labels/auto-merge') {
  if (!has('auto')) { process.stderr.write('gh: Label does not exist (HTTP 404)\\n'); process.exit(1); }
  fs.rmSync(D + '/auto', { force: true }); process.stdout.write('[]'); process.exit(0);
}
if (a === 'api repos/{owner}/{repo}/issues/12/labels') { process.stdout.write(has('auto') ? '[{"name":"auto-merge"}]' : '[]'); process.exit(0); }
if (/^api repos\\/\\{owner\\}\\/\\{repo\\}\\/branches\\/(main|develop)\\/protection$/.test(a)) {
  if (has('protectfail')) { process.stderr.write('gh: Resource not accessible by integration (HTTP 403)\\n'); process.exit(1); }
  if (has('noprotect')) { process.stderr.write('gh: Branch not protected (HTTP 404)\\n'); process.exit(1); }
  process.stdout.write('{"required_status_checks":{"strict":true,"contexts":["test"]}}'); process.exit(0);
}
if (a === 'api repos/{owner}/{repo}/rules/branches/main?per_page=100') {
  if (has('rulesfail')) { process.stderr.write('gh: Bad Gateway (HTTP 502)\\n'); process.exit(1); }
  process.stdout.write(read('rules', '[]')); process.exit(0);
}
if (/^pr list --state open /.test(a)) { process.stdout.write(read('prs', '[]')); process.exit(0); }
if (/^run list /.test(a)) { process.stdout.write(read('runs', '[]')); process.exit(0); }
process.stderr.write('unknown gh call: ' + a + '\\n'); process.exit(2);
`);
if (process.platform === 'win32') fs.writeFileSync(GH + '/gh.cmd', '@"' + process.execPath + '" "%~dp0gh-fake.js" %*\r\n');
else { fs.writeFileSync(GH + '/gh', '#!/bin/sh\nexec "' + process.execPath + '" "$(dirname "$0")/gh-fake.js" "$@"\n'); fs.chmodSync(GH + '/gh', 0o755); }
const PATH0 = process.env.PATH; process.env.PATH = GH + path.delimiter + PATH0; // first on the path, for every command this file runs
const ctl = (f, v) => (v === null ? fs.rmSync(GH + '/' + f, { force: true }) : fs.writeFileSync(GH + '/' + f, String(v)));
const calls = () => { try { return fs.readFileSync(GH + '/log.jsonl', 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l).args.join(' ')); } catch (e) { return []; } };
/** A clean stand-in: no pull request yet, main protected, nothing logged. */
const reset = () => { for (const f of fs.readdirSync(GH)) if (!/^gh(\.cmd|-fake\.js)?$/.test(f)) fs.rmSync(GH + '/' + f); };
// Into main no auto-merge Action merges (it merges only into develop, issue 125): GitHub's own auto-merge, as before.
const AUTO = 'pr merge 12 --auto --merge'; const OFF = 'pr merge 12 --disable-auto';
const READ = 'api repos/{owner}/{repo}/pulls/12'; // is GitHub's own auto-merge on? read through REST before turning it off
/** The log emptied; the pull request and its auto-merge stay as they are. */
const relog = () => fs.rmSync(GH + '/log.jsonl', { force: true });

/** A project on the work branch feat/x, its origin a bare repo that has main. */
function repo(cfg) {
  const origin = tmp('shiporigin-'); git(origin, 'init -q --bare');
  const d = project(cfg); fs.writeFileSync(d + '/.gitignore', '.flow/\n'); fs.writeFileSync(d + '/green', ''); gitInit(d);
  git(d, 'remote add origin "' + origin + '"'); assert.equal(git(d, 'push -q origin main').status, 0); git(d, 'switch -q -c feat/x');
  return { d, origin };
}
const commit = (d, file, text) => { fs.mkdirSync(path.dirname(d + '/' + file), { recursive: true }); fs.writeFileSync(d + '/' + file, text); git(d, 'add -A'); assert.equal(git(d, 'commit -qm "change ' + file + '"').status, 0); };
const remoteHas = (origin, branch) => git(origin, 'rev-parse -q --verify refs/heads/' + branch).status === 0;
/** A flow that changed `file`, closed by the user's final approval, its work committed. */
function closed(d, file) {
  assert.equal(cli(d, 'start', 'feature', 'add login').code, 0);
  setState(d, { phase: 'explain' }); fs.writeFileSync(d + '/.flow/explain.html', '<html>');
  assert.equal(cli(d, 'decision', '--none', 'nothing new was decided').code, 0);
  commit(d, file || 'src/login.js', 'module.exports = 1;\n');
  const ok = say(d, 'ok'); assert.match(ok.out, /The user approved the result/); assert.equal(state(d).active, false);
  git(d, 'add -A'); git(d, 'commit -qm records'); reset();
}
const ship = (d) => cli(d, 'ship');
const lines = (r) => r.out.trim().split('\n');

test('After the final approval, ship pushes the branch, opens the pull request to main and turns auto-merge on', () => {
  const { d, origin } = repo(); closed(d);
  const r = ship(d); assert.equal(r.code, 0, r.err);
  assert.ok(remoteHas(origin, 'feat/x'), 'the branch is on origin');
  assert.deepEqual(calls(), ['pr list --head feat/x --base main --state open --json number,url --limit 1', 'pr create --base main --head feat/x --fill --title add login',
    'api repos/{owner}/{repo}/branches/main/protection', AUTO]);
  assert.ok(lines(r).length <= 5, r.out); assert.match(r.out, /Pushed feat\/x/); assert.match(r.out, /https:\/\/github\.com\/o\/r\/pull\/12/); assert.match(r.out, /Merges when green/);
  // Shipped again with nothing new: the open pull request is used, not a second one.
  relog(); const again = ship(d); assert.equal(again.code, 0, again.err);
  assert.ok(!calls().some((c) => /^pr create/.test(c)), 'no second pull request'); assert.ok(calls().includes(AUTO));
});

test('Ship is refused while a flow is open, on the main branch, and where no flow was approved; nothing is pushed', () => {
  const { d, origin } = repo(); reset();
  const none = ship(d); assert.equal(none.code, 1); assert.match(none.err, /after a flow's final approval/);
  assert.equal(cli(d, 'start', 'feature', 'add login').code, 0); reset();
  const open = ship(d); assert.equal(open.code, 1); assert.match(open.err, /a flow is open/);
  const m = repo(); closed(m.d); git(m.d, 'switch -q main'); git(m.d, 'merge -q feat/x');
  const onMain = ship(m.d); assert.equal(onMain.code, 1); assert.match(onMain.err, /main branch: ship works from a work branch only/);
  assert.ok(!remoteHas(origin, 'feat/x') && !remoteHas(m.origin, 'feat/x')); assert.deepEqual(calls(), [], 'the GitHub tool was not called');
});

test('A branch that changes what checks the work gets its pull request, and auto-merge stays off: the owner merges it', () => {
  // The one owner-only list the auto-merge Action reads too (flow-lib ownerMerges): the installer and the board scripts are on it (review of #125).
  for (const file of ['.github/workflows/ci.yml', 'src/guards/rules/push-main.js', 'install.js', 'src/scripts/board/x.js']) {
    const { d, origin } = repo(); closed(d, file);
    const r = ship(d); assert.equal(r.code, 0, r.err); assert.ok(remoteHas(origin, 'feat/x'));
    assert.ok(calls().some((c) => /^pr create/.test(c)), 'the pull request is opened'); assert.ok(!calls().some((c) => /^pr merge|labels/.test(c)), file + ': no merge call');
    assert.match(r.out, /You merge this one: only the owner merges a change to /);
  }
});

test('Main without required checks: the pull request is opened, auto-merge is not turned on', () => {
  const { d } = repo(); closed(d); ctl('noprotect', '');
  const r = ship(d); assert.equal(r.code, 0, r.err);
  assert.ok(calls().some((c) => /^pr create/.test(c))); assert.ok(!calls().some((c) => /^pr merge/.test(c)));
  assert.match(r.out, /Auto-merge not turned on: main has no required checks/);
});

// ---- required checks kept in a ruleset count too (issue 96): asked only when branch protection gave none ----
const RULES = 'api repos/{owner}/{repo}/rules/branches/main?per_page=100';
const CHECK_RULE = '[{"type":"deletion"},{"type":"required_status_checks","parameters":{"required_status_checks":[{"context":"test"}]}}]';
const merges = () => calls().filter((c) => c === AUTO || /^pr merge/.test(c));

// ---- a cloud session (issue 125): GraphQL is refused, so ship opens the pull request through REST and labels it there ----
test('GraphQL refused: ship opens the pull request through REST; into main (no auto-merge Action) GitHub\'s own auto-merge cannot be turned on, and the line says so', () => {
  const { d, origin } = repo(); closed(d); ctl('nographql', '');
  const r = ship(d); assert.equal(r.code, 0, r.err);
  assert.ok(remoteHas(origin, 'feat/x'));
  assert.deepEqual(calls(), ['pr list --head feat/x --base main --state open --json number,url --limit 1',
    'api repos/{owner}/{repo}/pulls?state=open&base=main&per_page=100', 'api -X POST repos/{owner}/{repo}/pulls --input -',
    'api repos/{owner}/{repo}/branches/main/protection', AUTO]);
  const sent = JSON.parse(fs.readFileSync(GH + '/restbody', 'utf8'));
  assert.deepEqual([sent.head, sent.base, sent.title], ['feat/x', 'main', 'add login']);
  assert.match(r.out, /https:\/\/github\.com\/o\/r\/pull\/12/); assert.match(r.out, /needs GraphQL.*no auto-merge Action\. The owner merges it/); assert.doesNotMatch(r.out, /Merges when green/);
  assert.ok(!calls().some((c) => /labels/.test(c)), 'no label: nothing would merge it into main');
  // Again: the open pull request is found through REST (by its branch), not opened twice.
  relog(); const again = ship(d); assert.equal(again.code, 0, again.err);
  assert.ok(!calls().includes('api -X POST repos/{owner}/{repo}/pulls --input -'), 'no second pull request'); assert.match(again.out, /#12 \(open already\)/);
});

test('Required checks only in a ruleset: auto-merge is turned on', () => {
  const { d } = repo(); closed(d); ctl('noprotect', ''); ctl('rules', CHECK_RULE);
  const r = ship(d); assert.equal(r.code, 0, r.err);
  assert.ok(calls().includes(RULES)); assert.deepEqual(merges(), [AUTO]); assert.match(r.out, /Merges when green/);
});

test('Required checks in branch protection: the rulesets are not asked', () => {
  const { d } = repo(); closed(d);
  const r = ship(d); assert.equal(r.code, 0, r.err);
  assert.ok(!calls().includes(RULES)); assert.deepEqual(merges(), [AUTO]);
});

test('No required checks anywhere: both places are asked, auto-merge stays off', () => {
  for (const rules of ['[]', '[{"type":"pull_request"},{"type":"required_status_checks","parameters":{"required_status_checks":[]}}]', '{"message":"odd"}']) {
    const { d } = repo(); closed(d); ctl('noprotect', ''); ctl('rules', rules);
    const r = ship(d); assert.equal(r.code, 0, r.err);
    assert.ok(calls().includes(RULES), rules); assert.deepEqual(merges(), [], rules);
    assert.match(r.out, /Auto-merge not turned on: main has no required checks/, rules);
  }
});

test('GitHub does not answer which checks are required: auto-merge stays off and the line says why', () => {
  for (const [fail, why] of [[['noprotect', 'rulesfail'], /Bad Gateway/], [['protectfail'], /Resource not accessible/], [['protectfail', 'rulesfail'], /Resource not accessible|Bad Gateway/]]) {
    const { d } = repo(); closed(d); fail.forEach((f) => ctl(f, ''));
    const r = ship(d); assert.equal(r.code, 0, r.err);
    assert.deepEqual(merges(), [], fail.join()); assert.ok(calls().some((c) => /^pr create/.test(c)));
    assert.match(r.out, /Auto-merge not turned on: GitHub did not answer which checks main requires \(/, fail.join()); assert.match(r.out, why);
    assert.doesNotMatch(r.out, /has no required checks/);
  }
});

test('Branch protection cannot be read but a ruleset has required checks: auto-merge is turned on', () => {
  const { d } = repo(); closed(d); ctl('protectfail', ''); ctl('rules', CHECK_RULE);
  const r = ship(d); assert.equal(r.code, 0, r.err);
  assert.deepEqual(merges(), [AUTO]); assert.match(r.out, /Merges when green/);
});

test('Without the GitHub tool ship pushes, says one "not merged" line and ends with exit 0', () => {
  const { d, origin } = repo(); closed(d);
  process.env.PATH = PATH0; let r; try { r = ship(d); } finally { process.env.PATH = GH + path.delimiter + PATH0; }
  assert.equal(r.code, 0, r.err); assert.ok(remoteHas(origin, 'feat/x'));
  assert.equal(lines(r).filter((l) => /^not merged: /.test(l)).length, 1, r.out); assert.equal(lines(r).length, 3, r.out); assert.deepEqual(calls(), []);
});

test('A cheap check that fails stops ship with its failing line, before the push', () => {
  const { d, origin } = repo();
  fs.writeFileSync(d + '/modules.json', '{}'); fs.mkdirSync(d + '/src/workflow/hooks', { recursive: true }); fs.writeFileSync(d + '/src/workflow/hooks/flow-state.js', '');
  fs.writeFileSync(d + '/install.js', "console.error('differs   .claude/hooks/x.js'); process.exit(1);\n");
  closed(d);
  const r = ship(d); assert.equal(r.code, 1); assert.match(r.err, /install\.js --home --check \.` fails: differs {3}\.claude\/hooks\/x\.js/);
  assert.ok(!remoteHas(origin, 'feat/x')); assert.deepEqual(calls(), []);
});

test('A plain git push to a shipped branch turns auto-merge off first and says so; ship turns it on again', () => {
  const { d } = repo(); closed(d); assert.equal(ship(d).code, 0);
  commit(d, 'src/login.js', 'module.exports = 2;\n'); relog();
  const p = bash(d, 'git push origin feat/x'); assert.equal(p.code, 0, p.err);
  assert.deepEqual(calls(), [READ, OFF]); assert.match(p.out, /\[ship\] Auto-merge of pull request #12 \(feat\/x\) is turned off/);
  relog(); assert.deepEqual((bash(d, 'git push origin other'), calls()), [], 'a push of another branch touches nothing');
  const r = ship(d); assert.equal(r.code, 0, r.err); assert.ok(calls().includes(AUTO), 'the fix touched no test: on again');
});

test('A ship record from before the auto-merge Action (no "via"): a push turns GitHub\'s own auto-merge off, never only a label (review of #125)', () => {
  const { d } = repo(); closed(d); assert.equal(ship(d).code, 0);
  const f = L.statePath(d).replace(/\.json$/, '.ship.json'); const recs = JSON.parse(fs.readFileSync(f, 'utf8'));
  delete recs['feat/x'].via; fs.writeFileSync(f, JSON.stringify(recs)); // as the older kit wrote it
  commit(d, 'src/login.js', 'module.exports = 4;\n'); relog();
  const p = bash(d, 'git push origin feat/x'); assert.equal(p.code, 0, p.err);
  assert.deepEqual(calls(), [READ, OFF]);
});

test('A cloud session (GraphQL refused) re-ships a test fix where auto-merge was never on: REST shows it off, the fix is pushed (review of #125)', () => {
  const { d } = repo(); closed(d); ctl('noprotect', ''); ctl('rules', '[]'); // no required checks: auto-merge is not turned on
  assert.match(ship(d).out, /Auto-merge not turned on/);
  ctl('nographql', ''); commit(d, 'src/_tests/login.test.js', '// changed\n'); relog();
  const r = ship(d); assert.equal(r.code, 0, r.err);
  assert.doesNotMatch(r.out, /could not be turned off/); assert.ok(calls().includes(READ)); assert.ok(!calls().includes(OFF), 'nothing to turn off');
});

test('A re-ship whose fix changes a test file does not turn auto-merge on (it needs a reviewer\'s PASS); a fix that changes none does', () => {
  const { d } = repo(); closed(d); assert.equal(ship(d).code, 0);
  commit(d, 'src/login.js', 'module.exports = 3;\n'); relog();
  let r = ship(d); assert.equal(r.code, 0, r.err); assert.ok(calls().includes(AUTO), 'a fix with no test or checker file: on');
  commit(d, 'src/_tests/login.test.js', '// weaker\n'); relog();
  r = ship(d); assert.equal(r.code, 0, r.err); assert.match(r.out, /Needs a reviewer's PASS: not turned on/);
  assert.ok(calls().indexOf(OFF) >= 0 && calls().indexOf(OFF) < calls().findIndex((c) => /^pr list --head/.test(c)), 'auto-merge, on since the last ship, goes off before the fix is pushed: ' + calls().join(' | ')); assert.ok(!calls().includes(AUTO), 'and is not turned on');
  relog(); r = ship(d); assert.ok(!calls().includes(AUTO), 'asking again changes nothing');
  // A PASS record the agent writes itself changes nothing.
  fs.writeFileSync(d + '/.flow/REVIEW.md', 'Reviewer: codebase-owner\nModel: test\nI did not write this.\nReviewed: code ' + L.treeHash(d) + '\n\nRESULT: PASS\n'); relog();
  r = ship(d); assert.ok(!calls().includes(AUTO), 'a self-written record'); assert.match(r.out, /Needs a reviewer's PASS/);
});

test('STATE start names a red pull request and a red main; with all green it adds nothing; without the GitHub tool it still starts', () => {
  const a = repo(); reset();
  ctl('prs', JSON.stringify([{ number: 7, title: 'add logout', url: 'https://github.com/o/r/pull/7', statusCheckRollup: [{ name: 'test (windows)', conclusion: 'FAILURE' }] }, { number: 8, title: 'green one', url: 'https://github.com/o/r/pull/8', statusCheckRollup: [{ name: 'test', conclusion: 'SUCCESS' }] }]));
  ctl('runs', JSON.stringify([{ conclusion: 'failure', workflowName: 'tests', url: 'https://github.com/o/r/actions/runs/1' }]));
  const red = cli(a.d, 'start', 'feature', 'add login'); assert.equal(red.code, 0, red.err);
  assert.match(red.out, /Red pull request #7 "add logout" \(test \(windows\)\): https:\/\/github\.com\/o\/r\/pull\/7/); assert.doesNotMatch(red.out, /#8/); assert.match(red.out, /The last run on main is red \(tests\)/);
  const b = repo(); reset();
  const green = cli(b.d, 'start', 'feature', 'add login'); assert.equal(green.code, 0); assert.doesNotMatch(green.out, /GitHub|pull request/i);
  const c = repo(); process.env.PATH = PATH0; let gone; try { gone = cli(c.d, 'start', 'feature', 'add login'); } finally { process.env.PATH = GH + path.delimiter + PATH0; }
  assert.equal(gone.code, 0, gone.err); assert.equal(state(c.d).active, true); assert.equal(gone.out.split('\n').filter((l) => /GitHub/.test(l)).length, 1, gone.out);
});

// ---- the branch work lands on (issue 94): branches.develop when the config names it, else main with a line saying so ----
const DEV = { branches: { main: 'main', develop: 'develop' } };
const NOTICE = 'No branches.develop in agentio.config.json: shipping to main.';
/** A project whose config names develop, with develop on origin. */
function devRepo() { const r = repo(DEV); assert.equal(git(r.d, 'push -q origin main:develop').status, 0); return r; }

test('A config that names develop: ship opens the pull request against develop and reads develop\'s protection; no fallback line', () => {
  const { d, origin } = devRepo(); closed(d);
  const r = ship(d); assert.equal(r.code, 0, r.err); assert.ok(remoteHas(origin, 'feat/x'));
  assert.deepEqual(calls(), ['pr list --head feat/x --base develop --state open --json number,url --limit 1', 'pr create --base develop --head feat/x --fill --title add login',
    'api repos/{owner}/{repo}/branches/develop/protection', 'api repos/{owner}/{repo}/contents/.github/workflows/auto-merge.yml?ref=develop', AUTO]);
  assert.match(r.out, /Pull request #12 opened on develop/); assert.match(r.out, /Merges when green/); assert.doesNotMatch(r.out, /No branches\.develop/);
});

test('A config that names no develop: ship goes to main and says so in its first line, on every ship', () => {
  const { d } = repo(); closed(d);
  const first = ship(d); assert.equal(first.code, 0, first.err); assert.equal(lines(first)[0], NOTICE);
  assert.ok(calls().includes('pr create --base main --head feat/x --fill --title add login'));
  relog(); const again = ship(d); assert.equal(again.code, 0, again.err); assert.equal(lines(again)[0], NOTICE);
});

test('Ship from the develop branch is refused when develop is where work lands; nothing is pushed', () => {
  const { d, origin } = devRepo(); closed(d); git(d, 'switch -q -c develop');
  const r = ship(d); assert.equal(r.code, 1); assert.match(r.err, /this is develop, the branch work lands on: ship works from a work branch only/);
  assert.ok(!remoteHas(origin, 'feat/x')); assert.deepEqual(calls(), []);
});

test('A pull request shipped to main before the config named develop is re-shipped to main, not moved', () => {
  const { d } = repo(); closed(d); assert.equal(ship(d).code, 0);
  H.config(d, DEV); git(d, 'add -A'); assert.equal(git(d, 'commit -qm "name develop"').status, 0); relog();
  const r = ship(d); assert.equal(r.code, 0, r.err);
  assert.ok(calls().includes('pr list --head feat/x --base main --state open --json number,url --limit 1'), calls().join('\n')); assert.ok(!calls().some((c) => /develop/.test(c)));
});

test('STATE start names a red last run on develop when develop is where work lands', () => {
  const { d } = devRepo(); reset();
  ctl('runs', JSON.stringify([{ conclusion: 'failure', workflowName: 'tests', url: 'https://github.com/o/r/actions/runs/1' }]));
  const red = cli(d, 'start', 'feature', 'add login'); assert.equal(red.code, 0, red.err);
  assert.match(red.out, /The last run on develop is red \(tests\)/);
  assert.ok(calls().some((c) => /^run list --branch develop /.test(c)), calls().join('\n'));
});

test('A config that names develop while origin has no such branch (a fresh install): ship goes to main and says so', () => {
  const { d } = repo(DEV); closed(d);
  const r = ship(d); assert.equal(r.code, 0, r.err);
  assert.equal(lines(r)[0], 'origin has no develop branch (branches.develop in agentio.config.json): shipping to main.');
  assert.deepEqual(calls(), ['pr list --head feat/x --base main --state open --json number,url --limit 1', 'pr create --base main --head feat/x --fill --title add login',
    'api repos/{owner}/{repo}/branches/main/protection', AUTO]);
  // Shipped again: the pull request stays where it was opened.
  relog(); const again = ship(d); assert.equal(again.code, 0, again.err); assert.ok(!calls().some((c) => /develop/.test(c)), calls().join('\n'));
  // STATE start names a red main there: that is where this project's work lands.
  const s = repo(DEV); reset(); ctl('runs', JSON.stringify([{ conclusion: 'failure', workflowName: 'tests', url: 'https://github.com/o/r/actions/runs/1' }]));
  const red = cli(s.d, 'start', 'feature', 'add login'); assert.equal(red.code, 0, red.err); assert.match(red.out, /The last run on main is red \(tests\)/);
  assert.ok(calls().some((c) => /^run list --branch main /.test(c)), calls().join('\n'));
});

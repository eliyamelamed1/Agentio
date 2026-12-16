'use strict';
// guards/prepush.js: a push waits for the project's own checks (commands.test / typecheck / lint), as a PreToolUse rule on
// `git push` and as a real git pre-push hook (node install.js --git-hook <repo>).
const test = require('node:test'); const assert = require('node:assert');
const H = require('./helper');
const { fs, path, cp, project, config, bash, tmp, installInto } = H;
const red = (d) => fs.rmSync(d + '/green', { force: true }); const green = (d) => fs.writeFileSync(d + '/green', '');
const lockEnv = () => ({ AGENTIO_LOCK_DIR: tmp('guardslock-') });

test('The pre-push gate blocks a push when a check is red', () => {
  const d = project(); red(d);
  const r = bash(d, 'git push origin feat', { env: lockEnv() });
  assert.equal(r.code, 2); assert.match(r.err, /^\[prepush\] Blocked: the pre-push gate is red in .+ \(test: FAIL\)\. Fix it, then push again\./);
  config(d, { commands: { test: 'node check.js', lint: 'node -e "process.exit(3)"' } }); green(d);
  assert.match(bash(d, 'git push', { env: lockEnv() }).err, /\(lint: FAIL\)/, 'every configured check counts');
});
test('A green gate lets the push through; other git commands never run it', () => {
  const d = project(); green(d);
  const r = bash(d, 'git push -u origin feat', { env: lockEnv() }); assert.equal(r.code, 0, r.err);
  red(d); assert.equal(bash(d, 'git status && git log --oneline', { env: lockEnv() }).code, 0, 'not a push');
});
test('No check configured: the push is allowed with a one-line note', () => {
  const d = tmp('guardsbare-');
  const r = bash(d, 'git push origin feat', { env: lockEnv() }); assert.equal(r.code, 0, r.err);
  const ctx = JSON.parse(r.out).hookSpecificOutput;
  assert.equal(ctx.hookEventName, 'PreToolUse');
  assert.match(ctx.additionalContext, /^\[prepush\] No test, typecheck or lint command is set for .+: the push was not checked\.$/);
});
test('flow.localTests "own" with no flow open: the push runs no test command and says in one line that GitHub checks it; without the switch the test runs', () => {
  const mark = "require('fs').appendFileSync('ran', 'x'); process.exit(1)";
  const d = project({ commands: { test: 'node check.js' }, flow: { localTests: 'own' } }); fs.writeFileSync(d + '/check.js', mark);
  const r = bash(d, 'git push origin feat', { env: lockEnv() }); assert.equal(r.code, 0, r.err);
  assert.equal(JSON.parse(r.out).hookSpecificOutput.additionalContext, '[prepush] GitHub checks this change on its pull request.');
  assert.ok(!fs.existsSync(d + '/ran'), 'no test command ran');
  const off = project({ commands: { test: 'node check.js' } }); fs.writeFileSync(off + '/check.js', mark);
  assert.equal(bash(off, 'git push origin feat', { env: lockEnv() }).code, 2, 'switch off: the red test refuses the push'); assert.ok(fs.existsSync(off + '/ran'));
});
test('A push from the home runs the home\'s checks; a push inside projects/<x> runs that project\'s', () => {
  const home = tmp('guardshome-'); config(home, { home: true, commands: { test: 'node -e "process.exit(1)"' } });
  const app = home + '/projects/app'; fs.mkdirSync(app, { recursive: true }); config(app, { commands: { test: 'node -e "process.exit(0)"' } });
  const opts = { root: home, env: lockEnv() };
  assert.equal(bash(app, 'git push origin feat', opts).code, 0, 'the project is green');
  assert.equal(bash(home, 'git -C projects/app push origin feat', opts).code, 0, 'git -C names the project');
  assert.equal(bash(home, 'cd projects/app && git push', opts).code, 0, 'so does cd');
  const r = bash(home, 'git push origin feat', opts); assert.equal(r.code, 2); assert.match(r.err, /red in home \(test: FAIL\)/);
  assert.match(bash(app, 'cd ../.. && git push', opts).err, /red in home/);
  assert.match(bash(home, 'cd "$X" && git push', opts).err, /^\[prepush\] Blocked: the gate cannot tell which project this push is from/);
});
test('A push from a folder the gate cannot find is refused, never reported as "no command is set" (2026-12-14)', () => {
  const d = project(); red(d);
  const r = bash(d, 'cd ' + d + '-gone && git push origin feat', { env: lockEnv() });
  assert.equal(r.code, 2, 'a folder that is not there has no config: that is unknown, not "nothing to check"\n' + r.out);
  assert.match(r.err, /^\[prepush\] Blocked: the gate cannot find the folder this push runs in \(.+-gone\)\. .*full path/);
  assert.doesNotMatch(r.out + r.err, /No test, typecheck or lint command is set/);
  if (process.platform !== 'win32') return;
  // Git Bash names a drive as /c/...: read as C:/c/... it is a folder with no config, and the red push went through with a note.
  const msys = d.replace(/^([A-Za-z]):/, (m, l) => '/' + l.toLowerCase());
  for (const cmd of ['cd ' + msys + ' && git push origin feat', 'git -C ' + msys + ' push origin feat', 'cd /cygdrive' + msys + ' && git push', 'cd /mnt' + msys + ' && git push']) {
    const p = bash(d, cmd, { env: lockEnv() }); assert.equal(p.code, 2, cmd + '\n' + p.out); assert.match(p.err, /red in .+ \(test: FAIL\)/, cmd);
  }
});
test('The heavy lock: a live holder blocks the gate; a dead one is cleared', () => {
  const d = project(); green(d); const env = lockEnv(); const lock = env.AGENTIO_LOCK_DIR + '/agentio-heavy.lock';
  fs.mkdirSync(lock); fs.writeFileSync(lock + '/owner.json', JSON.stringify({ pid: process.pid, start: Date.now(), label: 'e2e' }));
  const r = bash(d, 'git push origin feat', { env }); assert.equal(r.code, 2);
  assert.match(r.err, new RegExp('another heavy run holds the lock \\(pid ' + process.pid + ', e2e\\)'));
  fs.writeFileSync(lock + '/owner.json', JSON.stringify({ pid: 2147483646, start: Date.now(), label: 'gone' }));
  assert.equal(bash(d, 'git push origin feat', { env }).code, 0, 'a dead holder is cleared');
  assert.equal(fs.existsSync(lock), false, 'released after the run');
});
test('--git-hook installs a real pre-push hook that calls the same gate; an existing hook is never overwritten', () => {
  const remote = tmp('guardsremote-'); H.git(remote, 'init -q --bare');
  const d = project(); H.gitInit(d); H.git(d, 'remote add origin ' + remote);
  let r = installInto(d, '--git-hook'); assert.equal(r.status, 0, r.stderr + r.stdout); assert.match(r.stdout, /pre-push hook/);
  const hook = d + '/.git/hooks/pre-push'; assert.match(fs.readFileSync(hook, 'utf8'), /prepush\.js/);
  if (process.platform !== 'win32') assert.ok(fs.statSync(hook).mode & 0o100, 'executable');
  const push = () => H.git(d, 'push -q origin HEAD:refs/heads/feat');
  let p = push(); assert.notEqual(p.status, 0, 'red: refused'); assert.match(p.stdout + p.stderr, /pre-push gate is red/);
  green(d); p = push(); assert.equal(p.status, 0, p.stdout + p.stderr);
  assert.equal(installInto(d, '--git-hook').status, 0, 'again: ours is updated in place');
  const e = project(); H.gitInit(e); fs.writeFileSync(e + '/.git/hooks/pre-push', '#!/bin/sh\necho mine\n');
  r = installInto(e, '--git-hook'); assert.equal(r.status, 1);
  assert.match(r.stderr, /already has a pre-push hook .* not ours/); assert.equal(fs.readFileSync(e + '/.git/hooks/pre-push', 'utf8'), '#!/bin/sh\necho mine\n');
});
/** A project whose test passes, counts its runs in a file outside the project, and fails while the file `fail` there exists. */
function counted() {
  const out = tmp('guardscount-'); const d = tmp('guardsproj-');
  fs.writeFileSync(d + '/check.js', "const fs=require('fs');const c=process.argv[2];fs.appendFileSync(c+'/runs','x');if(fs.existsSync(c+'/fail')){console.log('TAP version 13');console.log('not ok 1 - login works');console.log('  expected: 200');console.log('  actual: 500');console.log('Error: boom');for(let i=0;i<30;i++)console.log('    at Object.<anonymous> (/x/y.js:'+i+':1)');process.exit(1)}");
  config(d, { commands: { test: 'node check.js "' + out + '"' } });
  return { d, out, runs: () => { try { return fs.readFileSync(out + '/runs', 'utf8').length; } catch (e) { return 0; } } };
}
test('A recent green record of the same tree lets the push through without running the checks; a changed tree runs them again', () => {
  const p = counted(); const env = lockEnv();
  assert.equal(bash(p.d, 'git push origin feat', { env }).code, 0); assert.equal(p.runs(), 1);
  fs.writeFileSync(p.out + '/fail', ''); // the check would fail now, but the tree is the one that ran green
  assert.equal(bash(p.d, 'git push origin feat', { env }).code, 0, 'allowed from the record'); assert.equal(p.runs(), 1, 'not run');
  fs.writeFileSync(p.d + '/new.js', '1'); // the tree changed after the green record
  const r = bash(p.d, 'git push origin feat', { env }); assert.equal(p.runs(), 2, 'ran again'); assert.equal(r.code, 2);
  assert.match(r.err, /^\[prepush\] Blocked: the pre-push gate is red in .+ \(test: FAIL\)\. Fix it, then push again\./, 'red names the check');
});
test('The flow\'s verified tree counts as a green record', () => {
  const p = counted(); H.cli(p.d, 'start', 'feature', 'x'); fs.writeFileSync(p.out + '/fail', '');
  H.setState(p.d, { verified: true, verifiedTree: H.L.treeHash(p.d) });
  assert.equal(bash(p.d, 'git push origin feat', { env: lockEnv() }).code, 0); assert.equal(p.runs(), 0);
});
test('The block shows the meaningful last lines of the failing check: no stack frames, at most 15 lines', () => {
  const p = counted(); fs.writeFileSync(p.out + '/fail', '');
  const r = bash(p.d, 'git push', { env: lockEnv() }); assert.equal(r.code, 2);
  const shown = r.err.split('\n').slice(1).filter(Boolean);
  assert.ok(shown.length <= 15, shown.length); assert.ok(!shown.some((l) => /^\s+at /.test(l)), 'no stack frames');
  for (const re of [/not ok 1 - login works/, /expected: 200/, /actual: 500/, /Error: boom/]) assert.match(r.err, re);
});
test('Past its own deadline (under the hook timeout) the gate blocks and names the command to run by hand; a hand run is remembered', () => {
  const d = tmp('guardsslow-'); config(d, { commands: { test: 'node -e "setTimeout(() => {}, 8000)"' } });
  const r = bash(d, 'git push origin feat', { env: Object.assign(lockEnv(), { AGENTIO_PREPUSH_DEADLINE_SEC: '2' }) });
  assert.equal(r.code, 2);
  assert.match(r.err, /^\[prepush\] Blocked: the checks did not finish in time \(2 s inside the hook\)\. Run them yourself in the background \(no time limit there\): `cd ".+" && node ".+prepush\.js" --run` \(it runs node -e .+\), or in parts, one after the other: `.+ --part 1\/2`, then `--part 2\/2`\. Then push again: .+$/m);
  config(d, { commands: { test: 'node -e 0' } }); // the user's hand run: prepush.js --run
  const G = require(path.join(H.ROOT, 'src', 'guards', 'prepush.js'));
  const hand = cp.spawnSync(process.execPath, [path.join(H.ROOT, 'src', 'guards', 'prepush.js'), '--run'], { cwd: d, encoding: 'utf8', env: Object.assign({}, process.env, lockEnv()) });
  assert.equal(hand.status, 0, hand.stderr); assert.match(hand.stdout, /this tree is remembered/); assert.ok(fs.existsSync(G.recordFile(d)));
  assert.equal(bash(d, 'git push origin feat', { env: lockEnv() }).code, 0);
});
test('The PreToolUse hook timeout and the gate\'s deadline: 300 s, 30 s apart', () => {
  const U = require(path.join(H.ROOT, 'src', 'workflow', 'hooks', 'agentio-user-hooks.js')); const G = require(path.join(H.ROOT, 'src', 'guards', 'prepush.js'));
  assert.equal(U.HOOK_TIMEOUT.PreToolUse, 300); const env = process.env.AGENTIO_PREPUSH_DEADLINE_SEC; delete process.env.AGENTIO_PREPUSH_DEADLINE_SEC;
  assert.equal(G.deadlineSec(), 270); if (env) process.env.AGENTIO_PREPUSH_DEADLINE_SEC = env;
});
void path; void cp;

test('by hand and in the git hook the whole suite runs to its end; inside the hook a check stops at what is left of the deadline', () => {
  const G = require('../prepush.js');
  assert.equal(G.checkTimeout({ timeoutSec: 240 }, Infinity), 24 * 3600, 'no deadline: no 240 s cap');
  assert.equal(G.checkTimeout({ timeoutSec: 240 }, 100), 100); assert.equal(G.checkTimeout({ timeoutSec: 240 }, 900), 240); assert.equal(G.checkTimeout({}, 0), 1);
});
test('In parts: every part green on one tree lets the push through; a changed tree starts over', () => {
  // The check passes only as a part (AGENTIO_TEST_PART set by prepush.js --part), so the push itself never makes it green.
  const d = tmp('guardsparts-'); config(d, { commands: { test: 'node -e "process.exit(process.env.AGENTIO_TEST_PART ? 0 : 1)"' } });
  const env = lockEnv(); const G = require(path.join(H.ROOT, 'src', 'guards', 'prepush.js'));
  const part = (p) => cp.spawnSync(process.execPath, [path.join(H.ROOT, 'src', 'guards', 'prepush.js'), '--run', '--part', p], { cwd: d, encoding: 'utf8', env: Object.assign({}, process.env, env) });
  assert.equal(bash(d, 'git push origin feat', { env }).code, 2, 'red as a whole');
  let r = part('1/2'); assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /Part 1 of 2 is green; 1 part\(s\) of this tree still to run/);
  assert.equal(bash(d, 'git push origin feat', { env }).code, 2, 'one part is not enough');
  r = part('2/2'); assert.match(r.stdout, /Every part is green/);
  assert.equal(bash(d, 'git push origin feat', { env }).code, 0, 'every part green');
  fs.writeFileSync(d + '/new.js', '1'); part('1/2');
  assert.equal(bash(d, 'git push origin feat', { env }).code, 2, 'a changed tree starts over');
  assert.equal(part('3/2').status, 2, 'k must be within n');
  assert.equal(typeof G.rememberPart, 'function');
});
test('run-tests.js --part refuses a part outside 1..n before running anything', () => {
  const r = cp.spawnSync(process.execPath, [path.join(H.ROOT, 'run-tests.js'), '--part', '0/2'], { cwd: H.ROOT, encoding: 'utf8' });
  assert.equal(r.status, 2); assert.match(r.stderr, /--part wants k\/n/);
});

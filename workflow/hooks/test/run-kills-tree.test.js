'use strict';
// A check that runs out of time is killed with everything it started (flow-lib.js run, flow-loose-checks.js killTree): the timeout of
// spawnSync kills only the shell, and the test run under it lived on, slowing every run after it. Linux and Windows: the command is
// plain `node <file>`, no shell syntax.
const test = require('node:test'); const assert = require('node:assert');
const path = require('path');
const { fs, project } = require('./helper'); // project(): a temp folder, removed when this file is done
const HOOKS = process.env.AGENTIO_TEST_HOOKS ? path.resolve(process.env.AGENTIO_TEST_HOOKS) : path.resolve(__dirname, '..');
const L = require(path.join(HOOKS, 'flow-lib.js'));
const NODE = '"' + process.execPath + '"';
/** Is the process still running? On Linux a killed process nobody has collected yet (a zombie) still answers a signal: it counts as gone. */
function alive(pid) {
  try { process.kill(pid, 0); } catch (e) { return e.code === 'EPERM'; }
  try { return !/^\d+ \(.*\) Z /s.test(fs.readFileSync('/proc/' + pid + '/stat', 'utf8')); } catch (e) { return true; }
}
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

test('A run that times out leaves nothing behind: the process its command started, and that one\'s own child, are gone', () => {
  const d = project(); const pidFile = path.join(d, 'grandchild.pid');
  // The command is node (the "test run"); it starts a second node (a test's own child) that waits 60 s, and notes that one's pid.
  fs.writeFileSync(path.join(d, 'grandchild.js'), 'setTimeout(() => {}, 60000);\n');
  fs.writeFileSync(path.join(d, 'child.js'), "const c = require('child_process').spawn(process.execPath, [require('path').join(__dirname, 'grandchild.js')], { stdio: 'inherit' });\n"
    + "require('fs').writeFileSync(" + JSON.stringify(pidFile) + ", String(c.pid)); c.on('exit', () => process.exit(0)); setTimeout(() => {}, 60000);\n");
  const r = L.run(NODE + ' child.js', d, 2);
  let pid = 0;
  try {
    assert.equal(r.timedOut, true, JSON.stringify(r)); assert.equal(r.ok, false);
    assert.ok(r.ms < 30000, 'the run comes back at its limit, not when the grandchild ends: ' + r.ms + ' ms');
    assert.ok(fs.existsSync(pidFile), 'the grandchild was started before the limit');
    pid = Number(fs.readFileSync(pidFile, 'utf8')); assert.ok(pid > 1, 'a pid: ' + pid);
    const until = Date.now() + 10000; while (alive(pid) && Date.now() < until) sleep(100);
    assert.equal(alive(pid), false, 'the grandchild (pid ' + pid + ') is still running 10 s after the run timed out');
  } finally { if (pid > 1) try { process.kill(pid, 'SIGKILL'); } catch (e) { /* gone, as it should be */ } }
});

test('A run inside its limit is as before: its output, its exit code, nothing killed', () => {
  const d = project();
  const ok = L.run(NODE + ' -e "console.log(41 + 1)"', d, 60);
  assert.equal(ok.ok, true, JSON.stringify(ok)); assert.equal(ok.timedOut, false); assert.equal(ok.code, 0); assert.equal(ok.out, '42');
  const bad = L.run(NODE + ' -e "console.error(7); process.exit(3)"', d, 60);
  assert.equal(bad.ok, false); assert.equal(bad.timedOut, false); assert.equal(bad.code, 3); assert.equal(bad.out, '7');
});

test('killTree refuses a pid that is not a process of its own to kill (0, 1, a negative one, no number)', () => {
  const K = require(path.join(HOOKS, 'flow-loose-checks.js')).killTree;
  for (const p of [0, 1, -1, -process.pid, NaN, undefined, null, '12', 1.5]) assert.doesNotThrow(() => K(p), String(p));
  assert.equal(alive(process.pid), true);
});

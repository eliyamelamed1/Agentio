#!/usr/bin/env node
'use strict';
// The pre-push gate: a push waits for the project's own checks (commands.test, typecheck and lint in its agentio.config.json, or
// the ones found in package.json; .flow/config.json wins, as for the flow's proof). Red: the push is refused. No check set: allowed,
// with one line saying so. One heavy run at a time on the machine: a lock folder in the temp folder (AGENTIO_LOCK_DIR to move it),
// taken for the run and cleared when its holder is dead.
// A RECENT GREEN RECORD lets a push through at once: the flow's verified tree equals the project's tree now, or a green run of this
// gate (or of `prepush.js --run`) was recorded for this very tree (out of the repo, keyed by tree hash). Any change re-runs it.
// Inside the PreToolUse hook the run has its own DEADLINE, 30 s under the hook's timeout: a hook that times out does not block
// (https://code.claude.com/docs/en/hooks), so the gate stops first and blocks, naming the command to run by hand.
//   As a PreToolUse rule (rules/prepush.js) on every `git push` the agent runs: it does not wait for the lock.
//   As a real git hook (node install.js --git-hook <repo>):  node prepush.js --git-hook   (waits up to LOCK_WAIT_MS for the lock)
//   By hand, in the project folder:                          node prepush.js --run        (no deadline; a green run is remembered)
//   In parts, one after the other:                          node prepush.js --run --part k/n   (every part green on one tree = green)
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const crypto = require('crypto');
const { engine } = require('./common');
const L = engine('flow-lib'); const OWN = engine('flow-own');
const CHECKS = ['test', 'typecheck', 'lint'];
const DEADLINE_MARGIN_SEC = 30; // the gate stops this long before Claude Code gives up on the hook
/** Seconds the gate may run inside the PreToolUse hook. AGENTIO_PREPUSH_DEADLINE_SEC overrides it (the tests use a short one). */
const deadlineSec = () => Number(process.env.AGENTIO_PREPUSH_DEADLINE_SEC) || engine('agentio-user-hooks').HOOK_TIMEOUT.PreToolUse - DEADLINE_MARGIN_SEC;
const OUT_LINES = 15;
const STALE_EMPTY_LOCK_MS = 2 * 60 * 1000; // a lock folder with no owner file this old belongs to a run that died while taking it
const LOCK_WAIT_MS = 10 * 60 * 1000; const LOCK_POLL_MS = 2000;

const lockDir = () => path.join(process.env.AGENTIO_LOCK_DIR || os.tmpdir(), 'agentio-heavy.lock');
const holder = (d) => { try { return JSON.parse(fs.readFileSync(path.join(d, 'owner.json'), 'utf8')); } catch (e) { return null; } };
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
/** { release } when taken, { held: owner } when a live run holds it. A dead holder's lock is cleared and taken. */
function takeLock(label, again) {
  const d = lockDir();
  try { fs.mkdirSync(path.dirname(d), { recursive: true }); fs.mkdirSync(d); } catch (e) {
    if (e.code !== 'EEXIST') throw e;
    const h = holder(d); let age = 0; try { age = Date.now() - fs.statSync(d).mtimeMs; } catch (x) { /* gone */ }
    if ((h ? alive(h.pid) : age < STALE_EMPTY_LOCK_MS) || again) return { held: h || { pid: '?', label: 'starting' } };
    fs.rmSync(d, { recursive: true, force: true }); return takeLock(label, true);
  }
  fs.writeFileSync(path.join(d, 'owner.json'), JSON.stringify({ pid: process.pid, start: Date.now(), label }));
  return { release: () => { const h = holder(d); if (h && h.pid === process.pid) fs.rmSync(d, { recursive: true, force: true }); } };
}
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

// ---- the green record: ~/.claude/flow-state/<project id>.prepush.json = { tree, at } ----
const recordFile = (dir) => L.stateHome() + '/' + crypto.createHash('sha1').update(L.lower(L.norm(path.resolve(dir)))).digest('hex').slice(0, 16) + '.prepush.json';
function save(dir, rec) { try { fs.mkdirSync(L.stateHome(), { recursive: true }); fs.writeFileSync(recordFile(dir), JSON.stringify(rec)); } catch (e) { /* the next push runs the checks again */ } }
const remember = (dir, tree) => save(dir, { tree, at: new Date().toISOString() });
/** A green part k of n on this tree: kept until every part of the same tree and n is green, then the tree is green.
 *  Returns how many parts are still missing. A changed tree or another n starts over. */
function rememberPart(dir, tree, part) {
  const r = L.readJson(recordFile(dir), null) || {}; const same = r.partTree === tree && r.n === part.n;
  const done = Array.from(new Set((same ? r.done || [] : []).concat(part.k))).sort((a, b) => a - b);
  if (done.length >= part.n) { remember(dir, tree); return 0; }
  save(dir, Object.assign(r.tree === tree ? { tree: r.tree, at: r.at } : {}, { partTree: tree, n: part.n, done, at: new Date().toISOString() }));
  return part.n - done.length;
}
/** Why this tree is known green, or null: the flow's last verify, or the gate's last green run, on exactly this tree. */
function greenRecord(dir, tree) {
  const s = L.readState(dir);
  if (s && !s.corrupt && s.verified && s.verifiedTree && s.verifiedTree === tree) return 'the flow verified this tree';
  const r = L.readJson(recordFile(dir), null);
  return r && r.tree === tree ? 'a green run was recorded for this tree (' + r.at + ')' : null;
}
/** The lines of a check's output worth showing: stack frames and blank lines left out, lines naming a failure preferred, the last
 *  OUT_LINES of them. */
function meaningful(out) {
  const lines = String(out || '').split(/\r?\n/).filter((l) => l.trim() && !/^\s+at\s|node:internal|^\s*\^+\s*$/.test(l));
  const hits = lines.filter((l) => /fail|error|expected|actual|assert|not ok|✖|✗|×|\btests?\b/i.test(l));
  return (hits.length ? hits : lines).slice(-OUT_LINES).join('\n');
}
/** Seconds one check may run. Inside the hook: what is left of the deadline, at most the config's timeoutSec (default 240).
 *  By hand and in the git hook (no deadline): a day, so the whole suite runs to its end. */
const DAY_SEC = 24 * 3600;
function checkTimeout(cfg, left) {
  if (!Number.isFinite(left)) return DAY_SEC;
  return Math.max(1, Math.min(cfg.timeoutSec || 240, left));
}
/** Runs the gate for one project folder. name: how it is called in messages. opts.wait: wait for the lock (the git hook).
 *  opts.deadline: seconds the whole run may take (the PreToolUse hook); none for the git hook and --run.
 *  Returns { ok: true, note? } or { ok: false, why }. */
function gate(dir, name, opts) {
  const o = opts || {}; const cfg = L.readConfig(dir);
  // The owner's switch flow.localTests "own" (flow-own.js): the open flow's own tests instead of the test command; no flow open: no
  // test command at all, GitHub runs the suite. A run narrowed this way is never remembered as a green tree.
  let said = null; const st = OWN.on(dir) ? L.readState(dir) : null;
  if (OWN.on(dir) && !(st && st.corrupt)) {
    const own = OWN.plan(dir, cfg, st);
    if (!own) { delete cfg.test; said = OWN.NO_FLOW; } else if (own.none) { delete cfg.test; said = own.line[0].toUpperCase() + own.line.slice(1) + '.'; } else if (own.cmd) { cfg.test = own.cmd; said = 'Green: ' + own.line + '.'; }
  }
  const set = CHECKS.filter((k) => cfg[k]);
  if (!set.length) return { ok: true, note: said || 'No test, typecheck or lint command is set for ' + name + ': the push was not checked.' };
  const tree = L.treeHash(dir); const known = greenRecord(dir, tree);
  if (known && !o.force) return { ok: true, known };
  let lock = takeLock('pre-push ' + name); const until = Date.now() + LOCK_WAIT_MS;
  while (lock.held && o.wait && Date.now() < until) { sleep(LOCK_POLL_MS); lock = takeLock('pre-push ' + name); }
  if (lock.held) return { ok: false, why: 'another heavy run holds the lock (pid ' + lock.held.pid + ', ' + (lock.held.label || 'a run') + '). Do other work meanwhile and push again when it ends; if that pid is not alive (tasklist / ps), remove ' + L.norm(lockDir()) + ' and push again.' };
  try {
    const end = o.deadline ? Date.now() + o.deadline * 1000 : Infinity; const results = [];
    for (const k of set) {
      const left = Math.floor((end - Date.now()) / 1000);
      const r = Object.assign({ key: k }, L.run(cfg[k], dir, checkTimeout(cfg, left)));
      if (r.timedOut && end !== Infinity && Date.now() >= end - 1000) {
        return { ok: false, why: 'the checks did not finish in time (' + o.deadline + ' s inside the hook). Run them yourself in the background (no time limit there): `' + byHand(dir) + '` (it runs ' + set.map((x) => cfg[x]).join(', ') + '), or in parts, one after the other: `' + byHand(dir) + ' --part 1/2`, then `--part 2/2`. Then push again: a green run, or every part green, on this same tree lets it through.' };
      }
      results.push(r);
    }
    const red = results.filter((r) => !r.ok);
    if (!red.length && said) return { ok: true, note: said };
    if (!red.length && o.part) { const left = rememberPart(dir, tree, o.part); return { ok: true, note: left ? 'Part ' + o.part.k + ' of ' + o.part.n + ' is green; ' + left + ' part(s) of this tree still to run.' : 'Every part is green: this tree is remembered, so the next push of it goes through at once.' }; }
    if (!red.length) { remember(dir, tree); return { ok: true }; }
    return { ok: false, why: 'the pre-push gate is red in ' + name + ' (' + red.map((r) => r.key + ': ' + (r.timedOut ? 'TIMED OUT' : 'FAIL')).join(', ') + '). Fix it, then push again.\n' + meaningful(red[0].out) };
  } finally { lock.release(); }
}
/** The command that runs the gate by hand for dir, from anywhere. */
const byHand = (dir) => 'cd "' + L.norm(dir) + '" && node "' + L.norm(path.join(__dirname, 'prepush.js')) + '" --run';
module.exports = { gate, rememberPart, checkTimeout, takeLock, lockDir, meaningful, recordFile, deadlineSec, byHand };

if (require.main === module) {
  // A git pre-push hook: git runs it at the top of the work tree, with the ref lines on stdin (not needed: the whole tree is checked).
  // By hand (--run) the folder it runs in is the project (a project in a home is a plain folder inside the home's repo).
  const byhand = process.argv.includes('--run');
  const top = byhand ? { status: 1 } : cp.spawnSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' });
  const dir = top.status === 0 ? L.norm(top.stdout.trim()) : L.norm(process.cwd());
  // --part k/n: the test command runs one part of the suite (AGENTIO_TEST_PART, read by run-tests.js); every part green = the tree green.
  const pi = process.argv.indexOf('--part'); const pm = pi > 0 ? /^(\d+)\/(\d+)$/.exec(process.argv[pi + 1] || '') : null;
  if (pi > 0 && (!pm || Number(pm[1]) < 1 || Number(pm[1]) > Number(pm[2]))) { console.error('[prepush] --part wants k/n with 1 <= k <= n'); process.exit(2); }
  const part = pm ? { k: Number(pm[1]), n: Number(pm[2]) } : null;
  if (part) process.env.AGENTIO_TEST_PART = part.k + '/' + part.n;
  const r = gate(dir, path.basename(dir), { wait: true, force: byhand, part });
  if (r.ok) { console.log('[prepush] ' + (r.note || (r.known ? 'Green: ' + r.known + '.' : 'Green: the checks passed; this tree is remembered, so the next push of it goes through at once.'))); process.exit(0); }
  console.error('[prepush] ' + (byhand ? 'Red: ' : 'Push refused: ') + r.why); process.exit(1);
}

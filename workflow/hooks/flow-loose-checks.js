'use strict';
// The checks at fixed points and the time limit the system sets itself (flow-loose.js is the base).
//  - The loose way: the Stop hook runs no checks and counts no red round (stopFree); the checks run at the gates (STATE verify before a
//    step is left). Tests still red after L.FIX_ROUNDS red full runs at the gates are kept for the end (flow-park.js keep) and recorded
//    ("tests-red"); the gates then let the flow go on while that red run is of the code as it is now (redOk), and the result page leads
//    with "Tests fail". "verified" stays a green run on the current tree; a later green run takes the point and the record back. A repo
//    with no test command is recorded ("no-tests") and goes on the same way. The simplify gate runs nothing (flow-state.js).
//  - The loose way: the verified tree leaves out the engine's own records (the decision, the stats record, the guide page: flow-home.js
//    records), so retro needs no second full run after them (core).
//  - Both ways: a run's time limit is the config's timeoutSec when set (it wins); else the system's: 2 x the longest command of the last
//    green full run, at least FLOOR, at most CAP. A run that times out is run once more with the limit raised (2 x, at most CAP) before it
//    counts. Each rise is kept in the state home, recorded ("time-limit", in the timeline too) and said. A STATE command runs inside one
//    Bash call, which is stopped after 10 minutes: there a run gets at most what is left of FG s since the command started, and the
//    answer says so; the Stop hook (strict) gets what is left of its own timeout less a margin (flow-proof.js stopRoom). A run cut
//    there counts as timed out (a red run), so a suite slower than the room still reaches "kept for the end". A run that times out is
//    killed with everything it started (killTree), so no test run lives on behind it.
//  - Both ways: the red run of one task runs only its test files when a per-file command is known (commands.testFile, or the kit's
//    run-tests.js --only); else the full run, never a failure for that.
const fs = require('fs'); const crypto = require('crypto');
const L = require('./flow-lib'); const LO = require('./flow-loose');

const FLOOR = 240; const CAP = 900; const FG = 570;
const file = (dir) => L.statePath(dir).replace(/\.json$/, '.limit.json');
const clamp = (s) => Math.min(CAP, Math.max(FLOOR, Math.ceil(Number(s) || 0)));
/** The system's limit after a green full run whose longest command took `ms`: 2 x, between FLOOR and CAP. */
const engineSec = (ms) => clamp(2 * (Number(ms) || 0) / 1000);
/** The limit after a run timed out at `sec`. */
const raised = (sec) => clamp(2 * sec);
/** A run's limit in seconds, and whether the config set it. */
function limit(dir, cfg) {
  const c = Number((cfg || L.readConfig(dir)).timeoutSec); if (c > 0) return { sec: c, config: true };
  return { sec: clamp((L.readJson(file(dir), null) || {}).sec || FLOOR), config: false };
}
function store(dir, sec, patch, why, rises) {
  const j = L.readJson(file(dir), null) || {}; const was = clamp(j.sec || FLOOR);
  try { fs.mkdirSync(L.stateHome(), { recursive: true }); fs.writeFileSync(file(dir), JSON.stringify(Object.assign(j, patch, { sec, at: new Date().toISOString() }))); } catch (e) { /* the next run starts at the floor */ }
  if (sec > was) rises.push({ from: was, to: sec, why });
}
/** A STATE command (flow-state.js) runs inside one Bash call: the seconds a run may still take in it, or Infinity. flow-state.js says
 *  that it is one (stateCommand), not the name of the main module: the tests run a command inside their own process too. */
let inState = false; const stateCommand = () => { inState = true; };
const left = () => (inState ? Math.max(1, Math.floor(FG - process.uptime())) : Infinity);
/** One command with its time limit. A timed-out run under the system's limit is run once more with the limit raised (none past CAP);
 *  when this command has no time left for that, it is marked `again` (not counted: run it again; the raised limit is kept). A run the
 *  room cut before its limit (the Bash cap of a STATE command, the Stop hook's own timeout) counts as a timed-out run (r.cut): the next
 *  command is cut the same way, so it would never count. r.rises: the rises; r.notes: the cap, said. room: () => seconds left (and its
 *  .line: what sets it); a STATE command's by default. */
function timed(dir, cfg, cmd, runner, room) {
  const run = runner || L.run; const lim = limit(dir, cfg); const rises = []; const notes = []; const space = room || left;
  const cap = (sec) => (room && room.line ? room.line(sec) : capLine(sec));
  const first = Math.min(lim.sec, space()); if (first < lim.sec) notes.push(cap(lim.sec));
  let r = run(cmd, dir, first);
  if (r.timedOut && !lim.config && first < lim.sec) r = Object.assign({}, r, { cut: first }); // cut by the room, not the limit: counted
  else if (r.timedOut && !lim.config && lim.sec < CAP) {
    const to = raised(lim.sec); store(dir, to, {}, 'a run timed out at ' + first + ' s: `' + cmd + '`', rises);
    const next = Math.min(to, space());
    if (next > first) r = Object.assign(run(cmd, dir, next), { retried: next }); else r = Object.assign({}, r, { again: true });
    if (next < to) notes.push(cap(to));
  }
  return Object.assign({}, r, { rises, notes: Array.from(new Set(notes)) });
}
/** Kills what a timed-out run left behind (L.run): the timeout of spawnSync kills only the shell, and the test run under it lived on.
 *  Linux, macOS: the shell was started as the leader of its own process group, and the group is killed as one. Windows: the shell is
 *  dead, but its children still name it as their parent; each is killed with its own tree. since (ms, when the run started): on
 *  Windows a pid is soon given to a new process, so only a child made since then counts. Never throws; nothing to kill is fine. */
function killTree(pid, since) {
  if (!Number.isInteger(pid) || pid <= 1) return; // -pid below: 0 and 1 would name this process's own group and every process
  if (process.platform !== 'win32') { try { process.kill(-pid, 'SIGKILL'); } catch (e) { /* ESRCH: nothing of it is left */ } return; }
  const cp = require('child_process'); const o = { encoding: 'utf8', timeout: 20000, windowsHide: true };
  const young = since > 0 ? " | Where-Object { $_.CreationDate -ge [datetime]'" + new Date(since - 1000).toISOString() + "' }" : '';
  const kids = cp.spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', "Get-CimInstance Win32_Process -Filter 'ParentProcessId=" + pid + "'" + young + ' | ForEach-Object { $_.ProcessId }'], o);
  for (const k of String(kids.stdout || '').split(/\r?\n/).map((x) => x.trim()).filter((x) => /^\d+$/.test(x))) cp.spawnSync('taskkill', ['/PID', k, '/T', '/F'], o);
}
const capLine = (sec) => 'The time limit is ' + sec + ' s, but a STATE command gives a run at most ' + FG + ' s (a Bash call stops after 10 minutes): call it with the Bash timeout at 600000. A run cut there counts as timed out.';
/** After the checks (flow-lib runChecks): a green full run sets the system's limit to 2 x its longest command. The rises it made. */
function after(dir, cfg, full, results) {
  const rises = []; if (!full || !results.length || limit(dir, cfg).config) return rises;
  const ms = Math.max(...results.map((r) => r.ms || 0)); const to = engineSec(ms);
  store(dir, to, { greenMs: ms }, '2 x the last green full run (' + Math.round(ms / 1000) + ' s)', rises);
  return rises;
}
/** The rises and notes of a run (checks or one result) recorded in the state (kind "time-limit", and in the timeline); the lines to say. */
function said(dir, state, checks) {
  const results = (checks && checks.results) || []; const rises = [].concat((checks && checks.rises) || [], ...results.map((r) => r.rises || []));
  const out = [];
  for (const x of rises) {
    if (state && !state.corrupt) LO.loosened(dir, state, { kind: 'time-limit', what: 'the time limit of a run: ' + x.to + ' s', detail: 'raised from ' + x.from + ' s: ' + x.why });
    require('./flow-timeline').add(dir, { k: 'limit', from: x.from, to: x.to }); out.push('[flow] Time limit raised from ' + x.from + ' s to ' + x.to + ' s (' + x.why + '; at most ' + CAP + ' s).');
  }
  for (const r of results) for (const n of r.notes || []) if (!out.includes(n)) out.push(n);
  return out;
}

const KEYS = ['test', 'typecheck', 'lint', 'e2e'];
const hasChecks = (dir) => { const c = L.readConfig(dir); return KEYS.some((k) => c[k]); };
const NO_TESTS = { kind: 'no-tests', what: 'no test command was found in this repo', detail: 'no check can run at the gates; set "test" in agentio.config.json (commands.test)' };
/** The Stop hook in the loose way: no checks, no red round, no call to the user (a repo with no test command is recorded). True: let
 *  the stop through. */
function stopFree(dir, state) {
  if (!LO.loose()) return false;
  if (!hasChecks(dir) && LO.loosened(dir, state, NO_TESTS)) L.writeState(dir, state);
  return true;
}
/** The tree "verified" holds for in the loose way: L.treeHash without the engine's records, with the last commit's files (also without them). */
function core(dir) {
  const skip = require('./flow-home').records(dir); const out = (p) => /^\.flow(\/|$)/.test(p) || skip.some((s) => p === s || p.startsWith(s + '/'));
  const head = require('./flow-tree').git(dir, ['ls-tree', '-r', '-z', 'HEAD']);
  const files = head.status === 0 ? head.stdout.split('\0').filter((l) => l && !out(l.split('\t')[1] || '')).join('\0') : '';
  return crypto.createHash('sha1').update(L.treeHash(dir, skip) + '\0' + files).digest('hex');
}
/** STATE verify, green: what "verified" is kept for (verifiedCore in the loose way). */
const mark = (dir, state, green) => { state.verifiedCore = green && LO.loose() ? core(dir) : null; };
/** Is the code as it was at the last green run? The loose way leaves the engine's records out (core); the strict way: the whole tree. */
function sameTree(dir, state) {
  if (LO.loose() && state.verifiedCore) return core(dir) === state.verifiedCore;
  const now = L.treeHash(dir); return !(now && state.verifiedTree && now !== state.verifiedTree);
}
/** The loose way: the gates may let the flow go on without a green run (the red run kept for the end is of the code as it is, or the repo
 *  has no test command and that is recorded). */
function redOk(dir, state) {
  if (!LO.loose()) return false;
  if (state.testsRed) return state.testsRed.tree === core(dir);
  return !hasChecks(dir) && (state.loosened || []).some((x) => x.kind === 'no-tests');
}
const PARK = 'the tests still fail after ' + L.FIX_ROUNDS + ' red full runs at the gates';
/** A green run takes back what a red one kept for the end. */
function clearRed(state) {
  if (!state.testsRed && !state.gateRounds) return;
  delete state.testsRed; state.gateRounds = 0; state.loosened = (state.loosened || []).filter((x) => x.kind !== 'tests-red');
  state.parked = (state.parked || []).filter((p) => p.from !== 'tests-red');
}
/** STATE verify: the rises said; the loose way counts a red full run at the gates, and at the fix limit keeps it for the end. Lines to say. */
function gate(dir, state, checks) {
  const out = said(dir, state, checks); if (!LO.loose()) return out;
  if (checks.green || checks.none) { clearRed(state); return out; } // none: no test file of the flow's own and nothing red (flow-own.js)
  if (!checks.results.length) { LO.loosened(dir, state, NO_TESTS); return out.concat('No test command: recorded, the result page leads with it; the flow goes on.'); }
  if (checks.results.some((r) => r.again)) return out.concat('A run timed out and this command had no time left to run it again with the raised limit: not counted. Run verify again.');
  const n = state.gateRounds = (state.gateRounds || 0) + 1;
  const failing = checks.results.filter((r) => !r.ok).map((r) => r.key + ' (`' + r.cmd + '`' + (r.timedOut ? ', timed out' : '') + ')').join(', ');
  if (n < L.FIX_ROUNDS && !state.testsRed) return out.concat('Red full run ' + n + ' of ' + L.FIX_ROUNDS + ' at the gates: fix the code, not the tests, then run verify again. At ' + L.FIX_ROUNDS + ' the failure is kept for the end and the flow goes on.');
  state.testsRed = { tree: core(dir), at: new Date().toISOString(), failing };
  const why = failing + ' still fail (.flow/VERIFY.md); you decide at the final approval';
  const p = (state.parked || []).find((x) => x.from === 'tests-red'); if (p) p.why = why; else require('./flow-park').keep(dir, state, PARK, why, false, 'tests-red');
  state.loosened = (state.loosened || []).filter((x) => x.kind !== 'tests-red'); LO.loosened(dir, state, { kind: 'tests-red', what: 'the full run on the code as it is now', detail: failing + ' fails after ' + n + ' red full runs at the gates; kept for the end' });
  return out.concat('Tests still fail after ' + n + ' red full runs: kept for the end (the loose way). The flow goes on; the result page leads with "Tests fail". A green run later takes it back.');
}
/** explain.json words that say green while the last full run is red: the page builder refuses them. */
const GREEN = /\bgreen\b|\ball (?:the )?(?:tests|checks) pass|\b0 fail(?:ed|ures?)?\b|\bno failures?\b/i;
function greenClaims(data) {
  const out = []; const walk = (v) => { if (typeof v === 'string') { if (GREEN.test(v)) out.push(v); } else if (v && typeof v === 'object') Object.values(v).forEach(walk); };
  walk(data); return out.slice(0, 3).map((s) => 'the last full run is red (tests fail), so the page cannot say it passed: "' + LO.cut(s) + '"');
}
/** The red run of one task: its test files only, when a per-file command is known; else the full run. */
function redCmd(dir, cfg, files) {
  const q = files.map((f) => '"' + f + '"');
  if (cfg.testFile) return cfg.testFile.replace('{files}', () => q.join(' '));
  if (/^node\s+(\.\/)?run-tests\.js\s*$/.test(String(cfg.test || '').trim()) && fs.existsSync(dir + '/run-tests.js')) return q.map((f) => 'node run-tests.js --only ' + f).join(' && ');
  return cfg.test;
}
module.exports = { FLOOR, engineSec, raised, limit, timed, killTree, after, said, stopFree, core, mark, sameTree, redOk, gate, greenClaims, redCmd, stateCommand };

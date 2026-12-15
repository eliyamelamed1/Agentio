#!/usr/bin/env node
'use strict';
// Stop hook. The strict way: from the build phase on, the agent cannot end its turn while tests, typecheck or lint are red. The loose
// way runs no checks here and counts no round: they run at the gates (flow-loose-checks.js); the seal and kit checks below stay.
// Exit 2 blocks the stop; stderr goes back to the agent. From round 3 on a fresh agent must write the cause to .flow/DIAGNOSIS.md
// first; after L.FIX_ROUNDS red rounds it lets go and asks the user, naming the failing check. A run that only timed out is no round.
// In a home (flow-home.js) every project with an open flow is checked, each in its own folder with its own commands.
// While a helper agent of this session still works (flow-helpers.js), a stop that would run the checks runs none and counts no round,
// on unless the owner sets flow.helperPause to false in agentio.config.json (then every red stop counts).
// Then, flow or not, the reply itself is checked against the ADHD rules (flow-style.js).
const L = require('./flow-lib');
const H = require('./flow-home');
const K = require('./flow-kit');
const S = require('./flow-seal');
const T = require('./flow-timeline');
const HP = require('./flow-helpers');
const OWN = require('./flow-own');
// A Stop hook that times out does not block (agentio-user-hooks.js HOOK_TIMEOUT): its checks share what is left of that timeout, less a
// margin and the time this hook already spent, never the whole limit each (flow-loose-checks.js timed: a run cut there counts as timed out).
const STOP_MARGIN = 30;
const stopSec = () => require('./agentio-user-hooks').HOOK_TIMEOUT.Stop;
const stopRoom = Object.assign(() => Math.max(1, Math.floor(stopSec() - STOP_MARGIN - process.uptime())),
  { line: (sec) => 'The time limit is ' + sec + ' s, but the Stop hook gives its checks at most ' + (stopSec() - STOP_MARGIN) + ' s together (its own timeout is ' + stopSec() + ' s). A run cut there counts as timed out.' });

/** One Stop call: { code: 0 | 2, err, note }. note: the damaged-state lines (L.damagedLine), for the user; the stop is not blocked
 *  for them. The launcher (guards/launch.js) calls it; run alone, the file exits with it. */
function run(input) {
  if (process.env.FLOW_HOOK) return { code: 0, err: '' }; // we are inside a check this hook started
  const root = L.projectDir(input || {}); const home = H.isHome(root); const pause = HP.pauser(input || {});
  let r = home ? homeProof(root, pause) : proof(root, root, require('path').basename(root), pause);
  // The reply's ADHD check (flow-style.js), flow open or not: only once the checks let the stop through, so a red message always
  // wins and a send-back never counts as a red round.
  if (!r.code) r = require('./flow-style').onStop(input || {});
  const bad = (home ? H.projects(root) : [root]).filter((d) => { const s = L.readState(d); return s && s.corrupt; });
  const notes = bad.map((d) => L.damagedLine(d, home ? H.nameOf(root, d) : require('path').basename(d), home));
  return Object.assign(r, { note: (pause.used() ? [HP.LINE] : []).concat(notes).join('\n') });
}
function homeProof(root, pause) {
  // A home: each red project is named, so the agent knows where .flow/VERIFY.md is.
  let code = 0; let err = '';
  for (const dir of H.projects(root)) {
    const r = proof(root, dir, H.nameOf(root, dir), pause);
    if (r.code) { code = 2; err += '[project ' + (H.same(dir, root) ? 'home' : 'projects/' + H.nameOf(root, dir)) + ': ' + dir + ']\n' + r.err; }
  }
  return { code, err };
}
module.exports = { run, resetRounds, quickGate, stopRoom };
if (require.main === module) { const r = run(L.readStdin()); process.stderr.write(r.err); if (!r.code && r.note) process.stdout.write(JSON.stringify({ systemMessage: r.note })); process.exit(r.code); }

/** One project's proof. Returns { code: 0 | 2, err } instead of exiting, so a home can check several. */
function proof(root, dir, name, pause) {
  const ok = { code: 0, err: '' }; const stop = (err) => ({ code: 2, err });
  const state = L.readState(dir);
  if (!L.isOn(state)) return ok;
  // A kit that changed during the flow voids proof in every phase. Said once; then the stop goes through, waiting for the user.
  if (K.audit(state, root) || state.kitChanged) {
    if (state.kitChanged && !(state.needBy === 'hook' && state.needKind === 'kit')) {
      Object.assign(state, { verified: false, needBy: 'hook', needKind: 'kit', needYou: 'the kit changed during the flow (' + state.kitChanged + '). Say `kit ok` if that change is yours.' });
      L.writeState(dir, state); return stop('[flow-proof] ' + K.loudLine(state.kitChanged) + ' Tell the user this line as it is in your reply, and keep working: only approval and proof wait for `kit ok`.\n');
    }
    L.writeState(dir, state); if (state.kitChanged) return ok;
  }
  // A broken seal (flow-seal.js) voids proof in every phase. The stop is refused once per breakage, so the agent restores the file;
  // after that it may stop (to tell the user), but proof stays void until the file is back or the user says "seal ok".
  S.sync(dir, state); const broken = S.check(dir, state);
  if (broken.length) {
    const sig = broken.join('|'); const noted = state.sealNoted === sig;
    state.verified = false; state.sealNoted = sig; L.writeState(dir, state);
    return noted ? ok : stop('[flow-proof] ' + S.loudLine(name, broken) + ' Proof fails until then. Restore the file now; if you cannot, stop and tell the user this line as it is.\n');
  }
  if (state.sealNoted) { delete state.sealNoted; L.writeState(dir, state); }
  if (state.type === 'research' || !L.PROOF_PHASES.includes(state.phase)) return ok;
  if (state.needYou && state.needBy === 'hook') return ok; // a hook already asked the user: let it stop
  if (require('./flow-loose-checks').stopFree(dir, state)) return ok; // the loose way: no checks at a turn end, no round; they run at the gates
  const tree = L.treeHash(dir);
  if (state.verified && tree && tree === state.verifiedTree) return ok; // nothing changed since the last green run
  if (OWN.noneOk(dir, state)) return ok; // flow.localTests "own": no test file of the flow's own, said and recorded, on this same tree
  if (pause && HP.enabled(dir) && pause()) return ok; // a helper agent still works: no check, no round (flow-helpers.js: on unless the owner sets flow.helperPause to false; its limits bound this)

  const checks = L.runChecks(dir, { changed: L.quick(state), room: stopRoom, own: state }); require('./flow-loose-checks').said(dir, state, checks); // a rise of the time limit: recorded
  OWN.mark(dir, state, checks);
  for (const r of checks.results) T.run(dir, 'proof ' + r.key, r.cmd, r.ms, r.ok, T.cause(r));
  if ((state.needYou || require('./flow-replan').ready(state)) && checks.results.length && !checks.green && !checks.none) {
    // The agent asked the user something itself (STATE need, or a changed plan that waits for the user's ok: flow-replan.js; a replan
    // only started waits for nobody, so the proof runs as usual). It may stop, but once, after saying that the checks are red.
    L.writeVerify(dir, checks); state.verified = false;
    if (state.redNoted) { L.writeState(dir, state); return ok; }
    state.redNoted = true; L.writeState(dir, state);
    return stop('[flow-proof] Checks are red. Your reply to the user must also say so in one line: tests red, see .flow/VERIFY.md\n');
  }
  if (checks.none) { L.writeVerify(dir, checks); state.verified = false; resetRounds(state); L.writeState(dir, state); return ok; } // nothing to run here: not green, not red, no call
  if (checks.results.length === 0) { // the loose way never gets here: flow-loose-checks.js stopFree records it, the result page leads with it
    state.needBy = 'hook'; state.needYou = 'no test command was found in this repo. Set "test" (and typecheck, lint) in .flow/config.json.';
    L.writeState(dir, state);
    return stop('[flow-proof] No test command found. End your reply with: 🔴 Need you: set the test command in .flow/config.json\n');
  }
  L.writeVerify(dir, checks);
  if (checks.green) { if (!checks.changedOnly) { state.verified = true; state.verifiedTree = tree; state.verifiedOutside = H.outsideHash(dir); } resetRounds(state); L.writeState(dir, state); return ok; }
  state.verified = false;
  const report = checks.results.map((r) => r.key + ': ' + (r.ok ? 'pass' : r.timedOut ? 'TIMED OUT' : 'FAIL') + (r.ok ? '' : '\n' + L.tail(r.out, 25))).join('\n');
  // A run that only timed out is not a red round; the second one in a row is, so a slow check cannot loop forever.
  const slow = checks.results.every((r) => r.ok || r.timedOut);
  if (slow && !state.proofTimeouts) { state.proofTimeouts = 1; L.writeState(dir, state); return stop('[flow-proof] Not done: a check timed out. Not counted as a red round. Run `STATE verify` in the background (no time limit there): a green run on this same tree lets the next stop through. Or narrow the test (two timeouts in a row count as one round).\n' + report + '\n'); }
  state.proofTimeouts = 0;
  const failing = checks.results.filter((r) => !r.ok).map((r) => r.key + ' (`' + r.cmd + '`)').join(', ');
  if ((state.proofRounds || 0) >= L.FIX_ROUNDS) {
    resetRounds(state); state.needBy = 'hook'; state.needYou = 'tests are still red after ' + L.FIX_ROUNDS + ' fix rounds: ' + failing + ' fails. The cause found is in .flow/DIAGNOSIS.md, the output in .flow/VERIFY.md. Needed: your call on that cause.';
    L.writeState(dir, state);
    return stop('[flow-proof] Still red after ' + L.FIX_ROUNDS + ' rounds. Stop now and end your reply with: 🔴 Need you: ' + failing + ' still red, cause in .flow/DIAGNOSIS.md\n'); // one more turn to tell the user; the next stop goes through because needYou is set
  }
  // From round 3 on, the cause comes first: no round counts until a fresh agent wrote .flow/DIAGNOSIS.md after this demand began.
  if ((state.proofRounds || 0) >= 2 && !diagnosed(dir, state)) {
    state.diagnoseSince = state.diagnoseSince || new Date().toISOString(); L.writeState(dir, state);
    return stop('[flow-proof] Not done: still red after ' + state.proofRounds + ' rounds (no round counted). Find the cause first: spawn a fresh agent to find the cause and write it to .flow/DIAGNOSIS.md, then fix. Change the approach, not the tests.\n' + report + '\n');
  }
  state.proofRounds = (state.proofRounds || 0) + 1; L.writeState(dir, state); // the session's paused stops stay counted: the cap holds for the whole session
  return stop('[flow-proof] Not done: checks are red (round ' + state.proofRounds + ' of ' + L.FIX_ROUNDS + '). Fix the code, not the tests.' + (state.proofRounds > 2 ? ' The cause is in .flow/DIAGNOSIS.md; if it proved wrong, a fresh agent rewrites it.' : '') + '\n' + report + '\n');
}
/** Leaving simplify when verify comes after it (L.quick): the changed-files checks, as at a stop in build; the full run is verify's.
 *  Why the step cannot be left, or null. Nothing runs when the tree is unchanged since a green full run. */
function quickGate(dir, state) {
  const tree = L.treeHash(dir); if (state.verified && tree && tree === state.verifiedTree) return null;
  const checks = L.runChecks(dir, { changed: true, own: state }); require('./flow-loose-checks').said(dir, state, checks); OWN.mark(dir, state, checks);
  for (const r of checks.results) T.run(dir, 'simplify ' + r.key, r.cmd, r.ms, r.ok, T.cause(r));
  if (checks.green) return null;
  L.writeVerify(dir, checks); if (checks.none) return null;
  const red = checks.results.filter((r) => !r.ok).map((r) => r.key + (r.timedOut ? ' (timed out)' : '')).join(', ');
  return (red ? 'the changed-files checks are red (' + red + '), see .flow/VERIFY.md. Fix the code, not the tests' : 'no test command was found. Set "test" in .flow/config.json') + '; the full run comes in verify.';
}
/** The red-round count and the diagnosis demand start again (green checks, a new phase). */
function resetRounds(state) { state.proofRounds = 0; delete state.proofTimeouts; delete state.diagnoseSince; }
/** .flow/DIAGNOSIS.md written since the demand for it began (whole seconds: some file systems keep no finer time). */
function diagnosed(dir, state) {
  if (!state.diagnoseSince) return false;
  try { return require('fs').statSync(L.flowDir(dir) + '/DIAGNOSIS.md').mtimeMs >= Math.floor(Date.parse(state.diagnoseSince) / 1000) * 1000; } catch (e) { return false; }
}


#!/usr/bin/env node
'use strict';
// Stop hook. From the build phase on, the agent cannot end its turn while tests, typecheck or lint are red.
// Exit 2 blocks the stop; stderr goes back to the agent. After MAX_ROUNDS red rounds it lets go and asks the user.
if (process.env.FLOW_HOOK) process.exit(0); // we are inside a check this hook started
const L = require('./flow-lib');
const input = L.readStdin();
const dir = L.projectDir(input);
const state = L.readState(dir);
if (!L.isOn(state) || state.type === 'research' || !L.PROOF_PHASES.includes(state.phase)) process.exit(0);
if (state.needYou && state.needBy === 'hook') process.exit(0); // a hook already asked the user: let it stop
const tree = L.treeHash(dir);
if (state.verified && tree && tree === state.verifiedTree) process.exit(0); // nothing changed since the last green run

const checks = L.runChecks(dir);
if (state.needYou && checks.results.length && !checks.green) {
  // The agent asked the user something itself. It may stop, but once, after saying that the checks are red.
  L.writeVerify(dir, checks); state.verified = false;
  if (state.redNoted) { L.writeState(dir, state); process.exit(0); }
  state.redNoted = true; L.writeState(dir, state);
  process.stderr.write('[flow-proof] Checks are red. Your reply to the user must also say so in one line: tests red, see .flow/VERIFY.md\n'); process.exit(2);
}
if (checks.results.length === 0) {
  state.needBy = 'hook'; state.needYou = 'no test command was found in this repo. Set "test" (and typecheck, lint) in .flow/config.json.';
  L.writeState(dir, state);
  process.stderr.write('[flow-proof] No test command found. End your reply with: 🔴 Need you: set the test command in .flow/config.json\n');
  process.exit(2);
}
L.writeVerify(dir, checks);
if (checks.green) { state.verified = true; state.verifiedTree = tree; state.proofRounds = 0; L.writeState(dir, state); process.exit(0); }
state.verified = false;
if ((state.proofRounds || 0) >= L.MAX_ROUNDS) {
  state.proofRounds = 0; state.needBy = 'hook'; state.needYou = 'tests are still red after ' + L.MAX_ROUNDS + ' fix rounds. See .flow/VERIFY.md and decide.';
  L.writeState(dir, state);
  process.stderr.write('[flow-proof] Still red after ' + L.MAX_ROUNDS + ' rounds. Stop now and end your reply with: 🔴 Need you: tests still red, see .flow/VERIFY.md\n');
  process.exit(2); // one more turn to tell the user; the next stop goes through because needYou is set
}
state.proofRounds = (state.proofRounds || 0) + 1; L.writeState(dir, state);
const report = checks.results.map((r) => r.key + ': ' + (r.ok ? 'pass' : r.timedOut ? 'TIMED OUT' : 'FAIL') + (r.ok ? '' : '\n' + L.tail(r.out, 25))).join('\n');
process.stderr.write('[flow-proof] Not done: checks are red (round ' + state.proofRounds + ' of ' + L.MAX_ROUNDS + '). Fix the code, not the tests.\n' + report + '\n');
process.exit(2);

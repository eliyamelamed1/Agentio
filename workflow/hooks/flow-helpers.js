'use strict';
// Helper agents (sub-agents) still at work, per Claude Code session: SubagentStart records one, SubagentStop takes it out. While one of
// the session's helpers is in this ledger, the Stop hook (flow-proof.js) runs no check and counts no red round: the main agent's turn
// ended while a helper is still fixing. It pauses only that count (never a gate of flow-state.js), and strictly: per helper at most
// MAX_STOPS paused stops and MAX_MIN minutes since it started; past either it is dropped, so a helper that never ends, or a lost
// SubagentStop, cannot switch the red count off. Per session at most MAX_PAUSED paused stops since the last counted red round, whatever
// the number of helpers, so helpers started one after another cannot pause without end. Any doubt (no session or agent id, an
// unreadable ledger, a bad or future start time) pauses nothing. The ledger lives in the flow state home (out of the repo, guarded like
// the state): helpers-<session hash>.json.
// ON unless the owner sets "flow": { "helperPause": false } in agentio.config.json (enabled()): off, every red stop counts as before
// T5; the ledger is still kept, it just pauses nothing. A codebase-owner run (the supervisor) is also logged for the result page
// (flow-supervisor.js onRun). Only the launcher (guards/launch.js) calls this file, in-process: run by hand
// it does nothing (it has no stdin reader), and flow-guard blocks a hand run of it like the other hooks (flow-walk.js HOOK_FILE).
const fs = require('fs'); const crypto = require('crypto');
const L = require('./flow-lib'); const H = require('./flow-home');
const MAX_STOPS = 3; const MAX_MIN = 30; const MAX_MS = MAX_MIN * 60 * 1000; const MAX_PAUSED = 6;
const LINE = '[flow-proof] A helper agent is still working: no round counted (checks not run).';
const ID = /^[\w.:@-]{1,160}$/;
const idOf = (x) => (typeof x === 'string' && ID.test(x) ? x : null);
/** The owner switched the helper pause on for this project (flow.helperPause: true, its own config or its home's). */
const enabled = (dir) => L.setting(dir, 'flow.helperPause') !== false;
/** The ledger file of one session. */
const file = (session) => L.stateHome() + '/helpers-' + crypto.createHash('sha1').update(String(session)).digest('hex').slice(0, 16) + '.json';
/** { session, helpers: { <agent id>: { startedAt, stops } }, paused }; an empty one when there is no file; null when it cannot be read. */
function read(session) {
  const f = file(session); if (!fs.existsSync(f)) return { session, helpers: {}, paused: 0 };
  try {
    const x = JSON.parse(fs.readFileSync(f, 'utf8'));
    return x && typeof x === 'object' && x.session === session && x.helpers && typeof x.helpers === 'object' && !Array.isArray(x.helpers) ? x : null;
  } catch (e) { return null; }
}
function write(session, led) {
  const f = file(session);
  if (!Object.keys(led.helpers).length && !led.paused) { fs.rmSync(f, { force: true }); return; }
  fs.mkdirSync(L.stateHome(), { recursive: true }); const tmp = f + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(led)); fs.renameSync(tmp, f);
}
/** A flow is open where the event happened: the project itself, or in a home any of its projects. */
function flowOpen(input) {
  const root = L.projectDir(input);
  return (H.isHome(root) ? H.projects(root) : [root]).some((d) => L.isOn(L.readState(d)));
}
/** SubagentStart / SubagentStop. Never blocks, never throws. A helper already recorded keeps its start and its count. */
function onEvent(event, input) {
  try {
    input = input && typeof input === 'object' ? input : {}; require('./flow-supervisor').onRun(event, input);
    const session = idOf(input.session_id); const id = idOf(input.agent_id); if (!session || !id) return;
    if (event === 'SubagentStop') { const led = read(session); if (led && led.helpers[id]) { delete led.helpers[id]; write(session, led); } return; }
    if (event !== 'SubagentStart' || !flowOpen(input)) return;
    const led = read(session); if (!led || led.helpers[id]) return;
    led.helpers[id] = { startedAt: new Date().toISOString(), stops: 0 }; write(session, led);
  } catch (e) { /* a record only: the round then counts */ }
}
/** One Stop that would run the checks: each helper of the session within its limits counts this stop; one past a limit is dropped.
 *  True when at least one helper pauses the round, and the session is under MAX_PAUSED paused stops since its last counted round. */
function pause(input, now) {
  const t = now === undefined ? Date.now() : now;
  const session = idOf(input && input.session_id); if (!session) return false;
  const led = read(session); if (!led) return false;
  const used = led.paused === undefined ? 0 : led.paused;
  if (!Number.isInteger(used) || used < 0 || used >= MAX_PAUSED) return false; // the cap, or a count in doubt: the round counts
  let paused = false;
  for (const [id, h] of Object.entries(led.helpers)) {
    const age = h && typeof h.startedAt === 'string' ? t - Date.parse(h.startedAt) : NaN;
    if (!idOf(id) || !(age >= 0 && age <= MAX_MS) || !Number.isInteger(h.stops) || h.stops < 0 || h.stops >= MAX_STOPS) { delete led.helpers[id]; continue; }
    h.stops += 1; paused = true;
  }
  led.paused = used + (paused ? 1 : 0); write(session, led);
  return paused;
}
/** A red round was counted in this session: the session's paused stops start again from 0. */
function counted(input) {
  try { const session = idOf(input && input.session_id); const led = session ? read(session) : null; if (led && led.paused) { led.paused = 0; write(session, led); } } catch (e) { /* a record only */ }
}
/** pause() for one Stop call, asked at most once however many projects (a home) would run their checks; .used() after it;
 *  .counted() when a red round was counted. */
function pauser(input) {
  let asked = false; let res = false;
  const f = () => { if (!asked) { asked = true; try { res = pause(input); } catch (e) { res = false; } } return res; };
  f.used = () => asked && res;
  f.counted = () => counted(input);
  return f;
}
module.exports = { onEvent, pause, pauser, counted, enabled, file, read, LINE, MAX_STOPS, MAX_MIN, MAX_PAUSED };

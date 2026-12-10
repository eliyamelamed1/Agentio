#!/usr/bin/env node
'use strict';
// Helper agents (sub-agents) still at work, per Claude Code session: SubagentStart records one, SubagentStop takes it out. While one of
// the session's helpers is in this ledger, the Stop hook (flow-proof.js) runs no check and counts no red round: the main agent's turn
// ended while a helper is still fixing. It pauses only that count (never a gate of flow-state.js), and strictly: per helper at most
// MAX_STOPS paused stops and MAX_MIN minutes since it started; past either it is dropped, so a helper that never ends, or a lost
// SubagentStop, cannot switch the red count off. Any doubt (no session or agent id, an unreadable ledger, a bad or future start time)
// pauses nothing. The ledger lives in the flow state home (out of the repo, guarded like the state): helpers-<session hash>.json.
const fs = require('fs'); const crypto = require('crypto');
const L = require('./flow-lib'); const H = require('./flow-home');
const MAX_STOPS = 3; const MAX_MIN = 30; const MAX_MS = MAX_MIN * 60 * 1000;
const LINE = '[flow-proof] A helper agent is still working: no round counted.';
const ID = /^[\w.:@-]{1,160}$/;
const idOf = (x) => (typeof x === 'string' && ID.test(x) ? x : null);
/** The ledger file of one session. */
const file = (session) => L.stateHome() + '/helpers-' + crypto.createHash('sha1').update(String(session)).digest('hex').slice(0, 16) + '.json';
/** { session, helpers: { <agent id>: { startedAt, stops } } }; an empty one when there is no file; null when it cannot be read. */
function read(session) {
  const f = file(session); if (!fs.existsSync(f)) return { session, helpers: {} };
  try {
    const x = JSON.parse(fs.readFileSync(f, 'utf8'));
    return x && typeof x === 'object' && x.session === session && x.helpers && typeof x.helpers === 'object' && !Array.isArray(x.helpers) ? x : null;
  } catch (e) { return null; }
}
function write(session, led) {
  const f = file(session);
  if (!Object.keys(led.helpers).length) { fs.rmSync(f, { force: true }); return; }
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
    input = input && typeof input === 'object' ? input : {};
    const session = idOf(input.session_id); const id = idOf(input.agent_id); if (!session || !id) return;
    if (event === 'SubagentStop') { const led = read(session); if (led && led.helpers[id]) { delete led.helpers[id]; write(session, led); } return; }
    if (event !== 'SubagentStart' || !flowOpen(input)) return;
    const led = read(session); if (!led || led.helpers[id]) return;
    led.helpers[id] = { startedAt: new Date().toISOString(), stops: 0 }; write(session, led);
  } catch (e) { /* a record only: the round then counts */ }
}
/** One Stop that would run the checks: each helper of the session within its limits counts this stop; one past a limit is dropped.
 *  True when at least one helper pauses the round. */
function pause(input, now) {
  const t = now === undefined ? Date.now() : now;
  const session = idOf(input && input.session_id); if (!session) return false;
  const led = read(session); if (!led) return false;
  let paused = false;
  for (const [id, h] of Object.entries(led.helpers)) {
    const age = h && typeof h.startedAt === 'string' ? t - Date.parse(h.startedAt) : NaN;
    if (!idOf(id) || !(age >= 0 && age <= MAX_MS) || !Number.isInteger(h.stops) || h.stops < 0 || h.stops >= MAX_STOPS) { delete led.helpers[id]; continue; }
    h.stops += 1; paused = true;
  }
  write(session, led);
  return paused;
}
/** pause() for one Stop call, asked at most once however many projects (a home) would run their checks; .used() after it. */
function pauser(input) {
  let asked = false; let res = false;
  const f = () => { if (!asked) { asked = true; try { res = pause(input); } catch (e) { res = false; } } return res; };
  f.used = () => asked && res;
  return f;
}
module.exports = { onEvent, pause, pauser, file, read, LINE, MAX_STOPS, MAX_MIN };
if (require.main === module) { const input = L.readStdin(); onEvent(input.hook_event_name, input); }

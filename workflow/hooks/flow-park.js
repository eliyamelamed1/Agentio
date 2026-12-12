'use strict';
// STATE park "<what I need from the user>" --why "<why only the user can settle it>" [--task <id>]: an open point is parked to the end,
// and the agent finishes every task that does not depend on it. Never a call to the user now: needYou stays as it is, and the final
// approval asks. A product choice within the approved plan may then be settled by the supervisor (STATE settle, flow-supervisor.js),
// which takes it off this list; a secret, an access, a push or publish, spending or deleting the user's data stays for the user. state.parked keeps { what, why, task, at } (at most 3
// per flow); the task it names (default: the current one) is marked parked, so the result page shows it as not finished; the
// timeline gets a `park` event. build-page.js explain refuses a page whose "parked" list differs from the state, and shows it first.
// Parking never ends a red turn: flow-proof.js does not read it. STATE need stays for the one case where no task can move.
const L = require('./flow-lib');
const T = require('./flow-timeline');
const RP = require('./flow-replan');

const PHASES = ['tests', 'build', 'verify', 'simplify'];
const MAX = 3; const MIN = 15; const MAX_LEN = 300;
// What the flow itself owns is never parked. This word list is a tripwire, not a proof: it catches the plain ways to say it, and the
// reviewers and the user read every parked point on the result page. The first match counts; what and why are both read.
const OWNED = [
  [/\b(un)?lock(ed|s)?\b/i, 'a locked test is the flow\'s own: fix the code; if the test itself is wrong, the supervisor (codebase-owner) signs the fix and you run STATE unlock <test file>.'],
  [/not in the plan|plan (missed|lacks)|outside the (plan|task)|extra file/i, 'a file the plan missed is the flow\'s own: STATE extra <file> "<why>" and go on.'],
  [/\bred\b|\bfailing\b|\btests? fail/i, 'red or failing tests and checks are yours to fix, not the user\'s: fix the code.'],
  [/\bseal|\bkit (changed|alarm)|\bscope alarm/i, 'a seal, kit or scope alarm is said to the user as it is, never parked.'],
  [/\bguard|\bblocked\b/i, 'what the guard blocks is the flow\'s own rule: stay in the task\'s files, or STATE extra for a file the plan missed.'],
  [/\breview/i, 'a review finding is yours to fix, or to leave with its reason in REVIEW.md: never parked.'],
];
/** The words after `flag` up to the next flag, or null when the flag is missing; `rest` loses them. */
function take(args, flag) {
  const i = args.indexOf(flag); if (i < 0) return null;
  let j = i + 1; while (j < args.length && !/^--(why|task)$/.test(args[j])) j++;
  const v = args.slice(i + 1, j).join(' '); args.splice(i, j - i); return v;
}
const clean = (s) => String(s || '').trim().replace(/\s+/g, ' ');

/** STATE park: { text } after recording the point, or { error }. Changes `state` in place; the caller saves. */
function park(dir, state, argv) {
  if (!PHASES.includes(state.phase)) return { error: 'park is for the tests, build, verify and simplify phases (now: ' + state.phase + ').' };
  if (RP.waiting(state)) return { error: 'a replan is open: finish or cancel it first; nothing is parked meanwhile.' };
  const args = argv.slice(); const whyRaw = take(args, '--why'); const taskId = take(args, '--task');
  if (whyRaw === null) return { error: 'usage: park "<what you need from the user>" --why "<why only the user can settle it>" [--task <id>].' };
  if ((state.parked || []).length >= MAX) return { error: 'three points are parked already: finish, and bring them at the final approval.' };
  const what = clean(args.join(' ')); const why = clean(whyRaw);
  for (const [name, v] of [['what', what], ['why', why]]) if (v.length < MIN || v.length > MAX_LEN) return { error: 'park refused: the ' + name + ' needs at least ' + MIN + ' characters (at most ' + MAX_LEN + '), said plainly.' };
  const hit = OWNED.find(([re]) => re.test(what) || re.test(why));
  if (hit) return { error: 'park refused: ' + hit[1] };
  const task = taskId ? (state.tasks || []).find((t) => t.id === taskId) : L.currentTask(state);
  if (!task) return { error: taskId ? 'no task "' + taskId + '". Tasks: ' + (state.tasks || []).map((t) => t.id).join(', ') + '.' : 'no current task. Run: STATE task <id>, or add --task <id>.' };
  task.parked = true;
  state.parked = (state.parked || []).concat({ what, why, task: task.id, at: new Date().toISOString() });
  T.add(dir, { k: 'park', task: task.id });
  return { text: 'Parked for the final approval: ' + what + ' (task ' + task.id + ', not finished: waits for the user). Go on with every task that does not depend on it; the result page lists it first (explain.json "parked"). A product choice within the plan: the supervisor may settle it (.flow/SETTLE.md, then STATE settle).' };
}
/** STATE need in the loose way (flow-loose.js), between the plan approval and the result page: never a wait mid-way. The point is parked
 *  for the end like STATE park, past park's limits where it must be (the phases, 3 points, the length, what the flow owns), and the system
 *  records that. A secret, an access, a push, spending or deleting data (flow-supervisor.js USER_ONLY) is parked too: it waits for the
 *  user at the end. null in the strict way, before the plan approval and at the result page: the need waits for the user as before. */
const BEFORE = ['questions', 'plan', 'reproduce', 'explain'];
function need(dir, state, text) {
  const LO = require('./flow-loose'); const what = clean(text).slice(0, MAX_LEN);
  if (!what || !LO.loose() || !(state.approvals && state.approvals.plan) || BEFORE.includes(state.phase)) return null;
  const only = require('./flow-supervisor').userOnly(what); const why = only ? 'only you can give it (' + only + ')' : 'I asked for it mid-way; it waits for you at the end';
  const lifted = [!PHASES.includes(state.phase) && 'the ' + state.phase + ' phase', (state.parked || []).length >= MAX && 'more than ' + MAX + ' points', what.length < MIN && 'under ' + MIN + ' characters', OWNED.some(([re]) => re.test(what)) && 'a point the flow owns', RP.waiting(state) && 'a replan open'].filter(Boolean);
  keep(dir, state, what, why, null, 'need');
  LO.loosened(dir, state, { kind: 'need', what, detail: 'kept for the end instead of waiting for you' + (lifted.length ? '; past the limits of a parked point: ' + lifted.join(', ') : '') });
  return 'Kept for the end (the loose way): ' + what + '. Nothing waits for the user now: go on with every task; the result page lists it under "Needs you" (explain.json "parked": STATE status prints it with its why).';
}
/** A point the loose way keeps for the user at the end, past park's limits, once per `what` (STATE need above; a fix of a locked test
 *  with fewer tests or checks, flow-loose-guard.js; tests still red at the gates, flow-loose-checks.js). Its task (default: the current
 *  one; false: none, a point of the whole flow) is marked parked. True when it is new. */
function keep(dir, state, what, why, taskId, from) {
  if ((state.parked || []).some((p) => p.what === what)) return false;
  const task = taskId === false ? null : taskId ? (state.tasks || []).find((t) => t.id === taskId) : L.currentTask(state); if (task) task.parked = true;
  state.parked = (state.parked || []).concat({ what, why, task: task ? task.id : null, at: new Date().toISOString(), from: from || 'loose' });
  T.add(dir, { k: 'park', task: task ? task.id : null }); return true;
}
/** The parked points for STATE status: one line each. */
function lines(state) {
  const p = state.parked || [];
  return 'Parked for the final approval (needs the user):\n' + (p.length ? p.map((x) => '- ' + x.what + ' (' + x.task + '): ' + x.why).join('\n') : '- none');
}
module.exports = { park, need, keep, lines, OWNED, MAX, MIN, PHASES };

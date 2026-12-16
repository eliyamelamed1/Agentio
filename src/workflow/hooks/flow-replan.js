'use strict';
// A replan inside the same flow: the user asks for a change mid-flow, and the plan is updated in place, never in a new flow.
//   1. STATE replan --start: the plan is un-approved (the guard then lets .flow/plan.json and tasks.json change, and no project
//      file). The agent edits them (adds tasks, changes or drops tasks not yet finished), rebuilds the plan page, has a fresh plan
//      critic sign the new plan's hash, then runs STATE replan: checked, it asks the user (L.stopWaiting). Phase and tasks stay.
//      The loose way (flow-loose.js): no critic is needed before the ask; the changed plan is marked unsigned and recorded
//      ("plan-change"), and the user's one ok approves it as it is shown. The first plan approval still needs the critic.
//      STATE replan --cancel gives the approval back only while the plan files are byte for byte the ones the user approved.
//      Both go to the timeline. Red checks still hold the Stop until the changed plan is ready (flow-proof.js, as for STATE need).
//   2. The user's ok (flow-turn approve) runs apply: the tasks are reloaded from tasks.json, keeping the record (red, lock, times)
//      of every task whose id, files and tests are unchanged. Or the supervisor's ok, for a change the user's own kept message asked
//      for (STATE replan --supervisor, flow-supervisor.js): the same steps, its own receipt.
// A finished task (its red recorded, or locked, or before the current one) is never changed or dropped: any doubt refuses.
// Also the one reader of tasks.json (flow-state.js loadTasks uses it).
const fs = require('fs');
const L = require('./flow-lib');
const S = require('./flow-seal');
const T = require('./flow-timeline');

const PHASES = ['tests', 'build', 'verify', 'simplify'];
const ENGINE = ['redSeen', 'redAt', 'locked']; // set by the engine only: never taken from tasks.json
const n = (f) => L.norm(f).replace(/^\.\//, '');
const key = (t) => JSON.stringify([t.id, (t.files || []).map(n), (t.tests || []).map(n)]);

/** tasks.json, checked and matched to plan.json: { tasks, plan } or { error }. */
function read(dir, state) {
  const F = L.flowDir(dir); const code = state.type !== 'research';
  const tasks = L.readJson(F + '/tasks.json', null);
  if (!Array.isArray(tasks) || tasks.length === 0) return { error: '.flow/tasks.json is missing or empty. It must be a list of tasks: [{ "id": "T1", "title": "...", "files": ["src/a.ts"], "tests": ["src/_tests/a.test.ts"] }]' };
  for (const t of tasks) {
    if (!t || typeof t !== 'object' || !t.id || !t.title) return { error: 'every task in .flow/tasks.json needs an id and a title.' };
    if (t.noTest !== undefined && !L.noTest(t)) return { error: 'task ' + t.id + ': "noTest" is the reason in words why the task has no test ("not tested: X because Y").' };
    if (code && L.noTest(t) && Array.isArray(t.tests) && t.tests.length) return { error: 'task ' + t.id + ' has both "tests" and "noTest": give one.' };
    if (code && (!Array.isArray(t.files) || !t.files.length || (!L.noTest(t) && (!Array.isArray(t.tests) || !t.tests.length)))) return { error: 'task ' + t.id + ' needs "files" and "tests" (lists of paths or globs), or "noTest": "<why no test>" in place of "tests". The guard hook allows edits only to these.' };
  }
  const plan = L.readJson(F + '/plan.json', null);
  if (plan && Array.isArray(plan.tasks)) {
    // The guard enforces tasks.json; the user approved plan.json. They must say the same thing.
    for (const t of tasks) {
      const p = plan.tasks.find((x) => x && x.id === t.id);
      if (!p) return { error: 'task ' + t.id + ' is in tasks.json but not on the plan page.' };
      if (typeof p.estimate === 'number') t.estimate = p.estimate; // the planner's minutes, kept for the stats record (flow-stats.js)
      const shown = (p.files || []).map(n);
      const hidden = (t.files || []).concat(t.tests || []).filter((f) => !shown.includes(n(f)));
      if (L.noTest(t) && p.noTest !== t.noTest) return { error: 'task ' + t.id + ': its "noTest" reason must be the same in plan.json, so the plan page shows it.' };
      if (hidden.length) return { error: 'task ' + t.id + ': ' + hidden.join(', ') + ' is in tasks.json but not in the "files" the plan page shows. List every file and test the task touches in plan.json too.' };
    }
  } else if (state.phases.includes('plan')) return { error: '.flow/plan.json is missing.' };
  const clean = tasks.map((t) => { const c = Object.assign({}, t); for (const k of ENGINE) delete c[k]; return Object.assign({ redSeen: false, locked: false }, c, L.noTest(c) ? { tests: [] } : {}); });
  return { tasks: clean, plan };
}

/** The tasks a replan may not touch: red recorded, locked, or before the current one. */
function finished(state) {
  const tasks = state.tasks || []; const i = tasks.findIndex((t) => t.id === state.current);
  return tasks.filter((t, k) => t.redSeen || t.locked || (i >= 0 && k < i));
}
/** The new task list checked against the flow's: { tasks, plan, added, changed, dropped } or { error }. */
function compare(dir, state) {
  const got = read(dir, state); if (got.error) return got;
  const ids = got.tasks.map((t) => t.id); const twice = ids.find((id, i) => ids.indexOf(id) !== i);
  if (twice) return { error: 'task ' + twice + ' is twice in tasks.json.' };
  for (const t of finished(state)) {
    const now = got.tasks.find((x) => x.id === t.id);
    if (!now || key(now) !== key(t)) return { error: 'task ' + t.id + ' is finished (its test ran red), so a replan cannot ' + (now ? 'change its files or tests' : 'drop it') + '. Put ' + t.id + ' back in tasks.json and plan.json as it was (files: ' + (t.files || []).join(', ') + '; tests: ' + (t.tests || []).join(', ') + ').' };
  }
  const old = new Map((state.tasks || []).map((t) => [t.id, t]));
  return Object.assign(got, {
    added: ids.filter((id) => !old.has(id)),
    changed: got.tasks.filter((t) => old.has(t.id) && (key(t) !== key(old.get(t.id)) || t.title !== old.get(t.id).title)).map((t) => t.id),
    dropped: Array.from(old.keys()).filter((id) => !ids.includes(id)),
  });
}
const listed = (c) => ['added', 'changed', 'dropped'].map((k) => k + ': ' + (c[k].join(', ') || 'none')).join(' · ');
const pageHash = (dir) => { try { return (/<meta name="flow-plan" content="([0-9a-f]+)">/.exec(fs.readFileSync(L.flowDir(dir) + '/plan.html', 'utf8')) || [])[1] || null; } catch (e) { return null; } };

/** Step 1, STATE replan [--start | --cancel] (the agent): { error } or { text }. Changes the state only when every check passed. */
function open(dir, state, name, arg) {
  if (!PHASES.includes(state.phase) || !state.phases.includes(state.phase)) return { error: 'replan is for the tests, build, verify and simplify phases (now: ' + state.phase + '). In the plan phase change the plan before the user approves it; later, a change goes to .flow/LATER.md.' };
  if (state.kitChanged) return { error: 'the kit changed during this flow. Only the user can accept that (kit ok); no replan until then.' };
  const bad = S.check(dir, state); if (bad.length) return { error: S.loudLine(name, bad) + ' No replan until it holds.' };
  const now = L.planHash(dir);
  if (arg === '--start') {
    if (state.replan) return { error: 'a replan is already open. Finish it (STATE replan) or cancel it (STATE replan --cancel).' };
    if (!(state.approvals && state.approvals.plan && state.approvedPlan)) return { error: 'this flow has no approved plan to change (a plan stop is needed: feature or refactor).' };
    state.approvals.plan = false; state.replan = { from: state.approvedPlan, at: new Date().toISOString(), ready: false }; T.add(dir, { k: 'replan-start' }); // start and cancel leave a trace
    return { text: 'Replan started. .flow/plan.json and tasks.json may change now, no project file. Add tasks, change or drop only unfinished ones; rebuild the page (PAGE plan); a fresh plan critic signs the new hash (STATE plan-diff gives it the change); then run STATE replan.' };
  }
  if (!state.replan) return { error: 'no replan is open. Run STATE replan --start first (the approved plan files are frozen until then).' };
  if (arg === '--cancel') {
    if (now !== state.replan.from) return { error: 'the plan files differ from the ones the user approved. Put them back as they were, or finish the replan (STATE replan) and ask the user.' };
    state.approvals.plan = true; delete state.replan; T.add(dir, { k: 'replan-cancel' }); // the very plan the user approved: their approval stands again
    return { text: 'Replan cancelled: the plan is the one the user approved.' };
  }
  if (arg === '--supervisor') return require('./flow-supervisor').replan(dir, state); // the supervisor's ok for the user's own message
  if (arg) return { error: 'usage: replan --start | replan | replan --cancel | replan --supervisor' };
  if (now === state.replan.from) return { error: 'the plan did not change since the user approved it. Edit .flow/plan.json and tasks.json first, or run STATE replan --cancel.' };
  const c = compare(dir, state); if (c.error) return c;
  if (pageHash(dir) !== now) return { error: '.flow/plan.html does not show this plan. Rebuild it (PAGE plan), then run replan again.' };
  // The loose way: the changed plan is shown at once, with no checker rounds before it (the user's one ok stays); recorded.
  const ind = L.guard('independence').check(dir, state, 'critic'); const LO = require('./flow-loose');
  if (!ind.ok && !LO.loose()) return { error: ind.why };
  state.replan.ready = true; state.replan.at = new Date().toISOString(); state.redNoted = false; // red checks: said once (flow-proof.js)
  if (ind.ok) { delete state.replan.unsigned; return { text: 'Changed plan ready (' + listed(c) + '). It waits for the user: show .flow/plan.html with what changed and ask for one /flow ok. Nothing else moves until then.' }; }
  state.replan.unsigned = true; const ask = (state.userAsks || []).slice(-1)[0];
  // The message by its time and sha256, never its text: the record is mirrored into .flow/ (flow-lib.js writeState), which may be committed.
  const sha = ask && (typeof ask.sha === 'string' && ask.sha ? ask.sha : typeof ask.text === 'string' ? require('crypto').createHash('sha256').update(ask.text).digest('hex') : null);
  LO.loosened(dir, state, { kind: 'plan-change', what: 'the changed plan (' + listed(c) + ')', detail: 'shown to you with no checker rounds before it' + (sha ? '; asked in your message of ' + (ask.at || 'this flow') + ' (sha256 ' + sha + ')' : '') });
  return { text: 'Changed plan ready (' + listed(c) + '), with no checker rounds before it (the loose way; recorded). It waits for the user: show .flow/plan.html with what changed and ask for one /flow ok. Meanwhile a fresh plan critic may read it (STATE plan-diff gives it the change): its notes go to the builders\' briefs and the result page, never into the plan the user approves. Nothing else moves until the ok.' };
}
/** A changed plan made ready in the loose way with no critic's signature: the user's ok approves it without one (flow-turn.js). */
const unsigned = (state) => ready(state) && !!state.replan.unsigned && require('./flow-loose').loose();

/** Step 2, the user's ok (flow-turn, after its page and critic checks): the tasks reloaded, finished ones kept. { error } or { text }. */
function apply(dir, state) {
  const c = compare(dir, state); if (c.error) return c;
  const old = new Map((state.tasks || []).map((t) => [t.id, t]));
  state.tasks = c.tasks.map((t) => { const o = old.get(t.id); return o && key(o) === key(t) ? Object.assign({}, t, o, { title: t.title }) : t; });
  const open1 = state.tasks.find((t) => !t.redSeen); const was = state.current;
  if (!state.tasks.some((t) => t.id === state.current)) state.current = (open1 || state.tasks[state.tasks.length - 1]).id;
  if (c.plan && typeof c.plan.estimate === 'number') state.estimateTotal = c.plan.estimate;
  let back = '';
  // A new task after build: it is built test-first like the others, so the flow goes back to build at that task.
  if (open1 && ['verify', 'simplify'].includes(state.phase) && state.phases.includes('build')) {
    T.add(dir, { k: 'phase', from: state.phase, to: 'build' }); state.phase = 'build'; state.verified = false; state.current = open1.id; back = ' Back to build at ' + open1.id + '.';
  }
  delete state.replan;
  T.add(dir, { k: 'replan', added: c.added, changed: c.changed, dropped: c.dropped });
  if (state.current !== was) T.add(dir, { k: 'task', id: state.current });
  S.sync(dir, state, true);
  return { text: 'The user approved the changed plan (' + listed(c) + '). Finished tasks keep their red and locked tests.' + back + ' Current task: ' + state.current + '.' };
}

/** A replan is open (started or ready): the plan is not approved, so no project file changes. */
const waiting = (state) => !!(state && state.replan && !(state.approvals && state.approvals.plan));
/** The changed plan is checked and waits for the user's ok. */
const ready = (state) => waiting(state) && !!state.replan.ready;
/** The prompt is the user's own words: not a harness notice (a background task's "[SYSTEM NOTIFICATION", a <task-notification>, a
 *  sub-agent's hand-back "Another Claude session sent a message") and not only <system-reminder> blocks. Only those words may replan. */
function fromUser(prompt) {
  const s = String(prompt || '').trim();
  if (/^\[SYSTEM NOTIFICATION/i.test(s) || /<task-notification>/i.test(s) || /^Another Claude session sent a message/i.test(s)) return false;
  return s.replace(/<system-reminder\b[^>]*>[\s\S]*?<\/system-reminder>/gi, '').trim() !== '';
}
module.exports = { PHASES, read, finished, open, apply, waiting, ready, unsigned, fromUser, pageHash, compare };

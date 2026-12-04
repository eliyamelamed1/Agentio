#!/usr/bin/env node
'use strict';
// UserPromptSubmit hook. Runs on every message the user sends.
// It is the only place approvals are recorded: only words the user typed can approve.
const fs = require('fs');
const L = require('./flow-lib');
const input = L.readStdin();
const dir = L.projectDir(input);
const prompt = String(input.prompt || '').trim();
const STATE_CLI = 'node "' + L.norm(__dirname) + '/flow-state.js"';
const PAGE_CLI = 'node "' + L.norm(require('path').resolve(__dirname, '..', 'skills', 'flow', 'build-page.js')) + '"';
let state = L.readState(dir);
const out = [];

// A command is the whole message: "/flow ok", "flow off", "/flow type bug", "/flow add src/x.ts". "/flow ok?" or "flow off the rails" is not one.
const cmd = /^\/?flow\s+(ok|off|on|unlock|stop)[\s.!]*$/i.exec(prompt) || /^\/?flow\s+(type|add)\s+(\S+)\s*$/i.exec(prompt);
const forced = !cmd && /^\/flow\s+\S/i.test(prompt);
// A plain yes while something waits: "ok", "OK.", "ok i approve", "yes", "lgtm", "אוקיי", "מאשר", "כן". Not "ok?" and not "ok but ...".
const plainOk = /^(ok|okay|yes|yep|lgtm|approve[d]?|i approve|ok,? i approve|ok approved|אוקיי|אוקי|כן|מאשר|מאושר|כן מאשר)[\s.!]*$/i.test(prompt);
const page = (name) => fs.existsSync(L.flowDir(dir) + '/' + name);

function approve() {
  if (state.phase === 'plan' && !state.approvals.plan) {
    if (!page('plan.html')) { out.push('The user said ok, but there is no plan page yet, so nothing was approved. Build .flow/plan.html and show it.'); return; }
    const built = (/<meta name="flow-plan" content="([0-9a-f]+)">/.exec(fs.readFileSync(L.flowDir(dir) + '/plan.html', 'utf8')) || [])[1];
    if (built !== L.planHash(dir)) { out.push('The user said ok, but plan.json or tasks.json changed after the page was built, so the user did not see this plan. Nothing was approved. Rebuild the page (PAGE plan) and ask again.'); return; }
    state.approvals.plan = true; state.approvedPlan = L.planHash(dir);
    out.push('The user approved the plan. .flow/plan.json and tasks.json are now frozen. Run: ' + STATE_CLI + ' next'); return;
  }
  if (state.phase === 'explain' && !state.approvals.explain) {
    if (!page('explain.html')) { out.push('The user said ok, but there is no explain page yet, so nothing was approved. Build .flow/explain.html and show it.'); return; }
    state.approvals.explain = true; state.active = false; state.done = new Date().toISOString();
    out.push('The user approved the result. The flow is closed. Say so in one line.'); return;
  }
  out.push('Nothing is waiting for approval right now (phase: ' + state.phase + ').');
}

if (state && state.corrupt) {
  out.push('[flow] .flow/state.json is damaged. The flow hooks block edits until it is fixed. Tell the user in one line: fix or delete .flow/state.json.');
} else if (state && state.active) {
  const verb = cmd ? cmd[1].toLowerCase() : null;
  const asked = state.needYou; // what the flow asked the user before this message
  if (verb === 'off') { state.paused = true; out.push('Flow paused by the user. Hooks are quiet until /flow on. Answer normally.'); }
  else if (verb === 'on') { state.paused = false; out.push('Flow resumed.'); }
  else if (verb === 'stop') { state.active = false; state.stopped = new Date().toISOString(); out.push('The user stopped the flow. It is closed; hooks are quiet. Say so in one line.'); }
  else if (state.paused) { /* paused: no other command applies */ }
  else if (verb === 'ok') approve();
  else if (verb === 'type') {
    if (!L.isType(cmd[2])) out.push('Unknown type "' + cmd[2] + '". Types: ' + Object.keys(L.TYPES).join(', ') + '.');
    else { state.type = cmd[2]; state.phases = L.TYPES[cmd[2]]; state.phase = state.phases[0]; state.approvals = { plan: false, explain: false }; state.asked = false; out.push('Type changed to ' + cmd[2] + '. Restart from ' + L.LABEL[state.phase] + '.'); }
  } else if (verb === 'unlock') {
    const t = L.currentTask(state);
    if (t) { t.locked = false; out.push('The user unlocked the tests of ' + t.id + ' for one fix. Fix the wrong test only; it locks again on the next ' + STATE_CLI + ' red.'); }
  } else if (verb === 'add') {
    const t = L.currentTask(state);
    if (t) { t.files = (t.files || []).concat(cmd[2]); out.push('The user added ' + cmd[2] + ' to task ' + t.id + '.'); }
  } else if (plainOk && L.waiting(state) && !asked) approve();
  if (!cmd && prompt && !state.paused && state.phase === 'questions' && state.asked && !state.answered) { state.answered = true; out.push('The user answered the questions. Write each answer to .flow/DECISIONS.md, then run: ' + STATE_CLI + ' next'); }
  else if (asked && !cmd && prompt && !state.paused) {
    out.push('You had asked the user: "' + asked + '". This message is their answer.');
    if (state.needKind === 'review') { state.reviewRounds = L.MAX_ROUNDS - 1; out.push('One more review round is allowed.'); }
    state.needYou = null; state.needBy = null; state.needKind = null; state.redNoted = false;
  }
  L.writeState(dir, state);
}

if (L.isOn(state)) {
  const wait = L.waiting(state);
  out.unshift(
    '[flow] Task: ' + state.task + ' (type: ' + state.type + ')',
    'Start your reply with this step list, then ONE short line on what you did or do next:',
    L.stepList(state),
    wait ? 'NEED YOU: ' + wait + '\nEnd your reply with: 🔴 Need you: <that, in under 12 words>. Do not continue past this point.' : 'Nothing waits for the user. Keep going alone; do not ask for permission.',
    'Commands: STATE = ' + STATE_CLI + ' · PAGE = ' + PAGE_CLI + ' (run from the repo root).',
    'Rules: follow the flow skill. Change phase only with: STATE next (it checks the gate). Stay inside the task files. Record decisions in .flow/DECISIONS.md, out-of-scope ideas in .flow/LATER.md. Replies: short, answer first, plain words.'
  );
} else if (!state || !state.active) {
  if (forced) out.push('[flow] The user typed /flow. You MUST start the flow for this task: load the flow skill, pick the type (feature, bug, refactor, research), then run: ' + STATE_CLI + ' start <type> "<task in one line>"');
  else out.push('[flow] No flow is open. If this message is a task that needs planning (a feature, a change across files, a risky fix, a design or research task), start the flow by yourself: load the flow skill, then run: ' + STATE_CLI + ' start <type> "<task in one line>" with type feature, bug, refactor or research. Say in your first line which type you picked. A quick question or a one-file tweak: just do it, no flow.');
}
process.stdout.write(out.join('\n') + '\n');

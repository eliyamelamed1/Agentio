#!/usr/bin/env node
'use strict';
// UserPromptSubmit hook. Runs on every message the user sends.
// It is the only place approvals are recorded: only words the user typed can approve. Also the only place that clears a
// damaged state (/flow reset) and accepts a changed kit (kit ok): the agent cannot type into this hook.
const fs = require('fs');
const L = require('./flow-lib');
const H = require('./flow-home');
const K = require('./flow-kit');
const S = require('./flow-seal');
const IND = L.guard('independence'); // who wrote it does not review it (team/INDEPENDENCE.md)
const input = L.readStdin();
const root = L.projectDir(input);
// In a home the turn is about one project (flow-home.js activeProject). When that cannot be told, say only that.
const homeRepo = H.isHome(root) ? root : null;
const prompt = String(input.prompt || '').trim();
const say = (line) => { process.stdout.write(line + '\n'); process.exit(0); };
// Only a real UserPromptSubmit call may approve, reset, "kit ok" or "seal ok". Weak alone: whoever runs this file by hand can fake
// both fields. The real protection is flow-guard, which blocks any shell command that runs a kit hook.
if (input.hook_event_name !== 'UserPromptSubmit' || typeof input.session_id !== 'string' || !input.session_id)
  say('[flow] Ignored: this is not a prompt from Claude Code (no UserPromptSubmit event or session id). Nothing was approved or changed.');
// A plain yes while something waits: "ok", "OK.", "ok i approve", "yes", "lgtm", "אוקיי", "מאשר", "כן". Not "ok?" and not "ok but ...".
const plainOk = /^(ok|okay|yes|yep|lgtm|approve[d]?|i approve|ok,? i approve|ok approved|אוקיי|אוקי|כן|מאשר|מאושר|כן מאשר)[\s.!]*$/i.test(prompt);
const okWords = plainOk || /^\/?flow\s+ok[\s.!]*$/i.test(prompt);
// In a home a yes may name its project: "ok a", "OK A", "ok, a", "ok a.", "lgtm a", "approve a", "/flow ok a". Case and punctuation do not count.
const named = homeRepo && !plainOk ? /^\/?(?:flow\s+)?(?:ok|okay|yes|lgtm|approve|אוקיי|מאשר)[\s,:;-]+([^\s,.!?]+)[\s.!]*$/i.exec(prompt) : null;
const nameOf = (d) => (homeRepo ? H.nameOf(homeRepo, d) : require('path').basename(d));
/** A project by name, case ignored on every system ("OK A" names a). */
function pick(n) {
  if (n === '.' || /^home$/i.test(n)) return homeRepo;
  const hits = H.names(homeRepo).filter((x) => x.toLowerCase() === String(n).toLowerCase());
  return hits.length === 1 ? homeRepo + '/projects/' + hits[0] : H.byName(homeRepo, n);
}
/** What a flow waits for from the user: a question (the agent's or the hook's need, or the questions page) or an approval. */
function waits(s) {
  if (!L.isOn(s)) return null;
  if (s.needYou) return { kind: 'question', text: s.needYou };
  if (s.phase === 'questions' && s.asked && !s.answered) return { kind: 'question', text: 'the questions page' };
  if (s.phase === 'plan' && !s.approvals.plan) return { kind: 'approval', text: 'plan approval' };
  if (s.phase === 'explain' && !s.approvals.explain) return { kind: 'approval', text: 'approval of the explain page' };
  return null;
}
const openDirs = homeRepo ? H.openProjects(homeRepo) : L.isOn(L.readState(root)) ? [root] : [];
const describe = (list) => list.map((x) => nameOf(x.dir) + ' waits for ' + (x.w.kind === 'approval' ? x.w.text : 'an answer to "' + x.w.text + '"')).join('; ');

// ---- /flow reset [name]: the user clears a damaged (or any) flow state. Only typed words reach here. ----
const reset = /^\/?flow\s+reset(?:\s+([^\s.!]+))?[\s.!]*$/i.exec(prompt);
if (reset) {
  const target = reset[1] ? (homeRepo ? pick(reset[1]) : reset[1].toLowerCase() === nameOf(root).toLowerCase() ? root : null) : homeRepo ? H.activeProject(homeRepo, input.cwd) : root;
  if (!target) say('[flow] Nothing was reset: no project "' + (reset[1] || '') + '"' + (homeRepo ? '. Projects: ' + ['home'].concat(H.names(homeRepo)).join(', ') : '') + '.');
  for (const f of [L.statePath(target), L.mirrorPath(target)]) fs.rmSync(f, { force: true });
  S.drop(target); IND.drop(target);
  say('[flow] The user cleared the flow state of ' + nameOf(target) + ' (' + L.statePath(target) + '). No flow is open there now. Say so in one line.');
}

// ---- the tamper check (flow-kit.js), on every open flow ----
const kitOk = /^\/?(?:flow\s+)?kit\s+ok[\s.!]*$/i.test(prompt);
const changed = [];
for (const d of openDirs) {
  const s = L.readState(d); let write = K.audit(s, root);
  if (kitOk && s.kitChanged) { K.accept(s, root); write = true; }
  if (write) L.writeState(d, s);
  if (s.kitChanged) changed.push(s.kitChanged);
}
// ---- the seals (flow-seal.js): a sealed file that changed, whichever command did it. "seal ok [name]" re-seals. ----
const sealOk = /^\/?(?:flow\s+)?seal\s+ok(?:\s+([^\s.!]+))?[\s.!]*$/i.exec(prompt);
const broken = new Map(); const resealed = []; const found = [];
for (const d of openDirs) { const s = L.readState(d); S.sync(d, s); const bad = S.check(d, s); if (bad.length) found.push({ d, s, bad }); }
// A bare "seal ok" with more than one project broken means nothing (like a bare approval): it must name one.
const sealNamed = sealOk && sealOk[1] && homeRepo ? pick(sealOk[1]) : null;
const sealAmbiguous = !!(sealOk && !sealOk[1] && homeRepo && found.length > 1);
for (const { d, s, bad } of found) {
  if (sealOk && !sealAmbiguous && (!sealOk[1] || !homeRepo || (sealNamed && H.same(sealNamed, d)))) { S.reseal(d, s); L.writeState(d, s); resealed.push(nameOf(d)); }
  else broken.set(d, bad);
}
// A damaged state is named from wherever the user is, the home too, and nothing else is said about that project.
const damagedDirs = (homeRepo ? H.projects(homeRepo) : [root]).filter((d) => { const s = L.readState(d); return s && s.corrupt; });
const loud = [].concat(
  sealAmbiguous ? ['[flow] seal ok: more than one project has a broken seal (' + found.map((x) => nameOf(x.d)).join(', ') + '). Nothing was re-sealed. The user must name one: "seal ok <name>".'] : [],
  changed.length ? ['[flow] ' + K.loudLine(Array.from(new Set(changed.join(', ').split(', '))).join(', ')) + ' Tell the user this line as it is.'] : [],
  Array.from(broken).map(([d, bad]) => '[flow] ' + S.loudLine(nameOf(d), bad) + ' Approval and proof wait for it. Do what the line says; never ask the user for "seal ok" as a shortcut.'),
  damagedDirs.map((d) => '[flow] The ' + L.damaged(d, nameOf(d), !!homeRepo).replace(/^the /, '') + ' Tell the user in one line.'),
).join('\n') || null;
const sealLine = sealOk && !sealAmbiguous ? resealed.length ? '[flow] The user accepted the files as they are now (seal ok: ' + resealed.join(', ') + '). Approval and proof count again.' : '[flow] seal ok: no seal was broken' + (sealOk[1] ? ' in ' + sealOk[1] : '') + '. Nothing changed.' : null;
const withLoud = (line) => (loud ? loud + '\n' : '') + (sealLine ? sealLine + '\n' : '') + line;

let dir = homeRepo ? H.activeProject(homeRepo, input.cwd) : root;
let approveNamed = false; let answerOnly = false;
if (homeRepo && (named || okWords)) {
  // A yes cannot say what it means when several things wait across projects: then it means nothing, and the user is asked.
  const all = openDirs.map((d) => ({ dir: d, w: waits(L.readState(d)) })).filter((x) => x.w);
  const how = all.length ? ' Ask the user in one line: "ok <name>" approves or answers that one (e.g. "ok ' + nameOf(all[0].dir) + '").' : '';
  if (named) {
    const nd = pick(named[1]);
    if (!nd || !H.isOpen(nd)) say(withLoud('[flow] Nothing was approved: no project "' + named[1] + '" has an open flow.' + (all.length ? ' Waiting: ' + describe(all) + '.' : ' Nothing waits.') + how));
    dir = nd; const w = waits(L.readState(nd));
    if (w && w.kind === 'question') answerOnly = true; else approveNamed = true;
  } else if (all.length > 1) say(withLoud('[flow] Nothing was approved: ' + describe(all) + '.' + how));
  else if (all.length === 1) { dir = all[0].dir; answerOnly = all[0].w.kind === 'question'; }
}
if (!dir) say(withLoud('[flow] Flows are open in ' + H.openProjects(homeRepo).map((p) => H.nameOf(homeRepo, p)).join(', ') + '. Before anything else run: node "' + L.norm(__dirname) + '/flow-state.js" use <name>'));
const name = homeRepo ? H.nameOf(homeRepo, dir) : null;
const STATE_CLI = 'node "' + L.norm(__dirname) + '/flow-state.js"' + (homeRepo ? ' --project ' + (/\s/.test(name) ? '"' + name + '"' : name) : '');
const PAGE_CLI = 'node "' + L.norm(require('path').resolve(__dirname, '..', 'skills', 'flow', 'build-page.js')) + '"' + (homeRepo ? ' --dir "' + dir + '"' : '');
let state = L.readState(dir);
const out = [];

// A command is the whole message: "/flow ok", "flow off", "/flow type bug", "/flow add src/x.ts". "/flow ok?" or "flow off the rails" is not one.
const cmd = /^\/?flow\s+(ok|off|on|unlock|stop)[\s.!]*$/i.exec(prompt) || /^\/?flow\s+(type|add)\s+(\S+)\s*$/i.exec(prompt);
const forced = !cmd && !approveNamed && /^\/flow\s+\S/i.test(prompt);
const page = (name) => fs.existsSync(L.flowDir(dir) + '/' + name);

function approve() {
  if (broken.has(dir) && waits(state)) { out.push('Nothing was approved: a sealed file changed (see the first lines). It must be restored, or the user types seal ok.'); return; }
  if (state.kitChanged && waits(state)) { out.push('Nothing was approved: the kit changed during this flow (see the first line). Only the user can accept that, by typing kit ok.'); return; }
  if (state.phase === 'plan' && !state.approvals.plan) {
    if (!page('plan.html')) { out.push('The user said ok, but there is no plan page yet, so nothing was approved. Build .flow/plan.html and show it.'); return; }
    const built = (/<meta name="flow-plan" content="([0-9a-f]+)">/.exec(fs.readFileSync(L.flowDir(dir) + '/plan.html', 'utf8')) || [])[1];
    if (built !== L.planHash(dir)) { out.push('The user said ok, but plan.json or tasks.json changed after the page was built, so the user did not see this plan. Nothing was approved. Rebuild the page (PAGE plan) and ask again.'); return; }
    // The plan critic's record must come from an agent that did not write the plan, and must be of this plan (team/INDEPENDENCE.md).
    const ind = IND.check(dir, state, 'critic');
    if (!ind.ok) { out.push('Nothing was approved: ' + ind.why); return; }
    state.approvals.plan = true; state.approvedPlan = L.planHash(dir); S.sealPlan(dir, state);
    out.push('The user approved the plan. .flow/plan.json and tasks.json are now frozen. Run: ' + STATE_CLI + ' next', IND.modeLine(ind.mode)); return;
  }
  if (state.phase === 'explain' && !state.approvals.explain) {
    if (!page('explain.html')) { out.push('The user said ok, but there is no explain page yet, so nothing was approved. Build .flow/explain.html and show it.'); return; }
    state.approvals.explain = true; state.active = false; state.done = new Date().toISOString();
    out.push('The user approved the result. The flow is closed. Say so in one line.'); return;
  }
  out.push('Nothing is waiting for approval right now (phase: ' + state.phase + ').');
}

if (state && state.corrupt) {
  /* said in the loud lines above */
} else if (state && state.active) {
  // A yes meant for a waiting question is that question's answer, never an approval, even typed as /flow ok.
  const verb = answerOnly ? null : approveNamed ? 'ok' : cmd ? cmd[1].toLowerCase() : null;
  const asText = !cmd || answerOnly;
  const asked = state.needYou; // what the flow asked the user before this message
  if (verb === 'off') { state.paused = true; out.push('Flow paused by the user. Hooks are quiet until /flow on. Answer normally.'); }
  else if (verb === 'on') { state.paused = false; out.push('Flow resumed.'); }
  else if (verb === 'stop') { state.active = false; state.stopped = new Date().toISOString(); out.push('The user stopped the flow. It is closed; hooks are quiet. Say so in one line.'); }
  else if (state.paused) { /* paused: no other command applies */ }
  else if (verb === 'ok') approve();
  else if (verb === 'type') {
    if (!L.isType(cmd[2])) out.push('Unknown type "' + cmd[2] + '". Types: ' + Object.keys(L.TYPES).join(', ') + '.');
    else {
      state.type = cmd[2]; state.phases = L.TYPES[cmd[2]]; state.phase = state.phases[0]; state.approvals = { plan: false, explain: false }; state.asked = false;
      S.drop(dir); IND.drop(dir); S.sync(dir, state, true); out.push('Type changed to ' + cmd[2] + '. Restart from ' + L.LABEL[state.phase] + '.');
    }
  } else if (verb === 'unlock') {
    const t = L.currentTask(state);
    if (t) { t.locked = false; out.push('The user unlocked the tests of ' + t.id + ' for one fix. Fix the wrong test only; it locks again on the next ' + STATE_CLI + ' red.'); }
  } else if (verb === 'add') {
    const t = L.currentTask(state);
    if (t) { t.files = (t.files || []).concat(cmd[2]); out.push('The user added ' + cmd[2] + ' to task ' + t.id + '.'); }
  } else if (plainOk && !answerOnly && L.waiting(state) && !asked) approve();
  else if (plainOk && !L.waiting(state) && !state.paused) out.push('Nothing was approved: nothing waits for approval right now (phase: ' + state.phase + '). Take the message as it is.');
  if (asText && !approveNamed && !kitOk && !sealOk && prompt && !state.paused && state.phase === 'questions' && state.asked && !state.answered) { state.answered = true; out.push('The user answered the questions. Write each answer to .flow/DECISIONS.md, then run: ' + STATE_CLI + ' next'); }
  else if (asked && asText && !approveNamed && !sealOk && prompt && !state.paused) {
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
} else if (!state || (!state.active && !state.corrupt)) {
  if (forced) out.push('[flow] The user typed /flow. You MUST start the flow for this task: load the flow skill, pick the type (feature, bug, refactor, research), then run: ' + STATE_CLI + ' start <type> "<task in one line>"');
  else out.push('[flow] No flow is open. If this message is a task that needs planning (a feature, a change across files, a risky fix, a design or research task), start the flow by yourself: load the flow skill, then run: ' + STATE_CLI + ' start <type> "<task in one line>" with type feature, bug, refactor or research. Say in your first line which type you picked. A quick question or a one-file tweak: just do it, no flow.');
}
if (homeRepo) out.unshift('[flow] Project: ' + name + ' (' + dir + '). Its .flow/ is there; STATE and PAGE below already point at it. Other project: STATE use <name>.');
if (kitOk && !changed.length) out.unshift('[flow] The user accepted the kit as it is now. Approval and proof count again.');
if (sealLine) out.unshift(sealLine);
if (loud) out.unshift(loud);
process.stdout.write(out.join('\n') + '\n');

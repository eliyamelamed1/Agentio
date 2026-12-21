#!/usr/bin/env node
'use strict';
// UserPromptSubmit hook. Runs on every message the user sends (and on turns Claude Code starts itself: a background agent's report,
// a message from another session; the docs give no field that tells them apart).
// It is the only place approvals are recorded. An approval counts only when the approval words are the whole message, and every
// accepted one leaves a receipt (guards/receipts.js): one line in this turn's text and a record that flow-state.js status lists.
// Also the only place that clears a damaged state (/flow reset) and accepts a changed kit (kit ok).
const fs = require('fs');
const L = require('./flow-lib');
const H = require('./flow-home');
const K = require('./flow-kit');
const S = require('./flow-seal');
const IND = L.guard('independence'); // who wrote it does not review it (team/INDEPENDENCE.md)
const R = L.guard('receipts');
const T = require('./flow-timeline'); const ST = require('./flow-stats'); const P = require('./flow-pace'); const RP = require('./flow-replan'); const RPT = require('./flow-report'); const C = require('./flow-compact');
const M = require('./flow-mode'); // Plan or Auto mode, the user's pick per task
const AP = require('./flow-approve'); // the plan approval, shared with auto mode's STATE auto-ok
const U = require('./flow-turn-user'); // the user's typed "flow report ...", "flow page ..." and "/compact"
const FS = require('./flow-serve'); // the questions page's local server: stopped with the flow; the answers it saved
// The priority of each text (guards/launch.js caps a turn's text by it): 1 the answer to the user's own approval-type action (and
// any refusal of it), 2 alarms (SEAL BROKEN, KIT CHANGED, a damaged state), 3 the flow's phase text. 1 and 2 are never dropped.
const ANSWER = 1; const ALARM = 2; const PHASE = 3;
// Every reply, flow or not (open, paused, off), is written for a reader with ADHD; never dropped by the budget.
const ADHD = '[style] Reply per .claude/skills/flow/vendor/ayghri/i-have-adhd/SKILL.md: next action first.';
class Said { constructor(parts) { this.parts = parts; } }
/** The texts this hook adds to one prompt: [{ text, priority }] (input: the hook JSON). The launcher (guards/launch.js) calls it. */
function parts(input) {
  let out; try { out = turn(input || {}); } catch (e) { if (e instanceof Said) out = e.parts; else throw e; }
  return out;
}
/** The same as one text; run alone, the file prints it. */
const run = (input) => parts(input).map((p) => p.text).join('\n') + '\n';

/** A plain question typed at the questions stop: it ends in "?" and names, as whole words, no question label or option title the page
 *  shows (.flow/questions.json; never the hidden keys and ids), so it is a message to answer, not the answers. A hand-typed reply in
 *  any language, or the page's copied text, still counts. */
function plainQuestion(dir, text) {
  if (!/[?\u061f]\s*$/.test(text) || /^Read-back:/im.test(text)) return false;
  const names = [];
  try {
    const q = JSON.parse(fs.readFileSync(L.flowDir(dir) + '/questions.json', 'utf8'));
    // Every set the page can show: the questions and follow-ups, in English and in its Hebrew text (`he`).
    for (const set of [q, q.he || {}]) for (const x of [].concat(set.questions || [], set.followUps || [])) { if (!x) continue; names.push(x.label); for (const o of x.options || []) names.push(o && o.title); }
  } catch { /* no page file: nothing it can name */ }
  const word = (n) => new RegExp('(?<![\\p{L}\\p{N}])' + n.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\p{L}\\p{N}])', 'iu');
  return !names.some((n) => typeof n === 'string' && n.trim().length > 1 && word(n).test(text));
}
module.exports = { run, parts, ANSWER, ALARM, PHASE };
if (require.main === module) process.stdout.write(run(L.readStdin()));

function turn(input) {
  const root = L.projectDir(input);
  // In a home the turn is about one project (flow-home.js activeProject). When that cannot be told, say only that.
  const homeRepo = H.isHome(root) ? root : null;
  const typed = require('./flow-said').said(input.prompt); // only the person's own words (a wake envelope or a notice: none)
  const got = []; // the answers to this message's approval-type words, receipts first (priority ANSWER)
  const label = (d) => 'project ' + (homeRepo ? H.nameOf(homeRepo, d) : require('path').basename(d));
  /** An accepted approval-type action: its receipt (out of the repo) and its one line in this turn's text. */
  const receipt = (d, what) => got.push(R.record(d, input, what + ' of ' + label(d)));
  /** The approval's receipt kept in the flow state too: the engine closes a flow only with the explain one (flow-lib closeProblem). */
  const kept = (s, kind) => { s.receipts = Object.assign({}, s.receipts, { [kind]: { at: new Date().toISOString(), prompt: typed.slice(0, R.PROMPT_MAX), session: input.session_id, pid: require('./flow-witness').claudePid() } }); }; // pid: the Claude Code process the user typed in (flow-witness.js)
  const tagged = (list, priority) => list.filter(Boolean).map((text) => ({ text, priority }));
  let alarms = []; // filled once the kit and the seals are read (priority ALARM)
  const say = (line) => { throw new Said(tagged(got.concat(line), ANSWER).concat(tagged(alarms, ALARM))); };
  // Only a real UserPromptSubmit call may approve, reset, "kit ok" or "seal ok". Weak alone: whoever runs this file by hand can fake
  // both fields. What stands behind it: flow-guard blocks a hand run of a hook, and every accepted approval leaves a receipt.
  if (input.hook_event_name !== 'UserPromptSubmit' || typeof input.session_id !== 'string' || !input.session_id)
    say('[flow] Ignored: this is not a prompt from Claude Code (no UserPromptSubmit event or session id). Nothing was approved or changed.');
  /** Several `/flow add <file>` lines as the whole message (blank lines allowed): one add command with every file. A line that is
   *  anything else makes the message plain words. */
  const adds = (t) => {
    const lines = String(t).split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
    if (lines.length < 2) return null;
    const got = lines.map((x) => /^\/?flow\s+add\s+(\S+)$/i.exec(x));
    if (!got.every(Boolean)) return null;
    return Object.assign(['', 'add', got[0][1]], { files: got.map((m) => m[1]) });
  };
  /** What the words of a prompt would do: approve, a command, reset, accept a changed kit, seal or scope. */
  const words = (t) => {
    // A plain yes while something waits: one of L.APPROVAL_WORDS ("ok", "OK.", "yes", "lgtm", the Hebrew ones) as the whole message. Not "ok?", not "ok but ...".
    const plainOk = new RegExp('^(' + L.wordsRe(L.APPROVAL_WORDS) + ')[\\s.!]*$', 'i').test(t);
    return {
      plainOk, okWords: plainOk || /^\/?flow\s+ok[\s.!]*$/i.test(t),
      // In a home a yes may name its project: "ok a", "OK A", "ok, a", "ok a.", "lgtm a", "approve a", "/flow ok a". Case and punctuation do not count.
      named: homeRepo && !plainOk ? new RegExp('^\\/?(?:flow\\s+)?(?:' + L.wordsRe(L.APPROVAL_NAMED) + ')[\\s,:;-]+([^\\s,.!?]+)[\\s.!]*$', 'i').exec(t) : null,
      // A command is the whole message: "/flow ok", "flow off", "/flow type bug", "/flow add src/x.ts". "/flow ok?" or "flow off the rails" is not one.
      cmd: /^\/?flow\s+(ok|off|on|unlock|stop|strict|trust|auto|plan)[\s.!]*$/i.exec(t) || /^mode:\s*(auto|plan)[\s.!]*$/i.exec(t) || /^\/?flow\s+(type|add|drop)\s+(\S+)\s*$/i.exec(t) || adds(t),
      reset: /^\/?flow\s+reset(?:\s+([^\s.!]+))?[\s.!]*$/i.exec(t),
      kitOk: /^\/?(?:flow\s+)?kit\s+ok[\s.!]*$/i.test(t),
      sealOk: /^\/?(?:flow\s+)?seal\s+ok(?:\s+([^\s.!]+))?[\s.!]*$/i.exec(t),
      scopeOk: /^\/?(?:flow\s+)?scope\s+ok(?:\s+([^\s.!]+))?[\s.!]*$/i.exec(t),
      depthOk: /^\/?(?:flow\s+)?depth\s+ok[\s.!]*$/i.test(t),
    };
  };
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
    // The user's stops come first: a bare ok approves the plan or the result even while an agent's question is open.
    if ((s.phase === 'plan' || RP.ready(s)) && !s.approvals.plan) return { kind: 'approval', text: 'plan approval' };
    if (s.phase === 'explain' && !s.approvals.explain) return { kind: 'approval', text: 'approval of the explain page' };
    if (s.needYou) return { kind: 'question', text: s.needYou };
    if (s.phase === 'questions' && s.asked && !s.answered) return { kind: 'question', text: 'the questions page' };
    return null;
  }
  const openDirs = homeRepo ? H.openProjects(homeRepo) : L.isOn(L.readState(root)) ? [root] : [];
  // Words that change something count by FORM only: the whole message must be the approval (words() above). Nothing is refused for
  // where it came from (the docs give no field for that); every accepted action leaves a receipt instead.
  const prompt = typed;
  const { plainOk, okWords, named, cmd, reset, kitOk, sealOk, scopeOk, depthOk } = words(typed);
  { const w = require('./flow-loose').typed(input, typed, (what) => got.push(R.record(root, input, what))); if (w) got.push(w); } // "flow trust" / "flow strict": the way (flow-loose.js)
  const { pageMark, report, compact } = U.typedKinds(input, typed, root, homeRepo, got); // reporting, a page mark, /compact (flow-turn-user.js)
  // ---- depth ok: the user accepts a lower review depth for the open flows that dropped checklist items (flow-pace.js) ----
  if (depthOk) { const hit = openDirs.filter((d) => { const s = L.readState(d); return !s.depthOk && P.dropped(root, s.depth).length; }); for (const d of hit) { const s = L.readState(d); s.depthOk = true; L.writeState(d, s); receipt(d, 'a lower review depth'); } got.push(hit.length ? '[flow] The user accepted the lower review depth (depth ok: ' + hit.map(nameOf).join(', ') + '). It counts for this flow only.' : '[flow] depth ok: no checklist item was removed. Nothing changed.'); }
  const describe = (list) => list.map((x) => nameOf(x.dir) + ' waits for ' + (x.w.kind === 'approval' ? x.w.text : 'an answer to "' + x.w.text + '"')).join('; ');
  if (pageMark) got.push(U.markLine({ input, typed, root, homeRepo, openDirs, pick, nameOf, waits }));

  // ---- /flow reset [name]: the user clears a damaged (or any) flow state. Only typed words reach here. ----
  if (reset) {
    const target = reset[1] ? (homeRepo ? pick(reset[1]) : reset[1].toLowerCase() === nameOf(root).toLowerCase() ? root : null) : homeRepo ? H.activeProject(homeRepo, input.cwd) : root;
    if (!target) say('[flow] Nothing was reset: no project "' + (reset[1] || '') + '"' + (homeRepo ? '. Projects: ' + ['home'].concat(H.names(homeRepo)).join(', ') : '') + '.');
    const gone = L.readState(target); const back = gone && !gone.corrupt && gone.card && L.factory() ? L.factory().onStopped(target, gone) : null; // before the state goes
    FS.stop(target);
    for (const f of [L.statePath(target), L.mirrorPath(target)]) fs.rmSync(f, { force: true });
    S.drop(target); IND.drop(target); receipt(target, 'a reset of the flow state');
    say('[flow] The user cleared the flow state of ' + nameOf(target) + ' (' + L.statePath(target) + '). No flow is open there now. Say so in one line.' + (back ? '\n' + back : ''));
  }

  // ---- the tamper check (flow-kit.js), on every open flow ----
  const changed = [];
  for (const d of openDirs) {
    const s = L.readState(d); let write = K.audit(s, root);
    if (kitOk && s.kitChanged) { K.accept(s, root); write = true; receipt(d, 'the changed kit'); }
    if (write) L.writeState(d, s);
    if (s.kitChanged) changed.push(s.kitChanged);
  }
  // ---- the seals (flow-seal.js): a sealed file that changed, whichever command did it. "seal ok [name]" re-seals. ----
  // In the build phase on, files changed outside the task count too; only "scope ok [name]" accepts those.
  const broken = new Map(); const resealed = []; const rescoped = []; const found = [];
  for (const d of openDirs) { const s = L.readState(d); S.sync(d, s); const bad = S.check(d, s); if (bad.length) found.push({ d, s, bad }); }
  const of = (bad, scope) => bad.filter((f) => (bad.kinds[f] === 'outside') === scope);
  // A bare "seal ok" with more than one project broken means nothing (like a bare approval): it must name one. The same for scope ok.
  const sealNamed = sealOk && sealOk[1] && homeRepo ? pick(sealOk[1]) : null; const scopeNamed = scopeOk && scopeOk[1] && homeRepo ? pick(scopeOk[1]) : null;
  const sealAmbiguous = !!(sealOk && !sealOk[1] && homeRepo && found.filter((x) => of(x.bad, false).length).length > 1);
  const scopeAmbiguous = !!(scopeOk && !scopeOk[1] && homeRepo && found.filter((x) => of(x.bad, true).length).length > 1);
  const means = (m, named0, d) => !m[1] || !homeRepo || (named0 && H.same(named0, d));
  for (const { d, s, bad } of found) {
    let again = false;
    if (sealOk && !sealAmbiguous && of(bad, false).length && means(sealOk, sealNamed, d)) { S.reseal(d, s); resealed.push(nameOf(d)); again = true; receipt(d, 'the changed sealed files'); }
    if (scopeOk && !scopeAmbiguous && of(bad, true).length && means(scopeOk, scopeNamed, d)) { S.rescope(d, s); rescoped.push(nameOf(d)); again = true; receipt(d, 'the files changed outside the task'); }
    if (again) L.writeState(d, s);
    const left = again ? S.check(d, s) : bad;
    if (left.length) broken.set(d, left);
  }
  // A damaged state is named from wherever the user is, the home too, and nothing else is said about that project.
  const damagedDirs = (homeRepo ? H.projects(homeRepo) : [root]).filter((d) => { const s = L.readState(d); return s && s.corrupt; });
  if (sealAmbiguous) got.push('[flow] seal ok: more than one project has a broken seal (' + found.filter((x) => of(x.bad, false).length).map((x) => nameOf(x.d)).join(', ') + '). Nothing was re-sealed. The user must name one: "seal ok <name>".');
  if (scopeAmbiguous) got.push('[flow] scope ok: more than one project has files changed outside its task (' + found.filter((x) => of(x.bad, true).length).map((x) => nameOf(x.d)).join(', ') + '). Nothing was accepted. The user must name one: "scope ok <name>".');
  alarms = [].concat(
    changed.length ? ['[flow] ' + K.loudLine(Array.from(new Set(changed.join(', ').split(', '))).join(', ')) + ' Tell the user this line as it is.'] : [],
    Array.from(broken).map(([d, bad]) => '[flow] ' + S.loudLine(nameOf(d), bad) + ' Approval and proof wait for it. Do what the line says; never ask the user for "seal ok" or "scope ok" as a shortcut.'),
    damagedDirs.map((d) => L.damagedLine(d, nameOf(d), !!homeRepo)),
    RPT.unfinished(), // a flow report send that failed or never finished, named once
  );
  const sealLine = sealOk && !sealAmbiguous ? resealed.length ? '[flow] The user accepted the files as they are now (seal ok: ' + resealed.join(', ') + '). Approval and proof count again.' : '[flow] seal ok: no seal was broken' + (sealOk[1] ? ' in ' + sealOk[1] : '') + '. Nothing changed.' : null;
  const scopeLine = scopeOk && !scopeAmbiguous ? rescoped.length ? '[flow] The user accepted the files changed outside the task (scope ok: ' + rescoped.join(', ') + '). Approval and proof count again.' : '[flow] scope ok: no file was changed outside a task' + (scopeOk[1] ? ' in ' + scopeOk[1] : '') + '. Nothing changed.' : null;
  if (sealLine) got.push(sealLine);
  if (scopeLine) got.push(scopeLine);
  if (kitOk && !changed.length) got.push('[flow] The user accepted the kit as it is now. Approval and proof count again.');
  const withLoud = (line) => line; // the alarms and the answers above go out with it (say)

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

  const forced = !cmd && !approveNamed && !report && /^\/flow\s+\S/i.test(prompt);
  let sendAfter = false; // the final approval with reporting on: the sender starts after the state is written

  function approve() {
    if (AP.resultWaits(state)) { const first = AP.resultFirst(root, dir, state, STATE_CLI); if (first) { out.push(first); return; } } // first: the clearest line; the scope seal names the same file
    if (broken.has(dir) && waits(state)) { out.push('Nothing was approved: a sealed file changed, or a file outside the task (see the first lines). It must be restored, or the user types seal ok (scope ok for files outside the task).'); return; }
    if (state.kitChanged && waits(state)) { out.push('Nothing was approved: the kit changed during this flow (see the first line). Only the user can accept that, by typing kit ok.'); return; }
    if (AP.waits(state)) { // the plan stop, or a changed plan mid-flow (flow-replan.js); the same steps as auto mode's STATE auto-ok
      out.push(...AP.plan(dir, state, 'user', { receipt: (what) => receipt(dir, what), kept, cli: STATE_CLI }).lines);
      return;
    }
    if (AP.resultWaits(state)) { // the result stop; the same steps as auto mode's STATE auto-ok there (flow-approve.js result)
      const r = AP.result(dir, state, 'user', { receipt: (what) => receipt(dir, what), kept, cli: STATE_CLI, root, homeRepo });
      sendAfter = !!r.send;
      out.push(...r.lines);
      return;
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
    const IS = require('./flow-issue');
    const mark = () => JSON.stringify([state.answered, state.approvals, state.active, state.mode]);
    const before = mark(); // the issue's Flow state comment follows these (flow-issue.js)
    let okUsed = false; // a bare ok already spent on a stop: it is not also the answer to a question
    // At the questions stop the answers saved on the served page (flow-serve.js) count when the owner types flow auto, flow plan or ok
    // and every question has one, whether or not a page button was pressed; the mode only ever comes from those typed words, never from the
    // file.
    const atQuestions = state.phase === 'questions' && state.asked && !state.answered && !state.paused && !state.needYou;
    const served = atQuestions && (verb === 'auto' || verb === 'plan' || verb === 'ok' || plainOk) ? FS.saved(dir) : null;
    const pageAnswers = () => {
      if (served.open) return served.open + ' of the ' + served.total + ' questions are NOT ANSWERED on the served page. Nothing is picked for the user: ask them to finish those there and type the same line again.';
      state.answered = true;
      receipt(dir, 'the answers to the questions page');
      kept(state, 'answers');
      T.add(dir, { k: 'interview', fix: false, unclear: null });
      return 'The user answered the questions on the served page. Read them with: ' + FS.answersCmd(dir) + ' and write each answer, and the confirmed read-back lines word for word, to .flow/DECISIONS.md, then run: ' + STATE_CLI + ' next';
    };
    // The interview page's Plan / Auto buttons and the plan page's Auto / Implement buttons send their text as an artifact comment from
    // the page (#111, #125): read here; a typed comment is never a press, and everything else below reads `prompt`, the typed words.
    const heard = prompt ? null : require('./flow-said').saidFrom(input.prompt);
    // A press is sent by the page from a button and anchored on it: the interview's #auto / #plan, the plan page's #ok (Auto) / #impl.
    // Its Mode line must name that same button; the page's chat or marks (anchored elsewhere) are never a press.
    const fromPage = !!(heard && heard.via === 'comment' && heard.page);
    const lastMode = heard ? (M.fromAnswer(heard.text) || ((/\bMode: (implement)\s*$/i.exec(heard.text) || [])[1] || '').toLowerCase() || null) : null;
    const pressed = fromPage && !!lastMode && heard.anchor === '#' + lastMode;
    const planMode = fromPage ? ((/^Plan: approve\s*\r?\n(?:\s*Page: [0-9a-f]{8,64}\s*\r?\n)?\s*Mode: (auto|implement)\s*$/i.exec(heard.text) || [])[1] || '').toLowerCase() : '';
    const planPress = planMode && heard.anchor === (planMode === 'auto' ? '#ok' : '#impl') ? planMode : null;
    if (verb === 'off') { state.paused = true; receipt(dir, 'pausing the flow'); out.push('Flow paused by the user. Hooks are quiet until /flow on. Answer normally.'); }
    else if (verb === 'on') { state.paused = false; receipt(dir, 'resuming the flow'); out.push('Flow resumed.'); }
    else if (verb === 'stop') { FS.stop(dir, state); state.active = false; state.stopped = new Date().toISOString(); T.add(dir, { k: 'end', how: 'stopped' }); try { L.writeState(dir, state); } catch (e) { /* the stop is written again below */ } try { ST.write(dir, root, state); } catch (e) { /* a stopped flow has its record too (closed: stopped); a failed write must not keep it open */ } receipt(dir, 'stopping the flow'); const back = state.card && L.factory() ? L.factory().onStopped(dir, state) : null; out.push('The user stopped the flow. It is closed; hooks are quiet. Say so in one line.' + (back ? '\n' + back : '')); }
    else if (verb === 'strict' || verb === 'trust') { /* the way, taken above for every flow (flow-loose.js): never an answer */ }
    else if (state.paused) { /* paused: no other command applies */ }
    else if (planPress && AP.waits(state) && !state.approvedPlan) { // the plan page's Auto / Implement button (flow-said page): the owner's own press is the plan ok and the mode
      out.push(M.set(state, planPress));
      receipt(dir, planPress + ' mode (the plan page press)');
      kept(state, 'mode');
      approve();
    }
    else if (verb === 'auto' || verb === 'plan') { // the mode, only before the plan ok (flow-mode.js)
      if (state.approvals.plan || state.approvedPlan) out.push(M.late(state)); // a plan was approved once: a replan (approvals.plan false again) is no new start
      else { out.push(M.set(state, verb)); receipt(dir, verb + ' mode'); kept(state, 'mode'); }
      if (served) out.push(pageAnswers());
    }
    else if (served) out.push(pageAnswers()); // a typed ok: the saved answers, no mode
    else if (verb === 'ok') approve();
    else if (verb === 'type') {
      if (!L.isType(cmd[2])) out.push('Unknown type "' + cmd[2] + '". Types: ' + Object.keys(L.TYPES).join(', ') + '.');
      else {
        state.type = cmd[2]; state.phases = L.TYPES[cmd[2]]; state.phase = state.phases[0]; state.approvals = { plan: false, explain: false }; state.asked = false;
        S.drop(dir); IND.drop(dir); S.sync(dir, state, true); receipt(dir, 'a change of type to ' + cmd[2]); out.push('Type changed to ' + cmd[2] + '. Restart from ' + L.LABEL[state.phase] + '.');
      }
    } else if (verb === 'unlock') {
      const t = L.currentTask(state);
      if (t) { t.locked = false; receipt(dir, 'unlocking the tests of ' + t.id); out.push('The user unlocked the tests of ' + t.id + ' for one fix. Fix the wrong test only; it locks again on the next ' + STATE_CLI + ' red.'); }
    } else if (verb === 'add') {
      const t = L.currentTask(state);
      if (t) for (const file of cmd.files || [cmd[2]]) {
        const kept = L.needAdd(state).includes(file); // read before the add: a file in a task is no longer waiting
        if (!(t.files || []).includes(file)) t.files = (t.files || []).concat(file);
        if (kept) { // a kept file: the result ok waits until it changed after this add
          state.needAdd = L.needAdd(state).filter((x) => x !== file);
          state.toFinish = L.toFinish(state).filter((x) => x.file !== file).concat({ file, at: new Date().toISOString() });
        }
        receipt(dir, 'adding ' + file + ' to task ' + t.id);
        out.push('The user added ' + file + ' to task ' + t.id + '.');
      }
      if (t && L.needAdd(state).length) out.push('Still to add before the ok: ' + L.addLines(state).join(' · ') + ' (or /flow drop <file>).');
    } else if (verb === 'drop') {
      if (!L.needAdd(state).includes(cmd[2]) && !L.toFinish(state).some((x) => x.file === cmd[2])) out.push(cmd[2] + ' is not waiting to be added or finished. Waiting: ' + (L.addLines(state).concat(L.toFinish(state).map((x) => x.file)).join(' · ') || 'nothing') + '.');
      else { state.needAdd = L.needAdd(state).filter((x) => x !== cmd[2]); state.toFinish = L.toFinish(state).filter((x) => x.file !== cmd[2]); receipt(dir, 'dropping ' + cmd[2] + ' from the files to add'); out.push('The user dropped ' + cmd[2] + ': it stays out of this flow. Name it on the result page as not done.'); }
    } else if (plainOk && !answerOnly && L.stopWaiting(state, true)) { // a bare ok is the approval of the STOP, never the answer to a question that waits beside it (the user's own ok: auto mode too)
      approve(); okUsed = true;
      if (asked && state.needYou) out.push('Still open for the user: "' + asked + '". The ok approved the stop; it did not answer this.');
    } else if (plainOk && !answerOnly && L.waiting(state, true) && !asked) approve();
    else if (plainOk && !L.waiting(state, true) && !state.paused) out.push('Nothing was approved: nothing waits for approval right now (phase: ' + state.phase + '). Take the message as it is.');
    else if (prompt && RP.fromUser(prompt) && !plainOk && !state.paused && state.phase === 'explain' && !state.approvals.explain && !kitOk && !sealOk && !scopeOk && !depthOk && !report && !compact) T.add(dir, { k: 'reopen' }); // words, not an ok, at the explain stop: the user found something (an escape)
    // Words at the plan stop that are not its ok, a command or an answer: a change asked there (the record's comfort part).
    if (prompt && RP.fromUser(prompt) && !plainOk && !cmd && !approveNamed && !answerOnly && !asked && !state.paused && (state.phase === 'plan' || RP.ready(state)) && !state.approvals.plan && !kitOk && !sealOk && !scopeOk && !depthOk && !report && !compact) T.add(dir, { k: 'ask', page: 'plan' });
    // The page's last part " · Unclear: <text>" (its "What was unclear" box; build-page.js refuses "·" and "unclear:" in labels and
    // titles) is never an answer: cut at its LAST occurrence.
    // A comment's text (heard, above) is the questions page's answer only; a typed comment approves nothing.
    // Only the answer button's comment: in the cloud frame (page set) the press itself, in a wake envelope one ending with its Mode line.
    const asAnswers = !!heard && heard.via === 'comment' && (heard.page === undefined ? !!M.fromAnswer(heard.text) : pressed);
    const page = prompt || (asAnswers ? heard.text : '');
    let cut = null;
    for (const m of page.matchAll(/(?:^|\s+·\s+)Unclear:\s*/g)) if (/\S/.test(page.slice(m.index + m[0].length))) cut = m;
    const unclear = cut ? [cut[0], page.slice(cut.index + cut[0].length)] : null;
    const said = cut ? page.slice(0, cut.index).trim() : page;
    const stopAnswers = asText && !served && !approveNamed && !kitOk && !sealOk && !scopeOk && !depthOk && !report && !compact && said && !state.paused && state.phase === 'questions' && state.asked && !state.answered;
    const justAsking = stopAnswers && !asAnswers && plainQuestion(dir, said);
    if (justAsking) out.push('[flow] The user\'s message is a question, not the answers: answer it in words; the questions page still waits.');
    const answers = stopAnswers && !justAsking;
    // One reply to the questions page is one round of the interview: a fix to the read-back is a change asked; its unclear note is kept.
    if (answers) T.add(dir, { k: 'interview', fix: /Read-back:\s*fix\b/i.test(said), unclear: unclear ? unclear[1].replace(/\s+/g, ' ').trim().slice(0, T.WORDS_MAX) : null });
    if (unclear && asText && !report && !state.paused && state.phase === 'questions' && state.asked) out.push('[flow] The user said what was unclear on the interview page: ' + unclear[1].replace(/\s+/g, ' ').trim().slice(0, 400).replace(/[\s.]+$/, '') + '. Write it to .flow/DECISIONS.md under "Interview feedback", and fix the page before asking again.');
    // "your picks" (also "... · your picks for the rest"): the agent's pick answers each open question. Only in a part of the copied line
    // without a colon: the "label: value" parts hold the agent's own labels and option titles (build-page.js refuses the phrase there too).
    const picks = answers && said.split(/\s+·\s+/).some((p) => !p.includes(':') && /\byour\s+picks\b/i.test(p));
    // The read-back has no pick: "your picks" never answers it.
    // A "<label>: NOT ANSWERED" part inside the Unclear text (a label that held " · Unclear:") still leaves that question open.
    const open = (re) => re.test(said) || (!!unclear && /:\s*NOT ANSWERED/.test(unclear[1]) && re.test(unclear[1]));
    if (answers && (!picks || open(/Read-back:\s*NOT ANSWERED/)) && open(/NOT ANSWERED/)) out.push('Some questions are NOT ANSWERED. Nothing is picked for the user: ask those again (a new page, STATE asked) and wait.');
    else if (answers) { state.answered = true; receipt(dir, 'the answers to the questions page'); kept(state, 'answers'); const to = M.fromAnswer(said); const voided = !!to && !pressed && M.agentWrote(dir); /* a pasted line can carry the agent's text; a press is the owner's click on the button that names the mode */ if (voided) out.push('[flow] The mode in the answer was ignored: .flow/questions.json (written by the agent) holds a "Mode: auto/plan" text, so the pick cannot be told from it. Say so in one line and ask the user to type flow auto or flow plan.'); else if (to) { out.push(M.set(state, to)); receipt(dir, to + ' mode'); kept(state, 'mode'); } out.push((picks ? 'The user took your picks: write the pick of every question they did not answer (pick and pickWhy of .flow/questions.json), each other answer' : 'The user answered the questions. Write each answer') + ', and the confirmed read-back lines word for word, to .flow/DECISIONS.md, then run: ' + STATE_CLI + ' next'); }
    else if (asked && asText && !okUsed && !approveNamed && !sealOk && !scopeOk && !depthOk && !report && !compact && prompt && !state.paused) {
      receipt(dir, 'an answer to "' + String(asked).slice(0, 40) + '"'); out.push('You had asked the user: "' + asked + '". This message is their answer.');
      state.needYou = null; state.needBy = null; state.needKind = null; state.redNoted = false;
    }
    L.writeState(dir, state);
    if (state.issue && mark() !== before) IS.write(dir, state);
    { const ln = IS.lastLine(dir); if (ln) out.push(ln); } // answers, an approval, a stop: the issue hears it
    if (sendAfter && !RPT.start(['--last', dir, state.report.file])) out.push('The flow report sender could not be started: nothing was sent. Retry: ' + STATE_CLI + ' report send');
  }

  const phase = []; // the flow's phase text (priority PHASE)
  if (L.isOn(state)) {
    const stop = L.stopWaiting(state); const wait = stop && state.needYou
      ? '2 things wait:\n1. Question: "' + state.needYou + '" — answer it in words.\n2. Stop: ' + stop.replace(/\.? Reply \/flow ok, or say .*$/, '') + ' — `ok` approves the ' + (state.phase === 'plan' || RP.ready(state) ? 'plan' : 'result') + ', it does not answer the question; to change the ' + (state.phase === 'plan' || RP.ready(state) ? 'plan' : 'result') + ', say what.'
      : L.waiting(state);
    const good = stop ? C.line(dir, state) : null; // a stop where the work is saved: a good moment to type /compact (flow-compact.js)
    phase.push(
      '[flow] Task: ' + state.task + ' (type: ' + state.type + ')',
      'Start your reply with this step list (your task list), one step per line, then ONE short line on what you do next:',
      L.stepList(state).split('\n').map((l) => '- ' + l).join('\n'),
      wait ? 'NEED YOU: ' + wait + '\nEnd your reply with: 🔴 Need you: <that, in under 12 words>. Do not continue past this point.' + (good ? '\n' + good : '') : 'Nothing waits for the user. Keep going alone; do not ask for permission.' + (L.autoStop(state) ? '\n' + L.autoStop(state) : ''),
      'Commands: STATE = ' + STATE_CLI + ' · PAGE = ' + PAGE_CLI + ' (run from the repo root).',
      'Rules: follow the flow skill. Change phase only by STATE next. Stay in the task files. Decisions go to .flow/DECISIONS.md, other ideas to .flow/LATER.md.'
    );
    // Words mid-work (4 words or more; no approval, command or ok-word) may change the task: replan in place (flow-replan.js). A harness
    // notice (a background task done, a helper's hand-back) is not the user's words (RP.fromUser).
    if (RP.PHASES.includes(state.phase) && state.approvedPlan && RP.fromUser(typed) && !plainOk && !cmd && !named && !report && !compact && !kitOk && !sealOk && !scopeOk && !depthOk && typed.split(/\s+/).length >= 4) { phase.push('[flow] The user wrote during the work. If it changes the task: update the plan in place ' + (require('./flow-loose').loose() ? '(STATE replan --start, edit plan.json and tasks.json, PAGE plan, STATE replan) and show the page at once for one /flow ok, with no checker rounds before it' : '(STATE replan --start, edit plan.json and tasks.json, critic, STATE replan) and ask for one /flow ok, or the supervisor\'s ok for these words (STATE replan --supervisor)') + '. Never start a new flow for it.'); const no = require('./flow-supervisor').keep(dir, state, typed, input); if (no) phase.push(no); } // kept: the message a supervisor's replan may answer
  } else if (!state || (!state.active && !state.corrupt)) {
    if (forced) phase.push('[flow] The user typed /flow. You MUST start the flow for this task: load the flow skill, pick the type (feature, bug, refactor, research), then run: ' + STATE_CLI + ' tier <files> <risk yes|no> <clear yes|no> [steps], say its task tier and reason in one line, then run: ' + STATE_CLI + ' start <type> "<task in one line>" --tier <N> --why "<reason>"');
    else phase.push('[flow] No flow is open. If this message is a task that needs planning (a feature, a change across files, a risky fix, a design or research task), start the flow by yourself: load the flow skill, then run: ' + STATE_CLI + ' start <type> "<task in one line>" --tier N with type feature, bug, refactor or research. Say the type in your first line. A quick question or a one-file tweak: just do it, no flow.');
  }
  if (homeRepo) phase.unshift('[flow] Project: ' + name + ' (' + dir + '). Its .flow/ is there; STATE and PAGE below already point at it. Other project: STATE use <name>.');
  // Answers that name no flow line of their own still say which flow they are about (the receipt line does).
  return tagged(got.concat(out), ANSWER).concat(tagged(alarms.concat(ADHD), ALARM), tagged([phase.join('\n')], PHASE));
}

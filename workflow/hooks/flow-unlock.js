'use strict';
// STATE unlock <test file>: a locked test that is itself wrong opens for ONE fix, with no call to the user, when a fresh agent signed
// the exact new text in .flow/UNLOCK-<task id>.md, written with the Write tool (review.md, "Unlock a test"):
//   Reviewer: codebase-owner / Model: <model> / I did not write this. / Reviewed: tests <sha256 of the locked test as it is now>
//   Test: <path> / New text sha256: <sha256 of the test's full text after the fix> / Why: <what is wrong; the fix does not weaken it>
// Checked: strong mode, and the signer is neither the main agent nor an agent that wrote code or tests in this flow
// (guards/independence.js signer); a role whose reviews: covers tests; the test is locked, of a task of the plan, sealed at its red
// run and never unlocked before; the phase is tests, build, verify or simplify with an approved plan and no open replan; every seal
// holds. Any doubt refuses. Then state.unlocks holds { test, task, by, at, sha, why } and the timeline an `unlock` event, and:
//  - flow-guard lets a Write, Edit or MultiEdit of that test through only when the text the call leaves (computed from the tool input
//    before the call) has exactly the signed sha256, and only while neither the file nor its seal holds that text yet. A shell write
//    stays blocked: its text cannot be known beforehand.
//  - flow-seal takes the signed text into the test's seal once the file holds it: no SEAL BROKEN, no "seal ok". Any other text is a
//    broken seal as before (an Edit the tool applied differently included). The task stays locked.
// The user's /flow unlock (flow-turn.js) keeps working beside this.
const fs = require('fs');
const L = require('./flow-lib'); const S = require('./flow-seal'); const T = require('./flow-timeline'); const RP = require('./flow-replan');

const PHASES = ['tests', 'build', 'verify', 'simplify'];
const CLASS = 'tests'; // the class the signer's role reviews (team/roles: codebase-owner)
const MIN_WHY = 10; const MAX_WHY = 300;
const recordOf = (id) => '.flow/UNLOCK-' + id + '.md';
const same = (a, b) => L.lower(a) === L.lower(b);
/** A task's test seal: { file: { s, m, h } }. */
const sealOf = (dir, id) => ((L.readJson(S.sealPath(dir), {}) || {}).tests || {})[id] || {};
const fileSha = (abs) => { try { return S.sha(fs.readFileSync(abs)); } catch (e) { return null; } };
/** The one value of a body line ("Test: x"), or null when it is missing or there twice. */
function line(text, name) {
  const all = String(text).split(/\r?\n/).filter((l) => l.startsWith(name + ':'));
  return all.length === 1 ? all[0].slice(name.length + 1).trim() : null;
}

/** STATE unlock: { text } after recording the unlock, or { error }. Changes `state` in place; the caller saves. */
function unlock(dir, state, args, name) {
  if (!PHASES.includes(state.phase)) return { error: 'unlock is for the tests, build, verify and simplify phases, with an approved plan (now: ' + state.phase + ').' };
  if (RP.waiting(state)) return { error: 'a replan is open, so the plan is not approved: no unlock until the changed plan is approved or the replan cancelled.' };
  if (!(state.approvals && state.approvals.plan)) return { error: 'unlock needs a plan the user approved; this flow has none (' + state.type + ').' };
  const rel = L.norm(String(args[0] || '').trim()).replace(/^(\.\/)+/, '');
  if (!rel || args.length !== 1) return { error: 'usage: unlock <test file>: one locked test file, by its path in the project.' };
  const task = (state.tasks || []).find((t) => L.matchAny(t.tests, rel));
  if (!task) return { error: rel + ' is no test of any task of the plan: only a locked test of the plan opens this way.' };
  if (!task.locked) return { error: rel + ' is not locked (task ' + task.id + ' has not run red, or its tests are open already): no unlock needed.' };
  const sealed = sealOf(dir, task.id); const key = Object.keys(sealed).find((f) => same(f, rel));
  if (!key) return { error: rel + ' is not among the test files of ' + task.id + ' sealed at its red run: only a sealed test opens this way.' };
  if ((state.unlocks || []).some((u) => same(u.test, key))) return { error: key + ' was already unlocked once in this flow: a test opens one time only. Fix the code, or note it in .flow/LATER.md.' };
  const broken = S.check(dir, state); if (broken.length) return { error: S.loudLine(name, broken) + ' No unlock until every seal holds.' };
  const rec = recordOf(task.id); let text;
  try { text = fs.readFileSync(dir + '/' + rec, 'utf8'); } catch (e) { return { error: rec + ' is missing: a fresh agent that wrote none of the code reads the test and the code, and writes it with the Write tool (review.md, "Unlock a test").' }; }
  const IND = L.guard('independence'); const sigs = IND.headers(text);
  if (sigs.length !== 1) return { error: rec + ' needs exactly one signed header at its top ("Reviewer: codebase-owner", "Model: <model>", "I did not write this.", "Reviewed: tests <sha256 of the test now>"); it has ' + sigs.length + '.' };
  const [, role, , cls, h] = sigs[0]; const rv = IND.roleReviews(dir, role);
  if (cls !== CLASS) return { error: rec + ': the header signs for "' + cls + '"; an unlock signs for "' + CLASS + '" (Reviewed: tests <sha256 of the test now>).' };
  if (!rv || !rv.includes(CLASS)) return { error: rec + ': role ' + role + ' does not review tests' + (rv ? ' (its reviews: list is [' + rv.join(', ') + '])' : ' (no such team role)') + '. A fresh codebase-owner signs an unlock.' };
  if (h !== sealed[key].h) return { error: rec + ': the signature is stale: it signed another text of ' + key + ' than the text locked now (' + sealed[key].h.slice(0, 12) + '). The signer reads the test as it is and signs its sha256.' };
  const test = line(text, 'Test'); const sha = line(text, 'New text sha256'); const why = (line(text, 'Why') || '').replace(/\s+/g, ' ');
  if (!test || !same(L.norm(test).replace(/^(\.\/)+/, ''), key)) return { error: rec + ': its one "Test:" line must name ' + key + (test ? ', not ' + test : '') + '.' };
  if (!sha || !/^[0-9a-f]{64}$/.test(sha)) return { error: rec + ': its one "New text sha256:" line must hold the 64-character sha256 of the test\'s full text after the fix.' };
  if (sha === sealed[key].h) return { error: rec + ': the signed new text is the same as the locked text: an unlock that changes nothing.' };
  if (why.length < MIN_WHY || why.length > MAX_WHY) return { error: rec + ': its one "Why:" line needs ' + MIN_WHY + ' to ' + MAX_WHY + ' characters: what is wrong with the test, and that the fix does not weaken what it proves.' };
  const by = IND.signer(dir, rec); if (!by.ok) return { error: by.why };
  state.unlocks = (state.unlocks || []).concat({ test: key, task: task.id, by: by.who, at: new Date().toISOString(), sha, why });
  T.add(dir, { k: 'unlock', test: key, task: task.id });
  return { text: key + ' is open for one fix, signed by agent ' + by.who + ': write exactly the signed text (sha256 ' + sha.slice(0, 12) + ') with the Write or Edit tool. Any other text is blocked; once the file holds it, the test is sealed again and stays locked. The result page lists this unlock (explain.json "unlocks").' };
}
/** flow-guard: may this Write, Edit or MultiEdit of a locked test go through? true; or why not (a block text), or '' with no unlock. */
function allows(dir, state, rel, tool, ti, abs) {
  const u = (state.unlocks || []).find((x) => same(x.test, rel));
  if (!u || !PHASES.includes(state.phase) || RP.waiting(state)) return '';
  if (!['Write', 'Edit', 'MultiEdit'].includes(tool)) return rel + ' is unlocked for one fix, written with the Write or Edit tool only (a shell write\'s text cannot be checked beforehand).';
  const sealed = sealOf(dir, u.task)[u.test];
  if (!sealed || sealed.h === u.sha || fileSha(abs) === u.sha) return rel + ' already holds the fix signed in ' + recordOf(u.task) + ': it is locked again, and a test opens one time only.';
  const IND = L.guard('independence'); let text = null;
  if (tool === 'Write') text = typeof (ti || {}).content === 'string' ? ti.content : null;
  else {
    try { text = fs.readFileSync(abs, 'utf8'); } catch (e) { text = null; }
    for (const e of tool === 'Edit' ? [ti] : Array.isArray((ti || {}).edits) ? ti.edits : [null]) { text = IND.applyEdit(text, e); if (text === null) break; }
  }
  if (text !== null && S.sha(Buffer.from(text, 'utf8')) === u.sha) return true;
  return rel + ' is unlocked for one fix: only the exact text signed in ' + recordOf(u.task) + ' (sha256 ' + u.sha.slice(0, 12) + ') may be written, and this write leaves another text. Write the full signed text with the Write tool.';
}
/** The unlocks for STATE status: one line each. */
function lines(state) {
  const x = state.unlocks || [];
  return 'Tests fixed after they were locked (signed unlocks):\n' + (x.length ? x.map((u) => '- ' + u.test + ' (' + u.task + ', signed by agent ' + u.by + '): ' + u.why).join('\n') : '- none');
}
module.exports = { unlock, allows, lines, recordOf, PHASES };

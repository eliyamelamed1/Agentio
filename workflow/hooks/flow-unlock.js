'use strict';
// STATE unlock <test file>: a locked test that is itself wrong opens for ONE fix, with no call to the user, when the supervisor (the
// kit's codebase-owner role, flow-supervisor.js) signed the exact new text in .flow/UNLOCK-<task id>.md, written with the Write tool
// (its role file, "Supervisor"):
//   Reviewer: codebase-owner / Model: <model> / I did not write this. / Reviewed: tests <sha256 of the locked test as it is now>
//   Test: <path> / Verdict: open | refuse / New text sha256: <sha256 of the test's full text after the fix> / Why: <what is wrong;
//   the fix does not weaken it> / Lines: then every removed line as "- <line>" and every added line as "+ <line>"
// Checked: strong mode, and the signer's agent type is codebase-owner, the role as the kit installed it, neither the main agent nor an
// agent that wrote code or tests in this flow (guards/independence.js signer); one verdict per test, a refusal final; the test is
// locked, of a task of the plan, sealed at its red run and never unlocked before; the phase is tests, build, verify or simplify with an
// approved plan and no open replan; every seal holds. Any doubt refuses. Then state.unlocks holds { test, task, by, at, sha, why, lines }
// and the timeline an `unlock` event, and:
//  - flow-guard lets a Write, Edit or MultiEdit of that test through only when the text the call leaves (computed from the tool input
//    before the call) has exactly the signed sha256 and the record's -/+ lines are its real changed lines, and only while neither the
//    file nor its seal holds that text yet. A shell write stays blocked: its text cannot be known beforehand.
//  - flow-seal takes the signed text into the test's seal once the file holds it: no SEAL BROKEN, no "seal ok". Any other text is a
//    broken seal as before (an Edit the tool applied differently included). The task stays locked.
// The user's /flow unlock (flow-turn.js) keeps working beside this.
// ON unless the owner sets "flow": { "agentUnlock": false } or "flow": { "supervisor": false } in agentio.config.json (the guard locks
// that file to the agent). Off is the behaviour before T4: STATE unlock refuses, the guard's block names only the user's /flow unlock,
// a recorded unlock opens nothing. On, a fix may not have fewer test(/it( calls or fewer assert/expect calls than the locked text, and the result page shows each
// unlock's changed lines (the locked text is kept in the state home at STATE unlock: unlock-<its sha256>.txt).
const fs = require('fs');
const L = require('./flow-lib'); const S = require('./flow-seal'); const T = require('./flow-timeline'); const RP = require('./flow-replan'); const SUP = require('./flow-supervisor');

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

/** The supervisor's unlock is on unless the owner set flow.agentUnlock or flow.supervisor to false (the project's or its home's config). */
const on = (dir) => L.setting(dir, 'flow.agentUnlock') !== false && SUP.on(dir);
const OFF = 'the supervisor\'s unlock is switched off: only the user\'s /flow unlock opens a locked test';
/** The owner's keys that are false now, as the refusal names them: flow.supervisor, flow.agentUnlock, or both. */
function offKeys(dir) {
  const off = ['supervisor', 'agentUnlock'].filter((k) => L.setting(dir, 'flow.' + k) === false).map((k) => '"flow": { "' + k + '": false }');
  return off.join(' and ') + (off.length > 1 ? ' are' : ' is') + ' set';
}
/** What the guard's block on a locked test adds: the signed unlock only when it is on. */
function hint(dir, id, cli, rel) {
  return on(dir) ? ', or let the supervisor (the codebase-owner role, spawned fresh, that wrote none of the code) sign the fix in ' + recordOf(id) + ' (its role file, "Supervisor"), then run: ' + cli + ' unlock ' + rel : '. Only the user\'s /flow unlock opens it (' + OFF.split(': ')[0] + '); meanwhile go on: put the corrected test in a new test file and note the wrong one in .flow/LATER.md.';
}
/** test(/it( calls and assert/expect calls in a test's text, counted by pattern on the text with its comments and string literals taken
 *  out (flow-script.js codeOnly; # comments for Python, Ruby and shell tests), so `// assert` or 'assert' in a string counts nothing. */
const counts = (t, rel) => { const c = require('./flow-script').codeOnly(t, false, /\.(py|rb|sh|bash|pl|r)$/i.test(String(rel || ''))); return [(c.match(/\b(?:test|it)(?:\.\w+)?\s*\(/g) || []).length, (c.match(/\b(?:assert|expect)\b/g) || []).length]; };
const oldFile = (h) => L.stateHome() + '/unlock-' + h + '.txt';
/** STATE unlock: { text } after recording the unlock, or { error }. Changes `state` in place; the caller saves. */
function unlock(dir, state, args, name) {
  if (!on(dir)) return { error: OFF + ' (' + offKeys(dir) + ' in agentio.config.json; the owner switches it on again by removing that or setting it to true).' };
  if (!PHASES.includes(state.phase)) return { error: 'unlock is for the tests, build, verify and simplify phases, with an approved plan (now: ' + state.phase + ').' };
  if (RP.waiting(state)) return { error: 'a replan is open, so the plan is not approved: no unlock until the changed plan is approved or the replan cancelled.' };
  if (!(state.approvals && state.approvals.plan)) return { error: 'unlock needs a plan the user approved; this flow has none (' + state.type + ').' };
  const rel = L.norm(String(args[0] || '').trim()).replace(/^(\.\/)+/, '');
  if (!rel || args.length !== 1) return { error: 'usage: unlock <test file>: one locked test file, by its path in the project.' };
  const owners = (state.tasks || []).filter((t) => L.matchAny(t.tests, rel)); const task = owners.find((t) => t.locked) || owners[0]; // two tasks list it: the one that locked it, as the guard reads it
  if (!task) return { error: rel + ' is no test of any task of the plan: only a locked test of the plan opens this way.' };
  if (!task.locked) return { error: rel + ' is not locked (task ' + task.id + ' has not run red, or its tests are open already): no unlock needed.' };
  const sealed = sealOf(dir, task.id); const key = Object.keys(sealed).find((f) => same(f, rel));
  if (!key) return { error: rel + ' is not among the test files of ' + task.id + ' sealed at its red run: only a sealed test opens this way.' };
  if ((state.unlocks || []).some((u) => same(u.test, key))) return { error: key + ' was already unlocked once in this flow: a test opens one time only. Fix the code, or note it in .flow/LATER.md.' };
  const broken = S.check(dir, state); if (broken.length) return { error: S.loudLine(name, broken) + ' No unlock until every seal holds.' };
  const rec = recordOf(task.id); let text;
  try { text = fs.readFileSync(dir + '/' + rec, 'utf8'); } catch (e) { return { error: rec + ' is missing: the supervisor (the codebase-owner role, spawned fresh, that wrote none of the code) reads the test and the code, and writes it with the Write tool (its role file, "Supervisor").' }; }
  const IND = L.guard('independence'); const sigs = IND.headers(text);
  if (sigs.length !== 1) return { error: rec + ' needs exactly one signed header at its top ("Reviewer: codebase-owner", "Model: <model>", "I did not write this.", "Reviewed: tests <sha256 of the test now>"); it has ' + sigs.length + '.' };
  const [, role, , cls, h] = sigs[0]; const rv = IND.roleReviews(dir, role);
  if (cls !== CLASS) return { error: rec + ': the header signs for "' + cls + '"; an unlock signs for "' + CLASS + '" (Reviewed: tests <sha256 of the test now>).' };
  if (!rv || !rv.includes(CLASS)) return { error: rec + ': role ' + role + ' does not review tests' + (rv ? ' (its reviews: list is [' + rv.join(', ') + '])' : ' (no such team role)') + '. The supervisor (codebase-owner) signs an unlock.' };
  if (h !== sealed[key].h) return { error: rec + ': the signature is stale: it signed another text of ' + key + ' than the text locked now (' + sealed[key].h.slice(0, 12) + '). The signer reads the test as it is and signs its sha256.' };
  const test = line(text, 'Test'); const sha = line(text, 'New text sha256'); const why = (line(text, 'Why') || '').replace(/\s+/g, ' '); const verdict = (line(text, 'Verdict') || '').toLowerCase();
  if (!test || !same(L.norm(test).replace(/^(\.\/)+/, ''), key)) return { error: rec + ': its one "Test:" line must name ' + key + (test ? ', not ' + test : '') + '.' };
  if (!['open', 'refuse'].includes(verdict)) return { error: rec + ': its one "Verdict:" line is "open" (the fix is right) or "refuse" (it is not).' };
  if (verdict === 'refuse') { const by = IND.signer(dir, rec); return { error: by.ok ? 'the supervisor refused to open ' + key + ': ' + why + ' A refusal is final: fix the code, or the user\'s /flow unlock.' : by.why }; }
  const want = SUP.linesOf(text); if (!want) return { error: rec + ': a "Lines:" block must list the fix\'s exact changed lines, each removed line as "- <line>" and each added one as "+ <line>".' };
  if (!sha || !/^[0-9a-f]{64}$/.test(sha)) return { error: rec + ': its one "New text sha256:" line must hold the 64-character sha256 of the test\'s full text after the fix.' };
  if (sha === sealed[key].h) return { error: rec + ': the signed new text is the same as the locked text: an unlock that changes nothing.' };
  if (why.length < MIN_WHY || why.length > MAX_WHY) return { error: rec + ': its one "Why:" line needs ' + MIN_WHY + ' to ' + MAX_WHY + ' characters: what is wrong with the test, and that the fix does not weaken what it proves.' };
  const by = IND.signer(dir, rec); if (!by.ok) return { error: by.why };
  const one = SUP.once(dir, 'unlock', L.lower(key), key); if (one) return { error: one };
  // The locked text, kept out of the repo for the result page's changed lines (by its own sha256: a changed copy is never shown).
  try { const old = fs.readFileSync(dir + '/' + key); if (S.sha(old) === sealed[key].h) { fs.mkdirSync(L.stateHome(), { recursive: true }); fs.writeFileSync(oldFile(sealed[key].h), old); } } catch (e) { /* the page then reads git */ }
  state.unlocks = (state.unlocks || []).concat({ test: key, task: task.id, by: by.who, at: new Date().toISOString(), sha, why, from: sealed[key].h, lines: want });
  T.add(dir, { k: 'unlock', test: key, task: task.id });
  return { text: key + ' is open for one fix, signed by agent ' + by.who + ': write exactly the signed text (sha256 ' + sha.slice(0, 12) + ') with the Write or Edit tool. Any other text is blocked; once the file holds it, the test is sealed again and stays locked. The result page lists this unlock (explain.json "unlocks").' };
}
/** flow-guard: may this Write, Edit or MultiEdit of a locked test go through? true; or why not (a block text), or '' with no unlock. */
function allows(dir, state, rel, tool, ti, abs) {
  const u = (state.unlocks || []).find((x) => same(x.test, rel) && !x.loose); // a loose-way fix (flow-loose-guard.js) opens nothing here
  if (!u || !on(dir) || !PHASES.includes(state.phase) || RP.waiting(state)) return '';
  if (!['Write', 'Edit', 'MultiEdit'].includes(tool)) return rel + ' is unlocked for one fix, written with the Write or Edit tool only (a shell write\'s text cannot be checked beforehand).';
  const sealed = sealOf(dir, u.task)[u.test];
  if (!sealed || sealed.h === u.sha || fileSha(abs) === u.sha) return rel + ' already holds the fix signed in ' + recordOf(u.task) + ': it is locked again, and a test opens one time only.';
  const IND = L.guard('independence'); let text = null;
  if (tool === 'Write') text = typeof (ti || {}).content === 'string' ? ti.content : null;
  else {
    try { text = fs.readFileSync(abs, 'utf8'); } catch (e) { text = null; }
    for (const e of tool === 'Edit' ? [ti] : Array.isArray((ti || {}).edits) ? ti.edits : [null]) { text = IND.applyEdit(text, e); if (text === null) break; }
  }
  if (text !== null && S.sha(Buffer.from(text, 'utf8')) === u.sha) {
    let was = ''; try { was = fs.readFileSync(abs, 'utf8'); } catch (e) { /* none */ }
    const [a, b] = [counts(was, rel), counts(text, rel)];
    if (b[0] < a[0] || b[1] < a[1]) return rel + ': the fix removes a test or a check: only the user can allow that (' + a[0] + ' tests and ' + a[1] + ' checks locked, ' + b[0] + ' and ' + b[1] + ' after the fix).';
    return SUP.sameLines(u.lines, SUP.diffLines(was, text)) || rel + ': the "Lines:" of ' + recordOf(u.task) + ' are not the lines this fix really changes, so the supervisor did not approve this change: only the user\'s /flow unlock opens it now.';
  }
  return rel + ' is unlocked for one fix: only the exact text signed in ' + recordOf(u.task) + ' (sha256 ' + u.sha.slice(0, 12) + ') may be written, and this write leaves another text. Write the full signed text with the Write tool.';
}
/** The unlocks for STATE status: one line each. */
function lines(state) {
  const x = state.unlocks || [];
  return 'Tests fixed after they were locked (signed unlocks):\n' + (x.length ? x.map((u) => '- ' + u.test + ' (' + u.task + ', ' + (u.loose ? 'fixed by me in the loose way' : 'signed by agent ' + u.by) + '): ' + u.why).join('\n') : '- none');
}
/** The changed lines of an unlock, for the result page: { removed, added, lines: ['- old', '+ new', ...at most MAX_LINES] }, or
 *  { note } when a text cannot be read. The locked text: the copy kept at STATE unlock (checked by its sha256), else HEAD's blob. */
const MAX_LINES = 20;
function change(dir, u) {
  let old = null; try { const b = fs.readFileSync(oldFile(u.from)); if (u.from && S.sha(b) === u.from) old = b.toString('utf8'); } catch (e) { /* none kept */ }
  if (old === null) { const g = require('./flow-tree').git(dir, ['cat-file', 'blob', 'HEAD:./' + u.test]); if (g.status === 0) old = g.stdout; }
  let now = null; try { now = fs.readFileSync(dir + '/' + u.test, 'utf8'); } catch (e) { now = null; }
  if (old === null || now === null) return { note: 'the changed lines could not be read (' + (old === null ? 'no locked text kept' : 'the test is gone') + ')' };
  const a = old.split(/\r?\n/); const b = now.split(/\r?\n/);
  if (a.length * b.length > 4e6) return { note: 'the test is too long to compare here: see git diff' };
  const out = L.guard('independence').lineDiff(a, b); // longest common lines, the one diff the supervisor's checks use too
  const added = out.filter((l) => l[0] === '+').length; const removed = out.length - added;
  return { removed, added, lines: out.slice(0, MAX_LINES), more: Math.max(0, out.length - MAX_LINES) };
}
module.exports = { unlock, allows, lines, recordOf, hint, on, change, counts, oldFile, PHASES };

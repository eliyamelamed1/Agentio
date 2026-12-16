#!/usr/bin/env node
'use strict';
// Builds the three pages the user sees: questions, plan, explain; and the repo overview.
//   node build-page.js <questions|plan|explain|overview> [--dir <project>] [--reply <word>]
// The plan and explain pages draw the modules of modules.json (modules-svg.js) with the boxes they touch marked, and write
// .flow/overview.html with them; `overview` alone builds only that page, by hand.
// --reply: what the page tells the user to answer (default "/flow ok"; the chat skill passes "ok").
// Reads .flow/<kind>.json, writes .flow/<kind>.html (one offline file). Exits 1 and lists every problem when
// a required part is missing or an item is too long to fit one screen. Length is checked by character and
// line limits, which stand in for "one desktop screen". On the plan and explain pages a text over its character
// cap is cut at the cap with "…" and recorded instead (fits, recordCuts); the questions page still refuses it.
const fs = require('fs');
const path = require('path');

// tasks: the plan page lists tickets as plain rows now (it used to draw one block each on a one-screen map), so 10 to 12 stay readable.
const LIM = { score: 100, unknown: 5, unknownLine: 90, decided: 30, decidedLine: 140, acceptance: 12, accItem: 300, accHow: 160, notVerified: 5, nvLine: 160, improve: 5, improveLine: 220, title: 100, map: 24, why: 260, how: 240, step: 90, steps: 3, end: 80, proofs: 4, proof: 130, check: 190, watches: 4, watch: 190, codeLines: 6, tail: 240, tasks: 12, changes: 7, questions: 5, card: 320, model: 40, does: 140, tests: 10, testLine: 180, short: 120, canBreak: 5, breakItem: 160, against: 3, againstLine: 200, who: 140, examplesMin: 3, examples: 6, example: 160, notDoing: 5, notLine: 140, agreed: 8, pagePara: 420, pageSpec: 160, pageBox: 30, pagePart: 40, pageRows: 4, pageRow: 9, pagePics: 3, pageAreas: 6, pageItems: 8, pageWhat: 160, question: 160, gives: 140, costs: 140, optWhy: 140, pickWhy: 120, qLabel: 40, optTitle: 60, qExample: 200, pros: 3, proLine: 90 };
const str = (v) => typeof v === 'string' && v.trim().length > 0;
/** Kit words the questions page never says to the user (they did not understand them): the one list, plus the project's own words
 *  (agentio.config.json "flow": { "plainWords": [..] }). Whole words, any case, a plural too; a word in capitals ("STATE", the
 *  command) counts only in capitals, so "the state of an order" stays plain. */
const KIT_WORDS = ['read-back', 'readback', 'guard', 'seal', 'replan', 'STATE', 'hook', 'kit', 'plan file', 'tasks.json', 'plan.json', 'locked test', 'red test', 'stop hook'];
function kitWord(text, extra) {
  if (typeof text !== 'string') return null;
  for (const w of KIT_WORDS.concat(extra || []).map((x) => String(x).trim()).filter(Boolean).sort((a, b) => b.length - a.length)) { // "stop hook" before "hook"
    const caps = w.length > 1 && w === w.toUpperCase() && /[A-Z]/.test(w);
    if (new RegExp('(?<![\\w-])' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ +/g, '\\s+') + '(?:s|es)?(?![\\w-])', caps ? '' : 'i').test(text)) return w;
  }
  return null;
}
/** The project's own plain-word list (flow.plainWords), read like the other flow.* lists. */
function plainWordsOf(dir) {
  const L = hooksModule('flow-lib.js');
  try { const v = L ? L.setting(dir, 'flow.plainWords') : ((JSON.parse(fs.readFileSync(path.join(dir, 'agentio.config.json'), 'utf8')) || {}).flow || {}).plainWords; return Array.isArray(v) ? v.filter(str) : []; } catch (e) { return []; }
}

/** A text over its length cap: with `cut` (a list; the command line passes one for the plan and explain pages) it is cut at the cap
 *  with "…" in the data the page shows, and listed in `cut`; the .json file keeps the full text. Without it (validate alone) it is
 *  refused as before. obj[key] is a string (missing or empty is the caller's check). Returns true when the text fits now. */
function fits(obj, key, max, where, cut) {
  const v = obj[key]; if (typeof v !== 'string' || v.length <= max) return true; if (!cut) return false;
  obj[key] = v.slice(0, max - 1).trimEnd() + '…'; cut.push({ where, max, was: v.length }); return true;
}
function checkItem(it, name, problems, opts) {
  const bad = (field, why) => problems.push(name + ': ' + field + ' ' + why); const cut = opts.cut;
  const text = (field, max) => { if (!str(it[field])) bad(field, 'is missing'); else if (!fits(it, field, max, name + ' ' + field, cut)) bad(field, 'is too long (' + it[field].length + ' characters, limit ' + max + ')'); };
  const list = (field, maxItems, maxLen, required, keep) => {
    const v = it[field];
    if (!Array.isArray(v) || (required && v.length === 0)) return bad(field, 'is missing');
    if (v.length > maxItems) bad(field, 'has ' + v.length + ' lines, limit ' + maxItems);
    else if (v.some((s, i) => !str(s) || !fits(v, i, maxLen, name + ' ' + field + ' line ' + (i + 1), keep ? null : cut))) bad(field, 'has an empty line or one over ' + maxLen + ' characters');
  };
  text('title', LIM.title); text('map', LIM.map); text('why', LIM.why); text('how', LIM.how); text('todayEnd', LIM.end); text('afterEnd', LIM.end);
  list('today', LIM.steps, LIM.step, true); list('after', LIM.steps, LIM.step, true); list('watch', LIM.watches, LIM.watch, false);
  if (it.proof !== undefined) list('proof', LIM.proofs, LIM.proof, false);
  const hasTest = Array.isArray(it.test) && it.test.length === 3 && it.test.every(str);
  if (it.test !== undefined && !hasTest) bad('test', 'must be [name, when, should]');
  if (it.check !== undefined && typeof it.check !== 'string') bad('check', 'must be text'); else if (!fits(it, 'check', LIM.check, name + ' check', cut)) bad('check', 'is too long (limit ' + LIM.check + ')');
  if (!hasTest && !(it.proof || []).length && !str(it.check)) bad('proof', 'is missing: give a test, a proof line or a hand check');
  if (it.code !== undefined && (!str(it.code) || it.code.split('\n').length > LIM.codeLines)) bad('code', 'is empty or over ' + LIM.codeLines + ' lines');
  if (it.tail !== undefined && (typeof it.tail === 'string' ? !fits(it, 'tail', LIM.tail, name + ' tail', cut) : String(it.tail).length > LIM.tail)) bad('tail', 'is too long (limit ' + LIM.tail + ')');
  for (const p of ['todayPic', 'afterPic', 'howPic']) if (it[p] !== undefined && (!Array.isArray(it[p]) || it[p].length > 9 || it[p].some((c) => c !== '→' && !(c && str(c.t) && c.t.length <= 60)))) bad(p, 'must be up to 9 entries: {"t": "text", "warn": true} or "→"');
  if (opts.files && !(Array.isArray(it.files) && it.files.length && it.files.every(str))) bad('files', 'is missing: list the files this item touches');
  else if (it.files !== undefined && !(Array.isArray(it.files) && it.files.every(str))) bad('files', 'must be a list of paths'); // research steps may have none
  // Shown on the plan page only; optional so an older plan still builds.
  if (it.model !== undefined && (!str(it.model) || !fits(it, 'model', LIM.model, name + ' model', cut))) bad('model', 'is too long or empty (limit ' + LIM.model + ' characters), e.g. "Sonnet · high"');
  if (it.estimate !== undefined && !(typeof it.estimate === 'number' && Number.isFinite(it.estimate) && it.estimate >= 1 && it.estimate <= 600)) bad('estimate', 'must be a number of minutes from 1 to 600'); // the planner's guess; the stats record keeps it against the actual time
  if (it.does !== undefined && (!str(it.does) || !fits(it, 'does', LIM.does, name + ' does', cut))) bad('does', 'is too long or empty (limit ' + LIM.does + ' characters)');
  if (it.tests !== undefined) list('tests', LIM.tests, LIM.testLine, false, true); // paths: never cut
  if (opts.mustCheck && !str(it.check)) bad('check', 'is missing: the summary needs one "check by hand" step for the user');
  if (opts.mustProof && !(it.proof || []).length) bad('proof', 'is missing: list what actually ran, with real numbers');
}

/** checkItem on `item` with defaults under it (the spec, the summary); a text cut to fit goes back into `item`, which the page shows. */
function checkWith(defaults, item, name, problems, opts) {
  const it = Object.assign({}, defaults, item); checkItem(it, name, problems, opts);
  for (const k of Object.keys(item)) item[k] = it[k];
}

const ID = /^[A-Za-z0-9_-]{1,20}$/;
const RESERVED = ['spec', 'sum', 'rev', 'rec', 'les'];
function ids(list, what, problems) {
  const seen = new Set();
  list.forEach((x, i) => {
    const id = x && x.id;
    if (!ID.test(String(id || ''))) problems.push(what + ' ' + (i + 1) + ': id must be letters, digits, - or _ (got ' + JSON.stringify(id) + ')');
    else if (RESERVED.includes(String(id).toLowerCase())) problems.push(what + ' ' + (i + 1) + ': id "' + id + '" is reserved');
    else if (seen.has(id)) problems.push(what + ' ' + (i + 1) + ': id "' + id + '" is used twice');
    seen.add(id);
  });
}
/** A plan that goes against a decision or the vision (spec.against, optional): up to 3 lines naming it and why. */
function checkAgainst(a, problems) {
  if (a === undefined) return;
  if (!Array.isArray(a) || a.some((x) => typeof x !== 'string' || !x.trim())) return problems.push('spec: against must be a list of lines "<decision or vision line>: why the plan goes against it"');
  if (a.length > LIM.against) problems.push('spec: against has ' + a.length + ' items, limit ' + LIM.against);
  a.forEach((x, i) => { if (x.length > LIM.againstLine) problems.push('spec: against item ' + (i + 1) + ' is too long (' + x.length + ' characters, limit ' + LIM.againstLine + ')'); });
}
/** What else the change can break (spec.canBreak): 1 to 5 lines "what could break → how we will notice", or the single line "nothing: <reason>". */
// "Nothing in X changes → test Y" is a normal item: only the colon form is the escape.
const NOTHING = /^nothing:/i; const ARROW = /^\s*(\S[\s\S]*?)\s*(?:→|->)\s*(\S[\s\S]*)$/;
function checkCanBreak(c, type, problems, cut) {
  if (c === undefined && type === 'research') return; // a research task changes no code: optional
  const how = 'spec: canBreak ';
  if (Array.isArray(c) && !c.length && type === 'research') return; // research: an empty list is the same as leaving it out
  if (Array.isArray(c) && !c.length) return problems.push(how + 'is empty: say what else the change can break and how we will notice, 1 to ' + LIM.canBreak + ' lines "what could break → how we will notice", or one line "nothing: <reason>"');
  if (!Array.isArray(c)) return problems.push(how + 'is missing: say what else the change can break and how we will notice, 1 to ' + LIM.canBreak + ' lines "what could break → how we will notice", or one line "nothing: <reason>"');
  if (c.length > LIM.canBreak) problems.push(how + 'has ' + c.length + ' items, limit ' + LIM.canBreak + '. Keep the worst ones');
  c.forEach((x, i) => {
    if (!str(x)) return problems.push(how + 'item ' + (i + 1) + ' is empty or not text');
    if (!fits(c, i, LIM.breakItem, 'spec canBreak item ' + (i + 1), cut)) return problems.push(how + 'item ' + (i + 1) + ' is too long (' + x.length + ' characters, limit ' + LIM.breakItem + ')');
    x = c[i];
    if (NOTHING.test(x.trim())) {
      if (!/^nothing:\s*\S/i.test(x.trim())) problems.push(how + 'item ' + (i + 1) + ': "nothing: <reason>" needs the reason after the colon');
      else if (c.length > 1) problems.push(how + 'item ' + (i + 1) + ': "nothing: <reason>" must stand alone, not next to real items');
    } else if (!ARROW.test(x)) problems.push(how + 'item ' + (i + 1) + (/^nothing\b/i.test(x.trim()) ? ': "nothing: <reason>" needs the colon and the reason' : ' must read "what could break → how we will notice" (needs the → and text on both sides)'));
  });
}
function checkShort(sh, problems, cut) {
  if (sh === undefined) return;
  if (!sh || typeof sh !== 'object') return problems.push('spec: short must be {"problem", "fix", "first"}');
  for (const k of ['problem', 'fix', 'first']) { if (!str(sh[k])) problems.push('spec: short.' + k + ' is missing'); else if (!fits(sh, k, LIM.short, 'spec short.' + k, cut)) problems.push('spec: short.' + k + ' is too long (' + sh[k].length + ' characters, limit ' + LIM.short + ')'); }
}
/** spec.page (optional): the short plan page's own words and pictures. Missing parts fall back to the spec (plan-page.js). */
const MARKS = ['+', '~', '-'];
function checkPic(p, where, problems) {
  const bad = (m) => problems.push('spec: page.' + where + ' ' + m);
  if (!p || typeof p !== 'object' || Array.isArray(p)) return bad('must be { "box", "rows": [[part, "→", part]], "outs": [[..]] }');
  if (p.box !== undefined && (!str(p.box) || p.box.length > LIM.pageBox)) bad('box must be a name of up to ' + LIM.pageBox + ' characters');
  const rowsOk = (rs, min) => Array.isArray(rs) && rs.length >= min && rs.length <= LIM.pageRows && rs.every((r) => Array.isArray(r) && r.length && r.length <= LIM.pageRow &&
    r.every((x) => (str(x) && x.length <= LIM.pagePart) || (x && typeof x === 'object' && str(x.t) && x.t.length <= LIM.pagePart && (x.k === undefined || MARKS.includes(x.k)))));
  if (!rowsOk(p.rows, 1)) bad('rows: 1 to ' + LIM.pageRows + ' rows of up to ' + LIM.pageRow + ' entries; an entry is a part or an arrow (up to ' + LIM.pagePart + ' characters) or { "t", "k": "+" | "~" | "-" }');
  if (p.outs !== undefined && !rowsOk(p.outs, 0)) bad('outs: rows like rows, outside the box');
}
function checkPage(pg, problems, cut) {
  if (pg === undefined) return;
  if (!pg || typeof pg !== 'object' || Array.isArray(pg)) return problems.push('spec: page must be { "today", "todayPic", "problem", "fix", "fixPics", "change", "spec" }');
  for (const k of ['today', 'problem', 'fix']) if (pg[k] !== undefined && (!str(pg[k]) || !fits(pg, k, LIM.pagePara, 'spec page.' + k, cut))) problems.push('spec: page.' + k + ' must be a paragraph of up to ' + LIM.pagePara + ' characters' + (str(pg[k]) ? ' (' + pg[k].length + ')' : ''));
  if (pg.spec !== undefined && (!str(pg.spec) || !fits(pg, 'spec', LIM.pageSpec, 'spec page.spec', cut))) problems.push('spec: page.spec must be one line of up to ' + LIM.pageSpec + ' characters');
  if (pg.todayPic !== undefined) checkPic(pg.todayPic, 'todayPic', problems);
  if (pg.fixPics !== undefined) { if (!Array.isArray(pg.fixPics) || pg.fixPics.length > LIM.pagePics) problems.push('spec: page.fixPics must be a list of up to ' + LIM.pagePics + ' pictures'); else pg.fixPics.forEach((p, i) => checkPic(p, 'fixPics ' + (i + 1), problems)); }
  const c = pg.change; if (c === undefined) return;
  if (!Array.isArray(c) || !c.length || c.length > LIM.pageAreas) return problems.push('spec: page.change must be 1 to ' + LIM.pageAreas + ' areas: [{ "area", "items": [{ "name", "kind": "+" | "~" | "-", "what" }] }]');
  c.forEach((a, i) => {
    const n = 'spec: page.change ' + (i + 1) + ': ';
    if (!a || !str(a.area) || a.area.length > LIM.pageBox) return problems.push(n + 'area must be a name of up to ' + LIM.pageBox + ' characters');
    if (!Array.isArray(a.items) || !a.items.length || a.items.length > LIM.pageItems) return problems.push(n + 'items must be 1 to ' + LIM.pageItems + ' parts');
    a.items.forEach((it, j) => { if (!it || !str(it.name) || it.name.length > LIM.pagePart || !MARKS.includes(it.kind) || !str(it.what) || it.what.length > LIM.pageWhat) problems.push(n + 'item ' + (j + 1) + ' needs a name (up to ' + LIM.pagePart + '), kind "+", "~" or "-", and what (one line, up to ' + LIM.pageWhat + ')'); });
  });
}
const lines = (v, max, len) => Array.isArray(v) && v.length <= max && v.every((x) => str(x) && x.length <= len);
const HAS_ARROW = /\S\s*(?:→|->)\s*\S/;
/** The questions page's read-back: who it is for, 3 to 6 "When X → Y" lines, what it does not do. Required: the user confirms it even with no question. */
function checkReadBack(rb, problems) {
  const how = '{ "who": "who it is for", "examples": ["When X → Y", ...3 to ' + LIM.examples + '], "notDoing": [..] }';
  if (!rb || typeof rb !== 'object' || Array.isArray(rb)) return problems.push('readBack is missing: say back what you understood, ' + how);
  if (!str(rb.who)) problems.push('readBack: who is missing: who it is for, in a few words'); else if (rb.who.length > LIM.who) problems.push('readBack: who is too long (' + rb.who.length + ' characters, limit ' + LIM.who + ')');
  const ex = rb.examples;
  if (!Array.isArray(ex) || ex.length < LIM.examplesMin || ex.length > LIM.examples) problems.push('readBack: examples must be ' + LIM.examplesMin + ' to ' + LIM.examples + ' lines "When X → Y"');
  else ex.forEach((x, i) => {
    if (!str(x) || x.length > LIM.example) problems.push('readBack: example ' + (i + 1) + ' is empty or over ' + LIM.example + ' characters');
    else if (!HAS_ARROW.test(x)) problems.push('readBack: example ' + (i + 1) + ' must read "When X → Y" (needs the → or ->)');
  });
  if (rb.notDoing !== undefined && !lines(rb.notDoing, LIM.notDoing, LIM.notLine)) problems.push('readBack: notDoing must be up to ' + LIM.notDoing + ' lines of up to ' + LIM.notLine + ' characters');
}
/** spec.agreed: the read-back lines the user confirmed, word for word (a feature or a bug must have them). */
function checkAgreed(a, type, readBack, problems) {
  if (a === undefined && !['feature', 'bug'].includes(type)) return;
  if (!Array.isArray(a) || !a.length) return problems.push('spec: agreed is missing: copy the "When X → Y" lines the user confirmed on the questions page, word for word (1 to ' + LIM.agreed + ')');
  if (a.length > LIM.agreed) problems.push('spec: agreed has ' + a.length + ' lines, limit ' + LIM.agreed);
  a.forEach((x, i) => {
    if (!str(x) || x.length > LIM.example) problems.push('spec: agreed line ' + (i + 1) + ' is empty or over ' + LIM.example + ' characters');
    else if (!HAS_ARROW.test(x)) problems.push('spec: agreed line ' + (i + 1) + ' must read "When X → Y" (needs the → or ->)');
  });
  const want = readBack && Array.isArray(readBack.examples) ? readBack.examples.filter(str) : [];
  for (const w of want) if (!a.some((x) => str(x) && x.trim() === w.trim())) problems.push('spec: agreed is missing the confirmed line "' + w + '": copy every read-back line word for word (if the user fixed it, fix readBack in questions.json too)');
}
/** A question round's extras: the understanding score and what is already decided. A factory card's round must show the score. */
function checkRound(d, problems, card) {
  const u = d.understanding;
  if (u === undefined) { if (card) problems.push('understanding is missing: a card\'s question round shows the understanding score: { "score": 0-100, "bar": 90, "unknown": ["what is still open"] } (factory/rubric.md)'); }
  else if (!u || typeof u !== 'object') problems.push('understanding must be { "score", "bar", "unknown" }');
  else {
    for (const k of ['score', 'bar']) if ((k === 'score' || u[k] !== undefined) && !(Number.isInteger(u[k]) && u[k] >= 0 && u[k] <= LIM.score)) problems.push('understanding.' + k + ' must be a whole number from 0 to ' + LIM.score);
    if (u.unknown !== undefined && !Array.isArray(u.unknown)) problems.push('understanding.unknown must be a list');
    else if (u.unknown && u.unknown.length > LIM.unknown) problems.push('understanding.unknown has ' + u.unknown.length + ' lines, limit ' + LIM.unknown);
    else if (u.unknown && !lines(u.unknown, LIM.unknown, LIM.unknownLine)) problems.push('understanding.unknown has an empty line or one over ' + LIM.unknownLine + ' characters');
  }
  if (d.decided !== undefined && !Array.isArray(d.decided)) problems.push('decided must be a list');
  else if (d.decided && d.decided.length > LIM.decided) problems.push('decided has ' + d.decided.length + ' lines, limit ' + LIM.decided);
  else if (d.decided && !lines(d.decided, LIM.decided, LIM.decidedLine)) problems.push('decided has a line over ' + LIM.decidedLine + ' characters, or an empty one');
}
/** The explain page's record: each acceptance line proven or not (required for every flow but research; complete for a card and
 *  for the plan's agreed lines), what was not verified (it names e2e when verify could not run it). */
function checkRecord(d, problems, opts) {
  const card = opts.card; const a = d.acceptance;
  if (a === undefined) { if (card || opts.type !== 'research') problems.push('acceptance is missing: the explain page marks each agreed line (spec.agreed of plan.json, word for word) proven or not: [{ "item", "proven": true, "how" }]'); }
  else if (!Array.isArray(a) || !a.length || a.length > LIM.acceptance) problems.push('acceptance must list 1 to ' + LIM.acceptance + ' lines');
  else {
    a.forEach((x, i) => { if (!x || !str(x.item) || x.item.length > LIM.accItem || typeof x.proven !== 'boolean' || !str(x.how) || x.how.length > LIM.accHow) problems.push('acceptance ' + (i + 1) + ': needs item (up to ' + LIM.accItem + '), proven (true or false) and how (up to ' + LIM.accHow + ')'); });
    const has = (w) => a.some((x) => x && String(x.item).trim() === String(w).trim());
    for (const w of card && Array.isArray(card.acceptance) ? card.acceptance : []) if (!has(w)) problems.push('acceptance: the card\'s line "' + w + '" is missing: mark every line approved at the plan stop proven or not, with how');
    for (const w of Array.isArray(opts.agreed) ? opts.agreed.filter(str) : []) if (!has(w)) problems.push('acceptance: the agreed line "' + w + '" is missing: copy every spec.agreed line of plan.json word for word, proven or not, with how');
  }
  // How to improve the process (retro.md: PACE.md, the hook verdicts, stats --value): every flow's end page says it, "none" included.
  const im = d.improve;
  if (im === undefined) { if (opts.inFlow) problems.push('improve is missing: the end of every flow says how to improve the process (from .flow/PACE.md, the Hooks part of RETRO.md and STATE stats --value): ["<change>", ...] up to ' + LIM.improve + ', or { "none": "<why nothing>" }'); }
  else if (!(lines(im, LIM.improve, LIM.improveLine) && im.length) && !(im && typeof im === 'object' && !Array.isArray(im) && str(im.none) && im.none.length <= LIM.improveLine)) problems.push('improve must be 1 to ' + LIM.improve + ' lines of up to ' + LIM.improveLine + ' characters, or { "none": "<why nothing>" }');
  if (d.notVerified !== undefined && !lines(d.notVerified, LIM.notVerified, LIM.nvLine)) problems.push('notVerified must be up to ' + LIM.notVerified + ' lines of up to ' + LIM.nvLine + ' characters');
  else if (opts.e2eNotRun && !(d.notVerified || []).some((x) => /\be2e\b/i.test(x))) problems.push('notVerified must say that e2e did not run: .flow/VERIFY.md says "e2e: not run (no command)". Add a line naming e2e and what that leaves unchecked');
}
/** The flow behind a page, when there is one: its state (the real one when the hooks are beside this skill, else the copy in
 *  .flow/state.json) and the receipts of its approvals (guards/receipts.js). A chat has neither: the page says so. */
function flowContext(dir) {
  let L = null; const lib = path.join(__dirname, '..', '..', 'hooks', 'flow-lib.js');
  try { if (fs.existsSync(lib)) L = require(lib); } catch (e) { /* a chat pack: no hooks */ }
  let st = null; try { st = L ? L.readState(dir) : null; } catch (e) { /* none */ }
  if (!st || st.corrupt) { try { st = JSON.parse(fs.readFileSync(dir + '/.flow/state.json', 'utf8')); } catch (e) { st = null; } }
  let receipts = null; try { if (L && st && st.started) receipts = L.guard('receipts').list(dir, st.started).map((e) => [e.at.replace('T', ' ').slice(0, 16), e.what, e.prompt]); } catch (e) { /* no guards */ }
  // The pace line (flow-timeline.js) and the pace record's changes (flow-pace.js): only where the hooks are, with a flow behind the page.
  let pace = null; try { if (L && st && st.started) { const T = require(path.join(path.dirname(lib), 'flow-timeline.js')); const P = require(path.join(path.dirname(lib), 'flow-pace.js')); const p = P.parse(P.read(dir)); const sm = T.summarize(T.read(dir), Date.now(), T.authors(dir)); pace = { line: T.line(sm, p.sink), quality: T.qualityLine(sm) + ' · ' + P.writerLine(P.writer(dir), st.pace && st.pace.none), changes: p.changes, none: st.pace && st.pace.none ? st.pace.none : null }; } } catch (e) { /* no timeline */ }
  return { state: st, card: st && st.card ? st.card : null, receipts, decision: st && st.decision ? st.decision : null, pace };
}
/** explain.json "extras" ([{ file, why }]): every extra file the flow state recorded (STATE extra, flow-extra.js), word for word, and
 *  no other. rec: the state's extras, or null without a flow state (a chat), where only the shape is checked. */
function checkExtras(list, rec, problems) {
  if (list !== undefined && (!Array.isArray(list) || list.some((x) => !x || !str(x.file) || !str(x.why)))) { problems.push('extras must be a list of { "file", "why" }'); return; }
  if (!rec) return;
  const have = list || []; const same = (a, b) => a.file === b.file && a.why === b.why;
  for (const e of rec) if (!have.some((x) => same(x, e))) problems.push('extras: ' + e.file + ' is missing, or its why differs from the record: list every extra file word for word, {"file": ' + JSON.stringify(e.file) + ', "why": ' + JSON.stringify(e.why) + '} (STATE status prints them); the page shows them first');
  for (const x of have) if (!rec.some((e) => same(x, e))) problems.push('extras: ' + x.file + ' was never recorded with STATE extra with this why: list only the recorded extra files, word for word');
}
const EXTRAS_HEADING = 'Extra files I changed (not in the plan you approved)';
/** explain.json "unlocks" ([{ test, why }]): every locked test the supervisor's signed unlock opened (STATE unlock, flow-unlock.js),
 *  word for word, and no other. rec: the state's unlocks, or null without a flow state (a chat), where only the shape is checked. */
function checkUnlocks(list, rec, problems) {
  if (list !== undefined && (!Array.isArray(list) || list.some((x) => !x || !str(x.test) || !str(x.why)))) { problems.push('unlocks must be a list of { "test", "why" }'); return; }
  if (!rec) return;
  const have = list || []; const same = (a, b) => a.test === b.test && a.why === b.why;
  for (const u of rec) if (!have.some((x) => same(x, u))) problems.push('unlocks: ' + u.test + ' is missing, or its why differs from the record: list every unlocked test word for word, {"test": ' + JSON.stringify(u.test) + ', "why": ' + JSON.stringify(u.why) + '} (STATE status prints them); the page shows them right after the extra files');
  for (const x of have) if (!rec.some((u) => same(x, u))) problems.push('unlocks: ' + x.test + ' was never unlocked with STATE unlock with this why: list only the recorded unlocks, word for word');
}
const UNLOCKS_HEADING = 'Tests I fixed after they were locked (a second agent approved each)';
const UNLOCKS_MINE = 'Tests I fixed after they were locked (old and new lines)';
/** explain.json "parked" ([{ what, why }]): every point parked for the final approval (STATE park, flow-park.js), word for word, and
 *  no other. rec: the state's parked points, or null without a flow state (a chat), where only the shape is checked. */
function checkParked(list, rec, problems) {
  if (list !== undefined && (!Array.isArray(list) || list.some((x) => !x || !str(x.what) || !str(x.why)))) { problems.push('parked must be a list of { "what", "why" }'); return; }
  if (!rec) return;
  const have = list || []; const same = (a, b) => a.what === b.what && a.why === b.why;
  for (const p of rec) if (!have.some((x) => same(x, p))) problems.push('parked: "' + p.what + '" is missing, or its why differs from the record: list every parked point word for word, {"what": ' + JSON.stringify(p.what) + ', "why": ' + JSON.stringify(p.why) + '} (STATE status prints them); the page shows them first');
  for (const x of have) if (!rec.some((p) => same(x, p))) problems.push('parked: "' + x.what + '" was never parked with STATE park with this why: list only the parked points, word for word');
}
const PARKED_HEADING = 'Needs you (I finished everything else first)';
const SUPERVISOR_HEADING = 'What the supervisor decided in your place (and what it refused)';
/** opts.type decides what a plan needs: research is not code, so it needs no files per step and no can-break note. Else the plan's own "type", else feature (the strict one). */
function validate(kind, d, opts) {
  if (kind === 'overview') { const M = modulesLib(); return M ? M.shapeProblems(d) : ['modules-svg.js is missing beside build-page.js']; }
  const problems = []; const cut = (opts && opts.cut) || null; // item p: texts over a length cap are cut, not refused (fits)
  const type = (opts && opts.type) || (d && d.type) || 'feature';
  if (!d || typeof d !== 'object' || Array.isArray(d)) return [kind + '.json is not a JSON object'];
  if (!str(d.title)) problems.push('title is missing');
  if (kind === 'questions') {
    checkReadBack(d.readBack, problems);
    // "your picks" is the user's way to take the agent's picks (flow-turn.js): the agent's own words on the page never hold it.
    const picks = (v) => (typeof v === 'string' && /\byour\s+picks\b/i.test(v) ? ' holds "your picks", the words the user types to take your picks: say it another way' : '');
    if (picks(d.title)) problems.push('title' + picks(d.title));
    // " · " splits the copied line and "Unclear:" starts its feedback part (flow-turn.js cuts there): never in the agent's own words on it.
    const splits = (v) => typeof v === 'string' && (v.includes('·') || /unclear\s*:/i.test(v));
    const SPLIT = ' holds "·" or "Unclear:", which split the copied line: say it another way';
    if (splits(d.title)) problems.push('title' + SPLIT);
    const rb = d.readBack && typeof d.readBack === 'object' ? d.readBack : {};
    if (splits(rb.who)) problems.push('readBack: who' + SPLIT);
    (Array.isArray(rb.examples) ? rb.examples : []).forEach((x, i) => { if (splits(x)) problems.push('readBack: example ' + (i + 1) + SPLIT); });
    if (Array.isArray(rb.notDoing) && rb.notDoing.some(splits)) problems.push('readBack: notDoing' + SPLIT);
    // Plain words in everything else the user reads on the page (the question fields are checked below).
    const plainAll = (where, v) => { for (const t of [].concat(v === undefined ? [] : v)) { const w = kitWord(t, opts && opts.plainWords); if (w) return problems.push(where + ' uses "' + w + '": say it in plain words'); } };
    plainAll('title', d.title); plainAll('readBack: who', rb.who); plainAll('readBack: examples', rb.examples); plainAll('readBack: notDoing', rb.notDoing);
    plainAll('decided', Array.isArray(d.decided) ? d.decided : undefined); plainAll('understanding.unknown', d.understanding && Array.isArray(d.understanding.unknown) ? d.understanding.unknown : undefined);
    const qs = d.questions;
    if (!Array.isArray(qs) || !qs.length) return problems.concat('questions is missing: every flow starts by interviewing the user, at least one question');
    const keys = qs.map((q) => q && q.key); if (new Set(keys).size !== keys.length) problems.push('questions: every key must be different');
    if (qs.length > LIM.questions) problems.push('questions: ' + qs.length + ' questions, limit ' + LIM.questions + '. Ask only what changes the plan.');
    qs.forEach((q, i) => {
      const n = 'question ' + (i + 1);
      if (!q || typeof q !== 'object') return problems.push(n + ': is not an object');
      if (!ID.test(String(q.key || ''))) problems.push(n + ': key must be letters, digits, - or _');
      for (const f of ['key', 'label', 'question']) if (!str(q[f])) problems.push(n + ': ' + f + ' is missing');
      const long = (v, max) => (v.length > max ? ' is too long (' + v.length + ' characters, limit ' + max + ')' : '');
      if (str(q.question) && long(q.question, LIM.question)) problems.push(n + ': question' + long(q.question, LIM.question));
      if (str(q.label) && long(q.label, LIM.qLabel)) problems.push(n + ': label' + long(q.label, LIM.qLabel) + ': it starts the question\'s part of the copied line');
      if (picks(q.label)) problems.push(n + ': label' + picks(q.label));
      // "Unclear" starts the feedback box's part of the copied line (flow-turn.js): no question may use it.
      if (typeof q.label === 'string' && /^\s*unclear\s*$/i.test(q.label)) problems.push(n + ': label "' + q.label.trim() + '" is kept for the "What was unclear" box: name the question another way');
      else if (splits(q.label)) problems.push(n + ': label' + SPLIT);
      if (q.example !== undefined && (!str(q.example) || long(q.example, LIM.qExample))) problems.push(n + ': example is empty or too long' + (str(q.example) ? ' (' + q.example.length + ' characters, limit ' + LIM.qExample + ')' : ''));
      // Plain words: no kit word in what the user reads (KIT_WORDS, plus flow.plainWords).
      const plain = (where, field, v) => { for (const t of [].concat(v)) { const w = kitWord(t, opts && opts.plainWords); if (w) return problems.push(where + field + ' uses "' + w + '": say it in plain words'); } };
      for (const f of ['question', 'example', 'label', 'pickWhy']) plain(n + ': ', f, q[f]);
      const o = q.options;
      if (!Array.isArray(o) || o.length < 2 || o.length > 4) return problems.push(n + ': options must be 2 to 4');
      // Every option says what it gives and what it costs the user, in plain words; why is optional. Each id once: a button per id.
      const ids = new Set();
      o.forEach((x, j) => {
        if (!x || !ID.test(String(x.id || '')) || !str(x.title)) return problems.push(n + ', option ' + (j + 1) + ': needs an id (letters, digits, - or _) and a title');
        const on = n + ', option "' + x.id + '": ';
        if (ids.has(x.id)) problems.push(on + 'the id is used twice in this question: give each option its own id'); ids.add(x.id);
        if (long(x.title, LIM.optTitle)) problems.push(on + 'title' + long(x.title, LIM.optTitle) + ': it is the answer in the copied line');
        if (picks(x.title)) problems.push(on + 'title' + picks(x.title));
        if (splits(x.title)) problems.push(on + 'title' + SPLIT);
        // Two shapes: pros and cons (two short lists, preferred), or the older gives and costs (one line each). Never both.
        const pc = x.pros !== undefined || x.cons !== undefined; const gc = x.gives !== undefined || x.costs !== undefined;
        if (pc && gc) problems.push(on + 'use either pros and cons or gives and costs, not both');
        else if (pc) for (const f of ['pros', 'cons']) {
          const v = x[f]; const what = f === 'pros' ? 'advantages' : 'disadvantages';
          if (!Array.isArray(v) || !v.length) problems.push(on + f + ' is missing: list 1 to ' + LIM.pros + ' ' + what + ' of this option, short lines in plain words');
          else if (v.length > LIM.pros) problems.push(on + f + ' has ' + v.length + ' lines, limit ' + LIM.pros);
          else if (v.some((s) => !str(s) || s.length > LIM.proLine)) problems.push(on + f + ' has an empty line or one over ' + LIM.proLine + ' characters');
        }
        else if (!gc) problems.push(on + 'pros and cons are missing: list 1 to ' + LIM.pros + ' advantages (pros) and 1 to ' + LIM.pros + ' disadvantages (cons), short lines in plain words');
        else for (const f of ['gives', 'costs']) if (!str(x[f])) problems.push(on + f + ' is missing: what this option ' + f + ' the user, in plain words'); else if (long(x[f], LIM[f])) problems.push(on + f + long(x[f], LIM[f]));
        for (const f of ['title', 'pros', 'cons', 'gives', 'costs', 'why']) plain(on, f, x[f]);
        if (x.why !== undefined && (!str(x.why) || long(x.why, LIM.optWhy))) problems.push(on + 'why is empty or too long (limit ' + LIM.optWhy + ' characters)');
      });
      if (o.some((x) => x && x.default !== undefined)) problems.push(n + ': no option is a default: the user picks every answer');
      // Your pick: shown as a badge with its one-line reason, never pre-selected.
      if (!str(q.pick)) problems.push(n + ': pick is missing: the id of the option you would choose');
      else if (!o.some((x) => x && x.id === q.pick)) problems.push(n + ': pick "' + q.pick + '" is not one of its option ids');
      if (!str(q.pickWhy)) problems.push(n + ': pickWhy is missing: one line on why you would pick it'); else if (long(q.pickWhy, LIM.pickWhy)) problems.push(n + ': pickWhy' + long(q.pickWhy, LIM.pickWhy));
    });
    checkRound(d, problems, opts && opts.card);
  } else if (kind === 'plan') {
    if (!d.spec) problems.push('spec is missing'); else { checkWith({ id: 'spec', map: 'Full spec' }, d.spec, 'spec', problems, { cut }); checkCanBreak(d.spec.canBreak, type, problems, cut); checkAgainst(d.spec.against, problems); checkShort(d.spec.short, problems, cut); checkPage(d.spec.page, problems, cut); checkAgreed(d.spec.agreed, type, opts && opts.readBack, problems); }
    // Estimates: all or none of the tasks, and the whole job's own number (else the tasks add up).
    if (d.estimate !== undefined && !(typeof d.estimate === 'number' && Number.isFinite(d.estimate) && d.estimate >= 1 && d.estimate <= 9999)) problems.push('plan: estimate must be a number of minutes from 1 to 9999 (the whole job)');
    if (Array.isArray(d.tasks) && d.tasks.some((t) => t && t.estimate !== undefined) && d.tasks.some((t) => t && t.estimate === undefined)) problems.push('tasks: estimate is missing on some tasks: give every task an estimate (minutes), or none');
    // Coverage: everything the spec promises must be built by a task, and every task must build something promised.
    const delivers = d.spec && d.spec.delivers;
    if (!Array.isArray(delivers) || !delivers.length || !delivers.every(str)) problems.push('spec: delivers is missing: list every thing this plan promises to deliver (each part, page, tool), one short name each');
    else if (Array.isArray(d.tasks)) {
      const covered = new Set(d.tasks.flatMap((t) => (t && Array.isArray(t.covers) ? t.covers : [])));
      for (const x of delivers) if (!covered.has(x)) problems.push('spec promises "' + x + '" but no task covers it: add it to a task\'s "covers", or add a task');
      d.tasks.forEach((t, i) => {
        const c = t && t.covers;
        if (!Array.isArray(c) || !c.length) problems.push(((t && t.id) || 'task ' + (i + 1)) + ': covers is missing: name which promised thing this task builds');
        else for (const x of c) if (!delivers.includes(x)) problems.push(((t && t.id) || 'task ' + (i + 1)) + ': covers "' + x + '", which the spec does not promise (out of scope, or missing from delivers)');
      });
    }
    if (!Array.isArray(d.tasks) || !d.tasks.length) problems.push('tasks is missing');
    else {
      if (d.tasks.length > LIM.tasks) problems.push('tasks: ' + d.tasks.length + ' tasks, limit ' + LIM.tasks + '. Split the work into two plans.');
      ids(d.tasks, 'task', problems);
      d.tasks.forEach((t, i) => { if (!t || typeof t !== 'object') return problems.push('task ' + (i + 1) + ': is not an object'); checkItem(t, t.id || 'task ' + (i + 1), problems, { files: type !== 'research', cut }); if (t.needs !== undefined && !(Array.isArray(t.needs) && t.needs.every(str))) problems.push((t.id || 'task ' + (i + 1)) + ': needs must be a list of task ids'); });
      problems.push(...require('./plan-page.js').waves(d.tasks).problems); // needs: known tasks, no circle (the waves on the page)
    }
    problems.push(...require('./plan-page.js').sizeProblems(d, type)); // over 60 min or 400 lines: split into stacked parts (0037)
  } else if (kind === 'explain') {
    if (!d.summary) problems.push('summary is missing'); else checkWith({ id: 'sum', map: 'Summary' }, d.summary, 'summary', problems, { mustCheck: true, mustProof: true, cut });
    if (!Array.isArray(d.changes) || !d.changes.length) problems.push('changes is missing: list each change in the order a request runs through the code');
    else {
      if (d.changes.length > LIM.changes) problems.push('changes: ' + d.changes.length + ', limit ' + LIM.changes + '. Merge small ones.');
      ids(d.changes, 'change', problems);
      d.changes.forEach((c, i) => { if (!c || typeof c !== 'object') return problems.push('change ' + (i + 1) + ': is not an object'); checkItem(c, c.id || 'change ' + (i + 1), problems, { files: true, cut }); });
    }
    checkRecord(d, problems, Object.assign({}, opts, { type }));
    const r = d.review;
    if (!r || !Array.isArray(r.fixed) || !Array.isArray(r.left)) problems.push('review is missing: {"fixed": [{finding, fix}], "left": [{finding, why}]}');
    else if (r.fixed.some((x) => !str(x.finding) || !str(x.fix)) || r.left.some((x) => !str(x.finding) || !str(x.why))) problems.push('review: every line needs both of its texts');
    else if (opts && opts.reviewOpen && !r.left.length) problems.push('review.left is empty, but the review still fails after its last round: list the open findings of ' + (opts.reviewOpen.file || '.flow/REVIEW-<round>.md') + ' under review.left ({finding, why}); the page leads with them');
    checkExtras(d.extras, opts && opts.extras, problems);
    checkUnlocks(d.unlocks, opts && opts.unlocks, problems);
    checkParked(d.parked, opts && opts.parked, problems);
    if (opts && opts.supervisorProblems) problems.push(...opts.supervisorProblems(d.supervisor)); // the supervisor's verdicts (flow-supervisor.js)
    const l = d.lesson;
    if (!l || !str(l.title) || !str(l.card) || l.card.length > LIM.card) problems.push('lesson is missing a title or a card (limit ' + LIM.card + ' characters)');
    if (!l || !Array.isArray(l.quiz) || l.quiz.length < 2 || l.quiz.length > 4) problems.push('lesson: quiz must have 2 to 4 questions');
    else l.quiz.forEach((q, i) => {
      if (!str(q.q) || !Array.isArray(q.options) || q.options.length < 2 || !str(q.why)) problems.push('lesson quiz ' + (i + 1) + ': needs q, options and why');
      else if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer >= q.options.length) problems.push('lesson quiz ' + (i + 1) + ': answer must be the index of the right option');
    });
  } else problems.push('unknown page kind "' + kind + '"');
  return problems;
}

const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const chips = (list) => (list ? '<div class="mock">' + list.map((c) => (c === '→' ? '<b>→</b>' : '<span class="mb' + (c.warn ? ' am' : '') + '">' + esc(c.t) + '</span>')).join('') + '</div>' : undefined);
const bars = (list) => (Array.isArray(list) ? '<span class="mini">' + list.slice(0, 5).map((b) => '<i' + (b === 'warn' ? ' class="am"' : '') + '></i>').join('') + '</span>' : undefined);
function pageItem(it, extra) {
  return Object.assign({ id: it.id, map: it.map, title: it.title, why: it.why, today: it.today, todayEnd: it.todayEnd, how: it.how, after: it.after, afterEnd: it.afterEnd, proof: it.proof || [], check: it.check || '', watch: it.watch || [], test: it.test, code: it.code, todayPic: chips(it.todayPic), afterPic: chips(it.afterPic), howPic: chips(it.howPic), tail: it.tail || (it.files ? (it.files.length > 1 ? 'Files: ' : 'File: ') + it.files.join(' · ') : '') }, extra);
}
/** The notes under VERIFY.md's "Readable code" heading, one per "- " line; none when the section is missing or says none. */
function readableNotes(verifyText) {
  const at = verifyText.indexOf('## Readable code');
  if (at < 0) return [];
  const body = verifyText.slice(at).split('\n').slice(1);
  const end = body.findIndex((line) => line.startsWith('## '));
  const items = (end < 0 ? body : body.slice(0, end)).filter((line) => line.startsWith('- ') && line !== '- none');
  return items.map((line) => line.slice(2));
}
/** The record item of the explain page: acceptance proof, the approvals' receipts, what was not verified, the decision kept. */
function recordItem(d, flow) {
  const acc = (d.acceptance || []).map((x) => [x.item, x.proven ? 1 : 0, x.how]); const proven = acc.filter((x) => x[1]).length;
  const dec = flow.decision ? (flow.decision.file ? 'Decision kept: ' + flow.decision.file : 'No decision recorded: ' + flow.decision.none) : flow.state ? 'No decision recorded yet.' : '';
  const rc = flow.receipts;
  return { id: 'rec', map: 'Record', tag: 'RECORD', special: 'rec', title: 'Record: ' + [acc.length ? proven + ' of ' + acc.length + ' acceptance lines proven' : null, rc ? rc.length + ' approval' + (rc.length === 1 ? '' : 's') : null].filter(Boolean).join(' · ').replace(/^$/, 'what was approved and proven'),
    // No flow state (a chat): no approvals block at all; acceptance and "not verified" still show.
    accLabel: acc.length ? 'Acceptance: ' + proven + ' of ' + acc.length + ' proven' : '', acc, rc: flow.state ? rc || [] : null, rcNone: rc ? (rc.length ? '' : 'No approvals in this flow yet.') : 'No approvals could be read for this flow.',
    rpt: flow.report || null, // the reporting panel (flow-report.js panel): on or off, the copy as posted, or what was sent
    pace: flow.pace ? flow.pace.line : '', paceQ: flow.pace ? flow.pace.quality : '', paceList: flow.pace ? flow.pace.changes : [], paceNone: flow.pace && flow.pace.none ? 'No pace record: ' + flow.pace.none : '',
    improve: Array.isArray(d.improve) ? d.improve : [], improveNone: d.improve === undefined ? 'Not stated for this page.' : Array.isArray(d.improve) ? '' : 'Nothing to change: ' + d.improve.none,
    readable: flow.readable || [], nv: d.notVerified || [], nvNone: d.notVerified ? (d.notVerified.length ? '' : 'Nothing: every line above was run.') : 'Not stated here: see "Know before you approve" on the Summary.', dec, shots: flow.shots || [] };
}
/** The screenshots named in .flow/screens.json ({ desktop, phone, before: { desktop, phone } }, paths from the project root), as
 *  [label, src] with src relative to the page in .flow/, so the page works offline. A URL or a missing file is left out. */
function screensOf(dir) {
  let rec; try { rec = JSON.parse(fs.readFileSync(dir + '/.flow/screens.json', 'utf8')); } catch (e) { return []; }
  if (!rec || typeof rec !== 'object') return [];
  const out = [];
  const put = (o, when) => { for (const k of ['desktop', 'phone']) {
    const p = o && o[k]; if (!str(p) || /^[a-z][a-z0-9+.-]*:/i.test(p) && !/^[a-z]:[\\/]/i.test(p)) continue; // a URL is not offline
    const abs = path.resolve(dir, p); const inside = path.relative(dir, abs);
    if (!inside || inside.startsWith('..') || path.isAbsolute(inside) || !fs.existsSync(abs)) continue; // only files of the project
    out.push([when + ' · ' + k, path.relative(path.join(dir, '.flow'), abs).split(path.sep).map(encodeURIComponent).join('/')]);
  } };
  put(rec.before, 'Before'); put(rec, 'After');
  return out;
}
function hash(text) { let h = 0; for (const c of text) h = (h * 31 + c.charCodeAt(0)) | 0; return (h >>> 0).toString(36); }

/** modules-svg.js, or null where it is not beside this file (a chat pack copies only the page files). */
function modulesLib() { try { return require('./modules-svg.js'); } catch (e) { return null; } }
/** The "What we change" picture of a plan or explain page: opts.modules = { m, dir } (a valid modules.json), or { none: true }. */
function changePicture(kind, d, opts) {
  const mo = opts && opts.modules; const M = mo ? modulesLib() : null;
  if (!M) return '';
  if (mo.none) return kind === 'plan' && ((opts && opts.type) || d.type) !== 'research' ? M.NO_MODULES : '';
  const files = (kind === 'plan' ? d.tasks : d.changes || []).flatMap((t) => (t && Array.isArray(t.files) ? t.files : []));
  return M.changeFigure(mo.m, files, mo.dir, 'wc');
}
/** The repo overview page (overview-template.html) from a valid modules.json. */
function renderOverview(m) {
  const M = modulesLib();
  const fill = { OV_TITLE: esc(m.frame + ': how the repo is built'), OV_CSS: M.CSS, OV_BODY: M.overviewBody(m) };
  return fs.readFileSync(path.join(__dirname, 'overview-template.html'), 'utf8').replace(/\/\*(OV_TITLE|OV_CSS|OV_BODY)\*\//g, (x, k) => fill[k]);
}

// The user's page marks (T9): four lines to copy above the approval line of each page, plain HTML (a click selects a whole line). The
// engine keeps a pasted one for the page of its stop (flow-turn.js), never as an approval. markName: the project, in a home.
const MARK_LINES = [['clear', 'Clear', ''], ['long', 'Too long', 'what was too long'], ['unclear', 'Unclear', 'what was unclear'], ['missing', 'Missing something', 'what was missing']];
const MARK_CSS = '<style>.mk{border:1px solid var(--line);border-radius:10px;padding:9px 12px;margin:0 0 14px;font-size:13.5px;line-height:1.45}.mk.first{border:1.5px solid var(--gate)}' +
  '.mk>b{display:block;font-size:14px;font-weight:600}.mk>p{margin:2px 0 6px;color:var(--muted)}.mk ul{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:4px}' +
  '.mk li{padding:0;text-indent:0}.mk li::before{content:none}.mk code{user-select:all;-webkit-user-select:all;cursor:text;padding:2px 7px;border:1px solid var(--line);border-radius:6px;background:var(--soft,var(--card));font:12.5px var(--mono);overflow-wrap:anywhere}.mk li span{color:var(--muted)}</style>';
function marksHtml(page, name) {
  const pre = 'flow page ' + (str(name) ? name.trim() + ' ' : ''); const first = page === 'result';
  const head = first ? 'Mark this page first: your ok closes the flow and sends its report, so a mark typed after it is not kept.' : 'How did this page read? Mark it before your ok if you like: no mark is fine.';
  return MARK_CSS + '<div class="mk' + (first ? ' first' : '') + '" id="marks" data-page="' + page + '" role="group" aria-label="Mark this page"><b>' + esc(head) + '</b>' +
    '<p>Click a line, copy it, add your words after the colon, paste it in the chat. A mark approves nothing' + (first ? '; no mark is fine' : '') + '.</p><ul>' +
    MARK_LINES.map(([k, label, hint]) => '<li data-page-mark="' + k + '"><code>' + esc(pre + k + (hint ? ':' : '')) + '</code> ' + esc(label) + (hint ? ' <span>then ' + esc(hint) + '</span>' : '') + '</li>').join('') + '</ul></div>';
}
const REPLY = '/flow ok';
const END_ANCHOR = '<div class="end">'; // plan-page.js's approval line: the plan page's marks go right above it
function render(kind, d, opts) {
  const reply = (opts && opts.reply) || REPLY; const markName = opts && opts.markName;
  if (kind === 'overview') return renderOverview(d);
  if (kind === 'plan') {
    const page = require('./plan-page.js').renderPlan(d, { esc, reply, change: changePicture(kind, d, opts), overview: !!(opts && opts.modules && opts.modules.m), missed: opts && opts.missed }); // its own template; the Repo overview tab shows .flow/overview.html, written with it
    if (!page.includes(END_ANCHOR)) throw new Error('[build-page] plan page NOT built: the plan page has no ' + END_ANCHOR + ' (plan-page.js changed), so the marks for the user would be dropped. Keep that line in plan-page.js, or change END_ANCHOR in build-page.js with it.');
    return page.replace(END_ANCHOR, () => marksHtml('plan', markName) + END_ANCHOR); // the marks sit right above the approval line
  }
  const v = { NOTE: '', STEPS: [], FLOW: [], ANS: {}, H1: {}, QS: [], RB: null, X: [], KEY: 'flow-' + kind + '-' + hash(d.title) };
  if (kind === 'questions') {
    v.FLOW = [['q', '1', 'Interview']]; v.H1.q = 'Interview: ' + d.title;
    const n = d.questions.length;
    v.ANS.q = [n ? 'You answer: is what I understood right, and ' + n + ' question' + (n > 1 ? 's' : '') + '.' : 'You answer: is what I understood right?', 'Pick, copy the line, paste it in the chat.'];
    v.RB = { who: d.readBack.who, ex: d.readBack.examples, not: d.readBack.notDoing || [] };
    v.NOTE = 'Pick one option per question, then press Copy my answer.'; // what to do (ADHD: action first)
    v.STEPS = ['Check what I understood.', 'Pick one option per question.', 'Press Copy my answer.']; // shown as the page's first line, numbered, instead of NOTE
    // An option: [id, title, gives, costs, why, bars, pros, cons]; with pros and cons the card shows two lists instead of gives/costs.
    v.QS = d.questions.map((q) => ({ k: q.key, s: q.label, q: q.question, e: q.example || '', p: q.pick, pw: q.pickWhy, o: q.options.map((o) => [o.id, o.title, o.gives || '', o.costs || '', o.why || '', bars(o.bars), o.pros || null, o.cons || null]) }));
    const u = d.understanding; const dec = d.decided || [];
    v.QM = { und: u ? 'Understanding ' + u.score + '%' + (u.bar !== undefined ? ' · bar ' + u.bar + '%' : '') : '', unk: u && u.unknown && u.unknown.length ? 'Still unknown: ' + u.unknown.join(' · ') : '', dec: dec.length ? 'Already decided: ' + dec.length + ' — not asked again' : '', decList: dec };
  } else {
    const n = d.changes.length;
    v.FLOW = [['x', '3', 'Explain']]; v.H1.x = 'Explain: ' + d.title;
    v.ANS.x = ['You answer: approve the result?', 'Do the hand check on the Summary, then ' + reply + '.'];
    // A review still failing after its last round (flow state reviewOpen) leads the page: first line, and the review item first.
    const st = opts && opts.flow && opts.flow.state; const open = !!(st && st.reviewOpen);
    const rvNote = open ? 'Review: still failing after ' + (st.reviewRounds || 4) + ' rounds. Its open findings come first' + (typeof st.reviewFindings === 'string' ? ' (all of them: ' + st.reviewFindings + ').' : '.') : '';
    if (open) v.NOTE = rvNote;
    const rev = { id: 'rev', map: 'Review', tag: 'REVIEW', special: 'rev', title: (open ? 'Review still failing: ' : 'Review: ') + d.review.fixed.length + ' fixed' + (d.review.left.length ? ', ' + d.review.left.length + (open ? ' open' : ' left out') : ''), fixed: d.review.fixed.map((r) => [r.finding, r.fix]), left: d.review.left.map((r) => [r.finding, r.why]) };
    // What only the user can settle (STATE park) comes before everything else; its task is not finished. The record has the task.
    const pk = Array.isArray(d.parked) && d.parked.length ? d.parked : null; const rec = st && Array.isArray(st.parked) ? st.parked : [];
    const taskOf = (x) => (rec.find((p) => p.what === x.what && p.why === x.why) || {}).task;
    const park = pk ? { id: 'park', map: 'Needs you', tag: 'NEEDS YOU', special: 'park', title: PARKED_HEADING, files: pk.map((x) => [x.what, x.why, taskOf(x) ? 'Task ' + taskOf(x) + ': not finished: waits for you' : '']) } : null;
    if (park) v.NOTE = (v.NOTE ? v.NOTE + ' ' : '') + park.files.length + ' point' + (park.files.length > 1 ? 's' : '') + ' only you can settle: shown first.';
    // The extra files (STATE extra: not in the plan the user approved) come next, under a plain heading.
    const ext = Array.isArray(d.extras) && d.extras.length ? { id: 'ext', map: 'Extra files', tag: 'EXTRA', special: 'ext', title: EXTRAS_HEADING, files: d.extras.map((x) => [x.file, x.why]) } : null;
    if (ext) v.NOTE = (v.NOTE ? v.NOTE + ' ' : '') + ext.files.length + ' extra file' + (ext.files.length > 1 ? 's' : '') + ' not in the plan you approved: shown ' + (park ? 'next' : 'first') + '.';
    // The locked tests the supervisor's signed unlock opened (STATE unlock) come right after the extra files, under a plain heading.
    // Each with what changed (flow-unlock.js change): the count of lines removed and added, and the changed lines, old → new.
    const chg = (x) => { const c = ((opts && opts.unlockChanges) || {})[x.test]; return !c ? ['', []] : c.note ? [c.note, []] : [c.removed + ' line' + (c.removed === 1 ? '' : 's') + ' removed, ' + c.added + ' added' + (c.more ? ' (the first ' + c.lines.length + ' changed lines shown)' : ''), c.lines]; };
    // A fix of my own in the loose way (flow-loose-guard.js: no second agent signed it) changes the heading, so it never claims one did.
    const mine = ((st && st.unlocks) || []).some((u) => u && u.loose);
    const unl = Array.isArray(d.unlocks) && d.unlocks.length ? { id: 'unl', map: 'Unlocked tests', tag: 'UNLOCK', special: 'unl', mine, title: mine ? UNLOCKS_MINE : UNLOCKS_HEADING, files: d.unlocks.map((x) => [x.test, x.why].concat(chg(x))) } : null;
    if (unl) v.NOTE = (v.NOTE ? v.NOTE + ' ' : '') + unl.files.length + ' locked test' + (unl.files.length > 1 ? 's' : '') + (mine ? ' fixed after they were locked, with the old and new lines' : ' fixed after a second agent approved the fix') + ': shown ' + (ext || park ? 'next' : 'first') + '.';
    // What the supervisor settled in the user's place (flow-supervisor.js) leads the page: plan changes first, each with the user's
    // message, its tasks and the files added to the plan the user approved; then decisions, unlocks with their lines, silent runs.
    const sv = Array.isArray(d.supervisor) && d.supervisor.length ? d.supervisor : null; const ws = (a) => (a && a.length ? a.join(', ') : 'none');
    const svExtra = (x) => { const r = ((st && st.superReplans) || []).find((p) => p.message === x.what && p.verdict === x.verdict); const s = ((st && st.settled) || []).find((p) => p.point === x.what && p.verdict === x.verdict);
      // Whether the hooks saw a run of the supervisor around this verdict's write (flow-witness.js): from the hooks' records, not explain.json.
      const h = ((opts && opts.supervisor) || []).find((p) => p.what === x.what && p.verdict === x.verdict && p.kind !== 'run'); const seen = h ? (h.seen ? 'Supervisor run seen by the hooks.' : 'NO supervisor run seen by the hooks: this verdict rests on its record alone.') : '';
      return [r ? 'Tasks added: ' + ws(r.added) + ' · changed: ' + ws(r.changed) + ' · dropped: ' + ws(r.dropped) + ' · files added to the plan you approved: ' + ws(r.files) : s && s.answer ? 'Decided: ' + s.answer : '', seen].filter(Boolean).join(' · '); };
    const svLines = (x) => { const u = ((st && st.unlocks) || []).find((p) => p.test === x.what && p.lines); return u ? u.lines.minus.map((l) => '- ' + l).concat(u.lines.plus.map((l) => '+ ' + l)) : []; };
    const SVK = { replan: 'Plan change, your words: ', decision: 'Decision: ', unlock: 'Locked test: ', run: '' };
    const sup = sv ? { id: 'sup', map: 'Supervisor', tag: 'SUPERVISOR', special: 'sup', title: SUPERVISOR_HEADING, files: sv.map((x) => [(SVK[(((opts && opts.supervisor) || []).find((p) => p.what === x.what && p.verdict === x.verdict) || {}).kind] || '') + x.what, x.verdict + ': ' + x.why, svExtra(x), svLines(x)]) } : null;
    if (sup) v.NOTE = sup.files.length + ' thing' + (sup.files.length > 1 ? 's' : '') + ' the supervisor settled or refused in your place: shown first.' + (v.NOTE ? ' ' + v.NOTE : '');
    // What was done past a rule (flow-loose.js), straight from the system's record, grouped, riskiest first: the very first item.
    const pg = opts && Array.isArray(opts.past) && opts.past.length ? opts.past : null; const pn = pg ? pg.reduce((n, g) => n + g.count, 0) : 0;
    const past = pg ? { id: 'past', map: 'Past a rule', tag: 'PAST A RULE', special: 'past', title: opts.pastHeading || 'What I did past a rule', meta: pn + ' in all, riskiest first', groups: pg.map((g) => [g.label, g.count, g.items]) } : null;
    // The open problems lead even then: tests that fail, then a review still failing (its sentence moved to the front).
    const rest = String(v.NOTE || '').replace(rvNote, '').replace(/\s+/g, ' ').trim();
    if (past) v.NOTE = (pg[0].kind === 'no-tests' || pg[0].kind === 'tests-red' ? pg[0].label + '. ' : '') + (rvNote ? rvNote + ' ' : '') + pn + ' thing' + (pn > 1 ? 's' : '') + ' I did past a rule, written by the system: shown first.' + (rest ? ' ' + rest : '');
    v.X = (past ? [past] : []).concat(sup ? [sup] : []).concat(park ? [park] : []).concat(ext ? [ext] : []).concat(unl ? [unl] : []).concat(open ? [rev] : []).concat([pageItem(Object.assign({}, d.summary, { id: 'sum', map: 'Summary' }), { tag: 'START', kind: 'Summary', meta: d.summary.meta || '' })])
      .concat(d.changes.map((c, i) => pageItem(c, { tag: c.id, kind: 'Change ' + (i + 1) + ' of ' + n + (c.from ? ' · ' + c.from : ''), meta: c.where || '' })))
      .concat((open ? [] : [rev]).concat([
        recordItem(d, (opts && opts.flow) || {}),
        { id: 'les', map: 'Lesson', tag: 'LESSON', special: 'les', title: 'Lesson: ' + d.lesson.title, card: d.lesson.card, quiz: d.lesson.quiz.map((q) => [q.q, q.options, q.answer, q.why]) }]));
  }
  const js = Object.keys(v).map((k) => 'var ' + k + '=' + JSON.stringify(v[k]).replace(/</g, '\\u003c').replace(/[\u2028\u2029]/g, ' ') + ';').join('\n');
  const tpl = fs.readFileSync(path.join(__dirname, 'page-template.html'), 'utf8');
  // One pass: text put in by the first placeholder is never searched for the second, and a function keeps $& and $1 literal.
  const wc = kind === 'explain' ? changePicture(kind, d, opts) : '';
  // The marks: on the questions page above the copied answer; on the result page first, since its ok closes the flow.
  const fill = { FLOW_TITLE: esc(v.H1[v.FLOW[0][0]]), FLOW_DATA: js, FLOW_WC: wc ? '<h3>What we changed</h3>' + wc : '',
    FLOW_MARKS_Q: kind === 'questions' ? marksHtml('questions', markName) : '', FLOW_MARKS_X: kind === 'explain' ? marksHtml('result', markName) : '' };
  return tpl.replace(/\/\*(FLOW_TITLE|FLOW_DATA|FLOW_WC|FLOW_MARKS_Q|FLOW_MARKS_X)\*\//g, (m, k) => fill[k]);
}

/** Same fingerprint as planHash in the hooks: the approval only counts for the plan this page shows. */
function planHash(flowDir) {
  const h = require('crypto').createHash('sha1');
  for (const f of ['plan.json', 'tasks.json']) { try { h.update(f + '\n' + fs.readFileSync(flowDir + '/' + f, 'utf8')); } catch (e) { h.update(f + ' missing'); } }
  return h.digest('hex');
}
/** The texts cut to fit the page (fits): said in the build's output, and kept in the open flow's record ("cut", flow-loose.js), so the
 *  result page lists them; `flow.state` takes the new record too, for this page's own list and stamp. No open flow (a chat): only said. */
function recordCuts(dir, kind, cuts, flow) {
  process.stdout.write('[build-page] ' + cuts.length + ' text' + (cuts.length > 1 ? 's' : '') + ' over the length cap cut with "…" on the page (the full text stays in .flow/' + kind + '.json): ' + cuts.map((c) => c.where + ' (' + c.was + ' characters, cap ' + c.max + ')').join('; ') + '\n');
  const L = hooksModule('flow-lib.js'); const LO = hooksModule('flow-loose.js'); let st = null;
  try { st = L && LO ? L.readState(dir) : null; } catch (e) { st = null; }
  if (!st || st.corrupt || !st.active) return;
  for (const c of cuts) LO.loosened(dir, st, { kind: 'cut', what: kind + ' page: ' + c.where, detail: 'cut at ' + c.max + ' characters with "…"; the full text stays in .flow/' + kind + '.json' });
  L.writeState(dir, st); if (flow.state) flow.state.loosened = st.loosened;
}
/** The guard enforces tasks.json, the user approves plan.json: they must say the same thing, and the page checks it before the
 *  user approves (the engine, flow-replan.js, checks it again after). Every task id is on both sides; every `files` and `tests`
 *  entry of a task is literally in that task's `files` in plan.json. Returns the problems (none when tasks is null: a chat has no tasks.json). */
function tasksProblems(plan, tasks) {
  if (tasks === null) return [];
  if (!Array.isArray(tasks)) return ['.flow/tasks.json must be a list of tasks'];
  const n = (f) => String(f).replace(/\\/g, '/').replace(/^\.\//, '');
  const planTasks = plan && Array.isArray(plan.tasks) ? plan.tasks : []; const problems = [];
  for (const t of tasks) {
    if (!t || typeof t !== 'object') { problems.push('.flow/tasks.json has an entry that is not a task'); continue; }
    const p = planTasks.find((x) => x && x.id === t.id);
    if (!p) { problems.push('task ' + t.id + ' is in tasks.json but not on the plan page.'); continue; }
    const shown = (Array.isArray(p.files) ? p.files : []).map(n);
    const hidden = (Array.isArray(t.files) ? t.files : []).concat(Array.isArray(t.tests) ? t.tests : []).filter((f) => !shown.includes(n(f)));
    if (hidden.length) problems.push('task ' + t.id + ': ' + hidden.join(', ') + ' is in tasks.json but not in the "files" the plan page shows. List every file and test the task touches in plan.json too.');
  }
  for (const p of planTasks) if (p && !tasks.some((t) => t && t.id === p.id)) problems.push('task ' + p.id + ' is on the plan page but not in tasks.json.');
  return problems;
}
const NO_TEST_MAP = 'no test map: covering tests not checked';
/** A module of the hooks beside this skill (flow-lib.js, flow-match.js), or null (a chat pack has none). */
function hooksModule(name) { const p = path.join(__dirname, '..', '..', 'hooks', name); try { return fs.existsSync(p) ? require(p) : null; } catch (e) { return null; } }
/** A task glob against a path, as the guard reads it (flow-match.js); a plain path also covers everything under it. */
function globMatcher() {
  const M = hooksModule('flow-match.js'); if (M && typeof M.globMatch === 'function') return M.globMatch;
  return (glob, f) => { // the same rules, for a chat pack: * one segment, ** any depth
    const g = String(glob).replace(/\\/g, '/').replace(/^\.\//, '');
    if (!/[*?[]/.test(g)) { const b = g.replace(/\/+$/, ''); return f === b || f.startsWith(b + '/'); }
    const body = g.split('/').map((s) => (s === '**' ? '\u0000' : s.replace(/[.+^${}()|\\]/g, '\\$&').replace(/\*/g, '[^/]*').replace(/\?/g, '[^/]'))).join('/');
    return new RegExp('^' + body.replace(/\u0000\//g, '(?:[^/]+/)*').replace(/\/\u0000$/, '(?:/.*)?').replace(/\u0000/g, '.*') + '$').test(f);
  };
}
/** The generated-files map: flow.generated of agentio.config.json (the project's, else its home's) and the kit's own
 *  scripts/plan-generated.json ({ "generated": [...] }), each entry { when: "<glob>", then: ["<file>", ...] }. Bad entries are left out. */
function generatedMap(dir) {
  const L = hooksModule('flow-lib.js'); let own;
  try { own = L ? L.setting(dir, 'flow.generated') : ((JSON.parse(fs.readFileSync(path.join(dir, 'agentio.config.json'), 'utf8')) || {}).flow || {}).generated; } catch (e) { own = null; }
  let kit; try { kit = JSON.parse(fs.readFileSync(path.join(dir, 'src', 'scripts', 'plan-generated.json'), 'utf8')); kit = Array.isArray(kit) ? kit : kit && kit.generated; } catch (e) { kit = null; }
  return [].concat(Array.isArray(own) ? own : [], Array.isArray(kit) ? kit : []).filter((g) => g && str(g.when) && Array.isArray(g.then)).map((g) => ({ when: g.when, then: g.then.filter(str) }));
}
/** What a plan's tasks may miss: for each file a task names literally (a folder or a glob is never expanded), the tests that cover it
 *  (the project's scripts/test-map.js, the pick() of `node run-tests.js --changed`) and the files generated from it (generatedMap),
 *  that no task's files or tests cover. A missed file may be fine: the plan critic decides (review.md, [plan-files]). Never throws:
 *  what could not be checked is a note. { missed: [{ task, file, kind: "test" | "generated", source }], notes: [lines] }. */
function missedFiles(dir, plan) {
  const notes = []; const missed = []; const seen = new Set(); const match = globMatcher();
  const n = (f) => String(f).trim().replace(/\\/g, '/').replace(/^\.\//, '');
  const tasks = (plan && Array.isArray(plan.tasks) ? plan.tasks : []).filter((t) => t && typeof t === 'object');
  const named = (t) => Array.from(new Set([].concat(Array.isArray(t.files) ? t.files : [], Array.isArray(t.tests) ? t.tests : []).filter(str).map(n)));
  const globs = tasks.flatMap(named); const covered = (f) => globs.some((g) => { try { return match(g, f); } catch (e) { return false; } });
  const isDir = (f) => { try { return fs.statSync(path.join(dir, f)).isDirectory(); } catch (e) { return false; } };
  const literal = (f) => !/[*?[{]/.test(f) && !/\/$/.test(f) && !isDir(f);
  const failed = (e) => 'test map could not run (' + String((e && e.message) || e).split('\n')[0].slice(0, 80) + '): covering tests not checked';
  let pick = null; const tm = path.join(dir, 'src', 'scripts', 'test-map.js');
  // Loading the map runs its code inside this page build: only the kit's own map, as committed (a project whose root holds the hooks'
  // workflow/hooks/flow-lib.js, and the file equal to its blob at HEAD: flow-script.js committed, the check the guard trusts a kit script by).
  const kitMap = () => { const FS = hooksModule('flow-script.js'); try { return !!FS && typeof FS.committed === 'function' && fs.existsSync(path.join(dir, 'src', 'workflow', 'hooks', 'flow-lib.js')) && !fs.lstatSync(tm).isSymbolicLink() && FS.committed(dir, 'src/scripts/test-map.js', fs.readFileSync(tm, 'utf8')); } catch (e) { return false; } };
  if (!fs.existsSync(tm) || !kitMap()) notes.push(NO_TEST_MAP);
  else { try { const M = require(tm); if (!M || typeof M.pick !== 'function') throw new Error('it has no pick()'); pick = M.pick; } catch (e) { notes.push(failed(e)); } }
  const gen = generatedMap(dir);
  const add = (task, file, kind, source) => { if (file === source || seen.has(file) || covered(file)) return; seen.add(file); missed.push({ task, file, kind, source }); };
  for (const t of tasks) for (const f of named(t).filter(literal)) {
    if (pick) { try { const r = pick(dir, { files: [f] }); if (r && !r.full && Array.isArray(r.tests)) r.tests.filter(str).forEach((x) => add(t.id, n(x), 'test', f)); } catch (e) { notes.push(failed(e)); pick = null; } }
    for (const g of gen) { let hit = false; try { hit = match(g.when, f); } catch (e) { /* a bad glob matches nothing */ } if (hit) g.then.forEach((x) => add(t.id, n(x), 'generated', f)); }
  }
  return { missed, notes };
}
/** The project's modules for a plan or explain page: { m, dir } when modules.json is valid, { none: true } when there is none, and
 *  the problems that stop the page (a broken modules.json, a top folder with no box, a box with no folder). */
function projectModules(dir) {
  const M = modulesLib(); if (!M) return { modules: null, problems: [] };
  const r = M.readModules(dir);
  if (!r.data && !r.error) return { modules: { none: true }, problems: [] };
  const problems = M.modulesProblems(dir);
  return { modules: problems.length ? null : { m: r.data, dir }, problems };
}
module.exports = { validate, render, LIM, planHash, screensOf, projectModules, tasksProblems, missedFiles, NO_TEST_MAP };

if (require.main === module) {
  const args = process.argv.slice(2);
  const di = args.indexOf('--dir'); const ri = args.indexOf('--reply');
  const flagIdx = new Set([di, ri].filter((x) => x >= 0).flatMap((x) => [x, x + 1]));
  const kind = args.find((a, i) => !flagIdx.has(i)); // --dir and --reply may come first: in a home, PAGE already carries --dir
  const reply = ri >= 0 && str(args[ri + 1]) ? args[ri + 1] : undefined;
  const dir = (di >= 0 ? args[di + 1] : process.env.CLAUDE_PROJECT_DIR || process.cwd()).replace(/\\/g, '/');
  if (!['questions', 'plan', 'explain', 'overview'].includes(kind)) { process.stderr.write('usage: node build-page.js <questions|plan|explain|overview> [--dir <project>] [--reply <word>]\n'); process.exit(1); }
  // The repo overview is written with every plan and explain page (and by `overview` alone), so the pictures stay as true as the folders.
  const mods = kind === 'questions' ? { modules: null, problems: [] } : projectModules(dir);
  const writeOverview = () => { if (!mods.modules || !mods.modules.m) return; fs.mkdirSync(dir + '/.flow', { recursive: true }); fs.writeFileSync(dir + '/.flow/overview.html', renderOverview(mods.modules.m)); process.stdout.write('Built ' + dir + '/.flow/overview.html\n'); };
  if (kind === 'overview') {
    const M = modulesLib();
    const p = !M ? ['modules-svg.js is missing beside build-page.js'] : mods.problems.length ? mods.problems : mods.modules && mods.modules.none ? M.modulesProblems(dir) : [];
    if (p.length) { process.stderr.write('[build-page] overview page NOT built. Fix these, then run again:\n- ' + p.join('\n- ') + '\n'); process.exit(1); }
    writeOverview();
  } else {
  const src = dir + '/.flow/' + kind + '.json';
  let data; try { data = JSON.parse(fs.readFileSync(src, 'utf8')); } catch (e) { process.stderr.write('Cannot read ' + src + ': ' + e.message + '\n'); process.exit(1); }
  // The flow's own state (written by the hooks) is the truth about the task type: a plan cannot pick a lighter type for itself.
  // plan.type is used only when there is no flow state (stand-alone use, tests, chat).
  let stateType; try { const t = JSON.parse(fs.readFileSync(dir + '/.flow/state.json', 'utf8')).type; if (str(t)) stateType = t; } catch (e) { /* no flow state */ }
  const planType = data && typeof data === 'object' ? data.type : undefined;
  if (stateType && planType !== undefined && planType !== stateType) { process.stderr.write('[build-page] ' + kind + ' page NOT built. plan.json says type "' + planType + '" but the open flow is "' + stateType + '". Remove "type" from plan.json or make it match; the flow decides what the plan needs.\n'); process.exit(1); }
  // What the earlier stops agreed: the read-back the user confirmed (plan), the plan's agreed lines and whether e2e ran (explain).
  const flowJson = (f) => { try { return JSON.parse(fs.readFileSync(dir + '/.flow/' + f, 'utf8')); } catch (e) { return null; } };
  const readBack = kind === 'plan' ? ((flowJson('questions.json') || {}).readBack || null) : null;
  const plan = kind === 'explain' ? flowJson('plan.json') : null; const agreed = plan && plan.spec && Array.isArray(plan.spec.agreed) ? plan.spec.agreed : null;
  // Without a flow state (a chat), the explain page takes the type from the plan beside it: a research result needs no acceptance.
  const type = stateType || planType || (plan && str(plan.type) ? plan.type : undefined); const flow = flowContext(dir); flow.shots = screensOf(dir);
  // The Record part's reporting panel: the sender's own copy of the flow, built by the hooks' code (flow-report.js); none in a chat or without the hooks.
  const RPT = kind === 'explain' && flow.state ? hooksModule('flow-report.js') : null; try { flow.report = RPT ? RPT.panel(dir) : null; } catch (e) { flow.report = null; }
  let verifyText = ''; try { verifyText = fs.readFileSync(dir + '/.flow/VERIFY.md', 'utf8'); } catch (e) { /* not verified yet */ }
  // The readable-code notes STATE verify wrote (flow-readable.js): on the Record, never a refusal.
  flow.readable = readableNotes(verifyText);
  const reviewOpen = flow.state && flow.state.reviewOpen ? { file: flow.state.reviewFindings } : null; // the review still fails: its findings lead the page
  // The plan page also refuses a tasks.json beside it that disagrees with plan.json (the engine would, after the user approved).
  let tasksJson = null; if (kind === 'plan' && fs.existsSync(dir + '/.flow/tasks.json')) { try { tasksJson = JSON.parse(fs.readFileSync(dir + '/.flow/tasks.json', 'utf8')); } catch (e) { tasksJson = 'unreadable'; } }
  const tasksP = tasksJson === 'unreadable' ? ['.flow/tasks.json is not valid JSON'] : tasksProblems(data, tasksJson);
  const extras = flow.state ? (Array.isArray(flow.state.extras) ? flow.state.extras : []) : null; // STATE extra: every one is on the page, first
  const unlocks = flow.state ? (Array.isArray(flow.state.unlocks) ? flow.state.unlocks : []) : null; // STATE unlock: every one is on the page
  const parked = flow.state ? (Array.isArray(flow.state.parked) ? flow.state.parked : []) : null; // STATE park: every point leads the page
  // What the supervisor decided in the user's place (flow-supervisor.js): every verdict, refusal and silent run, word for word, first.
  const SUPM = kind === 'explain' && flow.state ? hooksModule('flow-supervisor.js') : null; const supervisor = SUPM ? SUPM.list(dir) : null;
  const supervisorProblems = SUPM ? (have) => SUPM.pageProblems(have, supervisor) : null;
  const cuts = kind === 'questions' ? null : []; // the plan and explain pages: a text over its cap is cut with "…", never refused (fits)
  const problems = validate(kind, data, { type, card: flow.card, plainWords: kind === 'questions' ? plainWordsOf(dir) : [], readBack, agreed, reviewOpen, extras, unlocks, parked, supervisorProblems, inFlow: !!flow.state, e2eNotRun: /\be2e: not run\b/i.test(verifyText), cut: cuts }).concat(tasksP, mods.problems)
    .concat(kind === 'explain' && flow.state && flow.state.testsRed && hooksModule('flow-loose-checks.js') ? hooksModule('flow-loose-checks.js').greenClaims(data) : []); // tests red at the end: the page never says green
  if (problems.length) { process.stderr.write('[build-page] ' + kind + ' page NOT built. Fix these, then run again:\n- ' + problems.join('\n- ') + '\n'); process.exit(1); }
  if (cuts && cuts.length) recordCuts(dir, kind, cuts, flow);
  // The tests and generated files the tasks may miss: on the page and in .flow/plan-missed.json for the plan critic; never a refusal.
  const missed = kind === 'plan' ? missedFiles(dir, data) : null;
  if (missed) fs.writeFileSync(dir + '/.flow/plan-missed.json', JSON.stringify(missed, null, 2) + '\n');
  // The unlocks' changed lines, read by the hooks' own code (the locked text kept at STATE unlock, else git), never the agent's words.
  const UN = kind === 'explain' && unlocks && unlocks.length ? hooksModule('flow-unlock.js') : null;
  const unlockChanges = UN ? Object.fromEntries(unlocks.map((u) => { try { return [u.test, UN.change(dir, u)]; } catch (e) { return [u.test, { note: 'the changed lines could not be read' }]; } })) : null;
  // What was done past a rule (flow-loose.js): rendered from the system's record, never from explain.json; a page that leaves one out is refused.
  const LO = kind === 'explain' && flow.state ? hooksModule('flow-loose.js') : null; const loosened = LO && Array.isArray(flow.state.loosened) ? flow.state.loosened : [];
  // In a home (<home>/projects/<name>) the marks' lines name the project, so a mark is never refused for naming none.
  const HM = hooksModule('flow-home.js'); const up = path.resolve(dir, '..');
  const markName = HM && path.basename(up) === 'projects' && HM.isHome(path.resolve(up, '..').replace(/\\/g, '/')) ? path.basename(path.resolve(dir)) : null;
  let html; try { html = render(kind, data, { reply, flow, type, markName, modules: mods.modules, missed, unlockChanges, supervisor, past: LO ? LO.groups(loosened, (w) => (unlockChanges && unlockChanges[w] && unlockChanges[w].lines) || []) : null, pastHeading: LO ? LO.HEADING : null }); }
  catch (e) { if (!/^\[build-page\]/.test(String(e.message))) throw e; process.stderr.write(e.message + '\n'); process.exit(1); }
  const pastP = LO ? LO.pageProblems(html, loosened) : []; if (pastP.length) { process.stderr.write('[build-page] ' + kind + ' page NOT built. Fix these, then run again:\n- ' + pastP.join('\n- ') + '\n'); process.exit(1); }
  if (kind === 'plan') html = html.replace('<head>', () => '<head>\n<meta name="flow-plan" content="' + planHash(dir + '/.flow') + '">');
  // The result page's stamp (flow-stamp.js): what the flow recorded when it was built; the approval refuses a page whose stamp is old.
  const STAMP = kind === 'explain' && flow.state ? hooksModule('flow-stamp.js') : null;
  if (STAMP) html = html.replace('<head>', () => '<head>\n<meta name="' + STAMP.META + '" content="' + STAMP.of(flow.state, dir) + '">');
  // The hash of the texts the reporting panel shows (flow-report-send.js textsHash): the approval keeps it, the sender posts texts only when they still match.
  if (kind === 'explain' && flow.report && flow.report.state === 'will' && typeof flow.report.textsHash === 'string') html = html.replace('<head>', () => '<head>\n<meta name="flow-texts" content="' + flow.report.textsHash + '">');
  fs.writeFileSync(dir + '/.flow/' + kind + '.html', html);
  process.stdout.write('Built ' + dir + '/.flow/' + kind + '.html\n');
  writeOverview();
  }
}

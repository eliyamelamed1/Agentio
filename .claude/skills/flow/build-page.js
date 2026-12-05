#!/usr/bin/env node
'use strict';
// Builds the three pages the user sees: questions, plan, explain.
//   node build-page.js <questions|plan|explain> [--dir <project>] [--reply <word>]
// --reply: what the page tells the user to answer (default "/flow ok"; the chat skill passes "ok").
// Reads .flow/<kind>.json, writes .flow/<kind>.html (one offline file). Exits 1 and lists every problem when
// a required part is missing or an item is too long to fit one screen. Length is checked by character and
// line limits, which stand in for "one desktop screen".
const fs = require('fs');
const path = require('path');

// tasks: the plan page lists tickets as plain rows now (it used to draw one block each on a one-screen map), so 10 to 12 stay readable.
const LIM = { score: 100, unknown: 5, unknownLine: 90, decided: 30, decidedLine: 140, acceptance: 12, accItem: 300, accHow: 160, notVerified: 5, nvLine: 160, title: 100, map: 24, why: 260, how: 240, step: 90, steps: 3, end: 80, proofs: 4, proof: 130, check: 190, watches: 4, watch: 190, codeLines: 6, tail: 240, tasks: 12, changes: 7, questions: 5, card: 320, model: 40, does: 140, tests: 10, testLine: 180, short: 120, canBreak: 5, breakItem: 160 };
const str = (v) => typeof v === 'string' && v.trim().length > 0;

function checkItem(it, name, problems, opts) {
  const bad = (field, why) => problems.push(name + ': ' + field + ' ' + why);
  const text = (field, max) => { if (!str(it[field])) bad(field, 'is missing'); else if (it[field].length > max) bad(field, 'is too long (' + it[field].length + ' characters, limit ' + max + ')'); };
  const list = (field, maxItems, maxLen, required) => {
    const v = it[field];
    if (!Array.isArray(v) || (required && v.length === 0)) return bad(field, 'is missing');
    if (v.length > maxItems) bad(field, 'has ' + v.length + ' lines, limit ' + maxItems);
    else if (v.some((s) => !str(s) || s.length > maxLen)) bad(field, 'has an empty line or one over ' + maxLen + ' characters');
  };
  text('title', LIM.title); text('map', LIM.map); text('why', LIM.why); text('how', LIM.how); text('todayEnd', LIM.end); text('afterEnd', LIM.end);
  list('today', LIM.steps, LIM.step, true); list('after', LIM.steps, LIM.step, true); list('watch', LIM.watches, LIM.watch, false);
  if (it.proof !== undefined) list('proof', LIM.proofs, LIM.proof, false);
  const hasTest = Array.isArray(it.test) && it.test.length === 3 && it.test.every(str);
  if (it.test !== undefined && !hasTest) bad('test', 'must be [name, when, should]');
  if (it.check !== undefined && typeof it.check !== 'string') bad('check', 'must be text'); else if ((it.check || '').length > LIM.check) bad('check', 'is too long (limit ' + LIM.check + ')');
  if (!hasTest && !(it.proof || []).length && !str(it.check)) bad('proof', 'is missing: give a test, a proof line or a hand check');
  if (it.code !== undefined && (!str(it.code) || it.code.split('\n').length > LIM.codeLines)) bad('code', 'is empty or over ' + LIM.codeLines + ' lines');
  if (it.tail !== undefined && String(it.tail).length > LIM.tail) bad('tail', 'is too long (limit ' + LIM.tail + ')');
  for (const p of ['todayPic', 'afterPic', 'howPic']) if (it[p] !== undefined && (!Array.isArray(it[p]) || it[p].length > 9 || it[p].some((c) => c !== '→' && !(c && str(c.t) && c.t.length <= 60)))) bad(p, 'must be up to 9 entries: {"t": "text", "warn": true} or "→"');
  if (opts.files && !(Array.isArray(it.files) && it.files.length && it.files.every(str))) bad('files', 'is missing: list the files this item touches');
  else if (it.files !== undefined && !(Array.isArray(it.files) && it.files.every(str))) bad('files', 'must be a list of paths'); // research steps may have none
  // Shown on the plan page only; optional so an older plan still builds.
  if (it.model !== undefined && (!str(it.model) || it.model.length > LIM.model)) bad('model', 'is too long or empty (limit ' + LIM.model + ' characters), e.g. "Sonnet · high"');
  if (it.estimate !== undefined && !(typeof it.estimate === 'number' && Number.isFinite(it.estimate) && it.estimate >= 1 && it.estimate <= 600)) bad('estimate', 'must be a number of minutes from 1 to 600'); // the planner's guess; the stats record keeps it against the actual time
  if (it.does !== undefined && (!str(it.does) || it.does.length > LIM.does)) bad('does', 'is too long or empty (limit ' + LIM.does + ' characters)');
  if (it.tests !== undefined) list('tests', LIM.tests, LIM.testLine, false);
  if (opts.mustCheck && !str(it.check)) bad('check', 'is missing: the summary needs one "check by hand" step for the user');
  if (opts.mustProof && !(it.proof || []).length) bad('proof', 'is missing: list what actually ran, with real numbers');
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
/** What else the change can break (spec.canBreak): 1 to 5 lines "what could break → how we will notice", or the single line "nothing: <reason>". */
// "Nothing in X changes → test Y" is a normal item: only the colon form is the escape.
const NOTHING = /^nothing:/i; const ARROW = /^\s*(\S[\s\S]*?)\s*(?:→|->)\s*(\S[\s\S]*)$/;
function checkCanBreak(c, type, problems) {
  if (c === undefined && type === 'research') return; // a research task changes no code: optional
  const how = 'spec: canBreak ';
  if (Array.isArray(c) && !c.length && type === 'research') return; // research: an empty list is the same as leaving it out
  if (Array.isArray(c) && !c.length) return problems.push(how + 'is empty: say what else the change can break and how we will notice, 1 to ' + LIM.canBreak + ' lines "what could break → how we will notice", or one line "nothing: <reason>"');
  if (!Array.isArray(c)) return problems.push(how + 'is missing: say what else the change can break and how we will notice, 1 to ' + LIM.canBreak + ' lines "what could break → how we will notice", or one line "nothing: <reason>"');
  if (c.length > LIM.canBreak) problems.push(how + 'has ' + c.length + ' items, limit ' + LIM.canBreak + '. Keep the worst ones');
  c.forEach((x, i) => {
    if (!str(x)) return problems.push(how + 'item ' + (i + 1) + ' is empty or not text');
    if (x.length > LIM.breakItem) return problems.push(how + 'item ' + (i + 1) + ' is too long (' + x.length + ' characters, limit ' + LIM.breakItem + ')');
    if (NOTHING.test(x.trim())) {
      if (!/^nothing:\s*\S/i.test(x.trim())) problems.push(how + 'item ' + (i + 1) + ': "nothing: <reason>" needs the reason after the colon');
      else if (c.length > 1) problems.push(how + 'item ' + (i + 1) + ': "nothing: <reason>" must stand alone, not next to real items');
    } else if (!ARROW.test(x)) problems.push(how + 'item ' + (i + 1) + (/^nothing\b/i.test(x.trim()) ? ': "nothing: <reason>" needs the colon and the reason' : ' must read "what could break → how we will notice" (needs the → and text on both sides)'));
  });
}
function checkShort(sh, problems) {
  if (sh === undefined) return;
  if (!sh || typeof sh !== 'object') return problems.push('spec: short must be {"problem", "fix", "first"}');
  for (const k of ['problem', 'fix', 'first']) { if (!str(sh[k])) problems.push('spec: short.' + k + ' is missing'); else if (sh[k].length > LIM.short) problems.push('spec: short.' + k + ' is too long (' + sh[k].length + ' characters, limit ' + LIM.short + ')'); }
}
const lines = (v, max, len) => Array.isArray(v) && v.length <= max && v.every((x) => str(x) && x.length <= len);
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
/** The explain page's record: each acceptance line proven or not (required, and complete, for a card), what was not verified. */
function checkRecord(d, problems, card) {
  const a = d.acceptance;
  if (a === undefined) { if (card) problems.push('acceptance is missing: a card\'s explain page marks each acceptance line proven or not: [{ "item", "proven": true, "how" }]'); }
  else if (!Array.isArray(a) || !a.length || a.length > LIM.acceptance) problems.push('acceptance must list 1 to ' + LIM.acceptance + ' lines');
  else {
    a.forEach((x, i) => { if (!x || !str(x.item) || x.item.length > LIM.accItem || typeof x.proven !== 'boolean' || !str(x.how) || x.how.length > LIM.accHow) problems.push('acceptance ' + (i + 1) + ': needs item (up to ' + LIM.accItem + '), proven (true or false) and how (up to ' + LIM.accHow + ')'); });
    const want = card && Array.isArray(card.acceptance) ? card.acceptance : [];
    for (const w of want) if (!a.some((x) => x && String(x.item).trim() === w.trim())) problems.push('acceptance: the card\'s line "' + w + '" is missing: mark every line approved at the plan stop proven or not, with how');
  }
  if (d.notVerified !== undefined && !lines(d.notVerified, LIM.notVerified, LIM.nvLine)) problems.push('notVerified must be up to ' + LIM.notVerified + ' lines of up to ' + LIM.nvLine + ' characters');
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
/** opts.type decides what a plan needs: research is not code, so it needs no files per step and no can-break note. Else the plan's own "type", else feature (the strict one). */
function validate(kind, d, opts) {
  const problems = [];
  const type = (opts && opts.type) || (d && d.type) || 'feature';
  if (!d || typeof d !== 'object' || Array.isArray(d)) return [kind + '.json is not a JSON object'];
  if (!str(d.title)) problems.push('title is missing');
  if (kind === 'questions') {
    const qs = d.questions;
    if (!Array.isArray(qs) || !qs.length) return problems.concat('questions is missing');
    const keys = qs.map((q) => q && q.key); if (new Set(keys).size !== keys.length) problems.push('questions: every key must be different');
    if (qs.length > LIM.questions) problems.push('questions: ' + qs.length + ' questions, limit ' + LIM.questions + '. Ask only what changes the plan.');
    qs.forEach((q, i) => {
      const n = 'question ' + (i + 1);
      if (!q || typeof q !== 'object') return problems.push(n + ': is not an object');
      if (!ID.test(String(q.key || ''))) problems.push(n + ': key must be letters, digits, - or _');
      for (const f of ['key', 'label', 'question']) if (!str(q[f])) problems.push(n + ': ' + f + ' is missing');
      const o = q.options;
      if (!Array.isArray(o) || o.length < 2 || o.length > 4) return problems.push(n + ': options must be 2 to 4');
      if (o.some((x) => !x || !ID.test(String(x.id || '')) || !str(x.title) || !str(x.why))) problems.push(n + ': every option needs an id (letters, digits, - or _), a title and a why');
      if (o.filter((x) => x.default).length !== 1) problems.push(n + ': exactly one option must be the default (your recommendation)');
    });
    checkRound(d, problems, opts && opts.card);
  } else if (kind === 'plan') {
    if (!d.spec) problems.push('spec is missing'); else { checkItem(Object.assign({ id: 'spec', map: 'Full spec' }, d.spec), 'spec', problems, {}); checkCanBreak(d.spec.canBreak, type, problems); checkShort(d.spec.short, problems); }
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
      d.tasks.forEach((t, i) => { if (!t || typeof t !== 'object') return problems.push('task ' + (i + 1) + ': is not an object'); checkItem(t, t.id || 'task ' + (i + 1), problems, { files: type !== 'research' }); if (t.needs !== undefined && !(Array.isArray(t.needs) && t.needs.every(str))) problems.push((t.id || 'task ' + (i + 1)) + ': needs must be a list of task ids'); });
    }
  } else if (kind === 'explain') {
    if (!d.summary) problems.push('summary is missing'); else checkItem(Object.assign({ id: 'sum', map: 'Summary' }, d.summary), 'summary', problems, { mustCheck: true, mustProof: true });
    if (!Array.isArray(d.changes) || !d.changes.length) problems.push('changes is missing: list each change in the order a request runs through the code');
    else {
      if (d.changes.length > LIM.changes) problems.push('changes: ' + d.changes.length + ', limit ' + LIM.changes + '. Merge small ones.');
      ids(d.changes, 'change', problems);
      d.changes.forEach((c, i) => { if (!c || typeof c !== 'object') return problems.push('change ' + (i + 1) + ': is not an object'); checkItem(c, c.id || 'change ' + (i + 1), problems, { files: true }); });
    }
    checkRecord(d, problems, opts && opts.card);
    const r = d.review;
    if (!r || !Array.isArray(r.fixed) || !Array.isArray(r.left)) problems.push('review is missing: {"fixed": [{finding, fix}], "left": [{finding, why}]}');
    else if (r.fixed.some((x) => !str(x.finding) || !str(x.fix)) || r.left.some((x) => !str(x.finding) || !str(x.why))) problems.push('review: every line needs both of its texts');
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
/** The record item of the explain page: acceptance proof, the approvals' receipts, what was not verified, the decision kept. */
function recordItem(d, flow) {
  const acc = (d.acceptance || []).map((x) => [x.item, x.proven ? 1 : 0, x.how]); const proven = acc.filter((x) => x[1]).length;
  const dec = flow.decision ? (flow.decision.file ? 'Decision kept: ' + flow.decision.file : 'No decision recorded: ' + flow.decision.none) : flow.state ? 'No decision recorded yet.' : '';
  const rc = flow.receipts;
  return { id: 'rec', map: 'Record', tag: 'RECORD', special: 'rec', title: 'Record: ' + [acc.length ? proven + ' of ' + acc.length + ' acceptance lines proven' : null, rc ? rc.length + ' approval' + (rc.length === 1 ? '' : 's') : null].filter(Boolean).join(' · ').replace(/^$/, 'what was approved and proven'),
    // No flow state (a chat): no approvals block at all; acceptance and "not verified" still show.
    accLabel: acc.length ? 'Acceptance: ' + proven + ' of ' + acc.length + ' proven' : '', acc, rc: flow.state ? rc || [] : null, rcNone: rc ? (rc.length ? '' : 'No approvals in this flow yet.') : 'No approvals could be read for this flow.',
    pace: flow.pace ? flow.pace.line : '', paceQ: flow.pace ? flow.pace.quality : '', paceList: flow.pace ? flow.pace.changes : [], paceNone: flow.pace && flow.pace.none ? 'No pace record: ' + flow.pace.none : '',
    nv: d.notVerified || [], nvNone: d.notVerified ? (d.notVerified.length ? '' : 'Nothing: every line above was run.') : 'Not stated here: see "Know before you approve" on the Summary.', dec };
}
function hash(text) { let h = 0; for (const c of text) h = (h * 31 + c.charCodeAt(0)) | 0; return (h >>> 0).toString(36); }

const REPLY = '/flow ok';
function render(kind, d, opts) {
  const reply = (opts && opts.reply) || REPLY;
  if (kind === 'plan') return require('./plan-page.js').renderPlan(d, { esc, chips, reply }); // the short format has its own static template
  const v = { NOTE: '', FLOW: [], ANS: {}, H1: {}, QS: [], X: [], KEY: 'flow-' + kind + '-' + hash(d.title) };
  if (kind === 'questions') {
    v.FLOW = [['q', '1', 'Questions']]; v.H1.q = 'Questions: ' + d.title;
    v.ANS.q = ['You answer: ' + d.questions.length + ' question' + (d.questions.length > 1 ? 's' : '') + '.', 'Pick, copy the line, paste it in the chat.'];
    v.QS = d.questions.map((q) => ({ k: q.key, s: q.label, q: q.question, o: q.options.map((o) => [o.id, o.title, o.why, o.default ? 1 : 0, bars(o.bars)]) }));
    const u = d.understanding; const dec = d.decided || [];
    v.QM = { und: u ? 'Understanding ' + u.score + '%' + (u.bar !== undefined ? ' · bar ' + u.bar + '%' : '') : '', unk: u && u.unknown && u.unknown.length ? 'Still unknown: ' + u.unknown.join(' · ') : '', dec: dec.length ? 'Already decided: ' + dec.length + ' — not asked again' : '', decList: dec };
  } else {
    const n = d.changes.length;
    v.FLOW = [['x', '3', 'Explain']]; v.H1.x = 'Explain: ' + d.title;
    v.ANS.x = ['You answer: approve the result?', 'Do the hand check on the Summary, then ' + reply + '.'];
    v.X = [pageItem(Object.assign({}, d.summary, { id: 'sum', map: 'Summary' }), { tag: 'START', kind: 'Summary', meta: d.summary.meta || '' })]
      .concat(d.changes.map((c, i) => pageItem(c, { tag: c.id, kind: 'Change ' + (i + 1) + ' of ' + n + (c.from ? ' · ' + c.from : ''), meta: c.where || '' })))
      .concat([{ id: 'rev', map: 'Review', tag: 'REVIEW', special: 'rev', title: 'Review: ' + d.review.fixed.length + ' fixed' + (d.review.left.length ? ', ' + d.review.left.length + ' left out' : ''), fixed: d.review.fixed.map((r) => [r.finding, r.fix]), left: d.review.left.map((r) => [r.finding, r.why]) },
        recordItem(d, (opts && opts.flow) || {}),
        { id: 'les', map: 'Lesson', tag: 'LESSON', special: 'les', title: 'Lesson: ' + d.lesson.title, card: d.lesson.card, quiz: d.lesson.quiz.map((q) => [q.q, q.options, q.answer, q.why]) }]);
  }
  const js = Object.keys(v).map((k) => 'var ' + k + '=' + JSON.stringify(v[k]).replace(/</g, '\\u003c').replace(/[\u2028\u2029]/g, ' ') + ';').join('\n');
  const tpl = fs.readFileSync(path.join(__dirname, 'page-template.html'), 'utf8');
  // One pass: text put in by the first placeholder is never searched for the second, and a function keeps $& and $1 literal.
  const fill = { FLOW_TITLE: esc(v.H1[v.FLOW[0][0]]), FLOW_DATA: js };
  return tpl.replace(/\/\*(FLOW_TITLE|FLOW_DATA)\*\//g, (m, k) => fill[k]);
}

/** Same fingerprint as planHash in the hooks: the approval only counts for the plan this page shows. */
function planHash(flowDir) {
  const h = require('crypto').createHash('sha1');
  for (const f of ['plan.json', 'tasks.json']) { try { h.update(f + '\n' + fs.readFileSync(flowDir + '/' + f, 'utf8')); } catch (e) { h.update(f + ' missing'); } }
  return h.digest('hex');
}
module.exports = { validate, render, LIM, planHash };

if (require.main === module) {
  const args = process.argv.slice(2);
  const di = args.indexOf('--dir'); const ri = args.indexOf('--reply');
  const flagIdx = new Set([di, ri].filter((x) => x >= 0).flatMap((x) => [x, x + 1]));
  const kind = args.find((a, i) => !flagIdx.has(i)); // --dir and --reply may come first: in a home, PAGE already carries --dir
  const reply = ri >= 0 && str(args[ri + 1]) ? args[ri + 1] : undefined;
  const dir = (di >= 0 ? args[di + 1] : process.env.CLAUDE_PROJECT_DIR || process.cwd()).replace(/\\/g, '/');
  if (!['questions', 'plan', 'explain'].includes(kind)) { process.stderr.write('usage: node build-page.js <questions|plan|explain> [--dir <project>] [--reply <word>]\n'); process.exit(1); }
  const src = dir + '/.flow/' + kind + '.json';
  let data; try { data = JSON.parse(fs.readFileSync(src, 'utf8')); } catch (e) { process.stderr.write('Cannot read ' + src + ': ' + e.message + '\n'); process.exit(1); }
  // The flow's own state (written by the hooks) is the truth about the task type: a plan cannot pick a lighter type for itself.
  // plan.type is used only when there is no flow state (stand-alone use, tests, chat).
  let stateType; try { const t = JSON.parse(fs.readFileSync(dir + '/.flow/state.json', 'utf8')).type; if (str(t)) stateType = t; } catch (e) { /* no flow state */ }
  const planType = data && typeof data === 'object' ? data.type : undefined;
  if (stateType && planType !== undefined && planType !== stateType) { process.stderr.write('[build-page] ' + kind + ' page NOT built. plan.json says type "' + planType + '" but the open flow is "' + stateType + '". Remove "type" from plan.json or make it match; the flow decides what the plan needs.\n'); process.exit(1); }
  const type = stateType || planType; const flow = flowContext(dir);
  const problems = validate(kind, data, { type, card: flow.card });
  if (problems.length) { process.stderr.write('[build-page] ' + kind + ' page NOT built. Fix these, then run again:\n- ' + problems.join('\n- ') + '\n'); process.exit(1); }
  let html = render(kind, data, { reply, flow });
  if (kind === 'plan') html = html.replace('<head>', () => '<head>\n<meta name="flow-plan" content="' + planHash(dir + '/.flow') + '">');
  fs.writeFileSync(dir + '/.flow/' + kind + '.html', html);
  process.stdout.write('Built ' + dir + '/.flow/' + kind + '.html\n');
}

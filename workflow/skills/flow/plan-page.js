'use strict';
// The plan page in the short layout the owner approved (7 Dec): Today, Problem, Fix (each a paragraph, Today and Fix with a small
// picture of the parts, + added and ~ changed), What we change (by area, one line per part), Spec and tickets (one line, then one
// row per ticket: model, effort, minutes of agent work). A "?" beside each part puts "Not clear to me: <part>" into the answer;
// "Copy my answer" copies it. No tests and no "done when" on this page: the result page proves each agreed line. The agreed lines,
// what else could break and each ticket's detail (with the tests and generated files no task lists) stay in one folded "More" at the end. A Repo overview tab shows overview.html
// when the project has a modules.json. Plain HTML: it reads without the script; the script only drives the tabs, the "?" and the copy.
const fs = require('fs'); const path = require('path');

const first = (t) => { const m = /^(.*?[.!?])(\s|$)/.exec(String(t || '')); return m ? m[1] : String(t || ''); };
/** "what could break → how we will notice" split in two; "nothing: reason" stays whole. */
const splitBreak = (s) => { const m = /^([\s\S]*?)\s*(?:→|->)\s*([\s\S]*)$/.exec(s); return m && !/^nothing:/i.test(s) ? [m[1], m[2]] : [s]; };
// The model table (team/lib.js): beside this file in the chat pack, under .claude/team/ once installed, team/ in the kit's sources.
const TEAM = (() => { for (const p of [path.join(__dirname, 'team', 'lib.js'), path.join(__dirname, '..', '..', 'team', 'lib.js'), path.join(__dirname, '..', '..', '..', 'team', 'lib.js')]) if (fs.existsSync(p)) return require(p); return null; })();
/** The model a ticket runs on: its own, else the table's row for its kind or size (team/lib.js modelFor). */
const modelOf = (t) => t.model || (TEAM ? TEAM.label(TEAM.modelFor(t)) : '');
/** 45 min, 4h25 (minutes in). */
const mins = (n) => (n < 60 ? Math.round(n) + ' min' : Math.floor(n / 60) + 'h' + String(Math.round(n % 60)).padStart(2, '0'));
/** The whole job's estimate: its own number, else the tasks added up; null when no task has one. */
const jobEstimate = (d) => (typeof d.estimate === 'number' ? d.estimate : (d.tasks || []).every((t) => typeof t.estimate === 'number') && (d.tasks || []).length ? d.tasks.reduce((n, t) => n + t.estimate, 0) : null);
/** The words a picture draws as arrows, not as parts. */
/** The size gate (docs/decisions/0036): a plan over SIZE.min minutes of agent work or SIZE.lines changed lines splits into `parts`, each a
 *  stacked pull request of at most that size. `lines` is the planner's estimate of changed lines (optional, for the whole job and per part). */
const SIZE = { min: 60, lines: 400 };
const num = (x, hi) => typeof x === 'number' && Number.isFinite(x) && x >= 1 && x <= hi;
/** The problems of a plan's size and parts. A research plan ships no pull request: only its parts' shape is checked. */
function sizeProblems(d, type) {
  const P = []; const T = Array.isArray(d.tasks) ? d.tasks.filter((t) => t && t.id) : []; const ids = new Set(T.map((t) => t.id));
  if (d.lines !== undefined && !num(d.lines, 99999)) P.push('plan: lines must be a number of changed lines from 1 to 99999 (the whole job)');
  const est = jobEstimate(d); const big = (typeof est === 'number' && est > SIZE.min) || (num(d.lines, 99999) && d.lines > SIZE.lines);
  if (d.parts === undefined) {
    if (big && type !== 'research') P.push('too big: split into parts of at most ' + SIZE.min + ' min / ' + SIZE.lines + ' lines (this plan: ' + (typeof est === 'number' ? Math.round(est) + ' min' : 'no estimate') + (num(d.lines, 99999) ? ', ' + d.lines + ' lines' : '') + '). Add "parts": [{title, tasks, estimate, lines}], one stacked pull request each.');
    return P;
  }
  if (!Array.isArray(d.parts) || d.parts.length < 2) return P.concat('parts: a list of 2 parts or more ({title, tasks, estimate, lines}); a plan that fits one pull request leaves parts out');
  const seen = new Map();
  d.parts.forEach((p, i) => {
    const n = 'part ' + (i + 1);
    if (!p || typeof p !== 'object') return P.push(n + ': is not an object');
    if (typeof p.title !== 'string' || !p.title.trim() || p.title.length > 100) P.push(n + ': title is missing (one line, up to 100)');
    if (!num(p.estimate, SIZE.min)) P.push(n + ': estimate must be minutes from 1 to ' + SIZE.min + ' (too big: split it again)');
    if (!num(p.lines, SIZE.lines)) P.push(n + ': lines must be changed lines from 1 to ' + SIZE.lines + ' (too big: split it again)');
    if (!Array.isArray(p.tasks) || !p.tasks.length) return P.push(n + ': tasks is missing: the ids of the tasks this part builds');
    for (const id of p.tasks) {
      if (!ids.has(id)) P.push(n + ': task ' + id + ' is not a task of this plan');
      else if (seen.has(id)) P.push(n + ': task ' + id + ' is in part ' + (seen.get(id) + 1) + ' already');
      else seen.set(id, i);
    }
  });
  for (const t of T) {
    if (!seen.has(t.id)) { P.push(t.id + ': in no part: put every task in one part'); continue; }
    for (const x of Array.isArray(t.needs) ? t.needs : []) if (seen.has(x) && seen.get(x) > seen.get(t.id)) P.push(t.id + ' (part ' + (seen.get(t.id) + 1) + ') needs ' + x + ', which is built later in part ' + (seen.get(x) + 1) + ': a part stacks on the parts before it only');
  }
  return P;
}

const ARROWS = ['→', '←', '⇄', '↔', '↳', '↓', '↑'];
const MARK = { '+': ['new', '+ ', 'added'], '~': ['ch', '~ ', 'changed'], '-': ['del', '− ', 'removed'] };

/** A task's `files` split in whole folders (a glob ending with /** or /*) and single files, each in the plan's order. */
const FOLDER = /\/\*\*?$/;
function filesOf(t) {
  const all = Array.isArray(t.files) ? t.files.filter((f) => typeof f === 'string' && f.trim()) : [];
  return { folders: all.filter((f) => FOLDER.test(f.trim())), files: all.filter((f) => !FOLDER.test(f.trim())) };
}

/** A task's files as plain paths: "dir/**" and any glob reach everything under the part before the first wildcard. */
const reach = (f) => { const x = String(f).trim().replace(/\\/g, '/').replace(/^\.\//, ''); const g = x.search(/[*?[{]/); return g < 0 ? { p: x, dir: false } : { p: x.slice(0, g).replace(/\/[^/]*$/, '').replace(/\/$/, ''), dir: true }; };
const under = (a, b) => b.dir && (b.p === '' || a.p === b.p || a.p.startsWith(b.p + '/'));
const clash = (a, b) => a.p === b.p || under(a, b) || under(b, a);
/** Waves: tasks that can run at the same time. A task goes in the first wave after every task it `needs` where no task shares a
 *  file with it (a folder entry shares every file under it). Returns { waves: [[id]], of: {id: n}, problems }; problems when a
 *  `needs` names an unknown task or itself, or the needs go round in a circle (then no waves). */
function waves(tasks) {
  const T = (Array.isArray(tasks) ? tasks : []).filter((t) => t && typeof t === 'object' && t.id);
  const byId = new Map(T.map((t) => [t.id, t])); const problems = [];
  const needs = (t) => (Array.isArray(t.needs) ? t.needs : []);
  for (const t of T) for (const n of needs(t)) if (n === t.id) problems.push(t.id + ': needs itself'); else if (!byId.has(n)) problems.push(t.id + ': needs ' + n + ', which is not a task of this plan');
  const order = []; const mark = new Map();
  const visit = (t, path) => {
    if (mark.get(t.id) === 2) return true; if (mark.get(t.id) === 1) { problems.push('needs go round in a circle: ' + path.concat(t.id).join(' → ') + '. A task cannot wait for itself.'); return false; }
    mark.set(t.id, 1); for (const n of needs(t)) if (n !== t.id && byId.has(n) && !visit(byId.get(n), path.concat(t.id))) return false;
    mark.set(t.id, 2); order.push(t); return true;
  };
  for (const t of T) if (!problems.length) visit(t, []);
  if (problems.length) return { waves: [], of: {}, problems };
  const W = []; const of = {};
  for (const t of order) {
    const fs = (Array.isArray(t.files) ? t.files : []).filter((f) => typeof f === 'string' && f.trim()).map(reach);
    let w = needs(t).reduce((m, n) => Math.max(m, of[n] + 1), 0);
    while (W[w] && W[w].some((o) => o.fs.some((a) => fs.some((b) => clash(a, b))))) w++;
    (W[w] = W[w] || []).push({ id: t.id, fs }); of[t.id] = w;
  }
  return { waves: W.map((x) => x.map((o) => o.id).sort((a, b) => T.indexOf(byId.get(a)) - T.indexOf(byId.get(b)))), of, problems };
}

/** The parts as a stack of pull requests: part 1 on main, each next one on the part before it. Nothing when the plan has no parts. */
function stack(parts, e) {
  if (!Array.isArray(parts) || parts.length < 2) return '';
  const m = parts.length;
  return '<div class="waves" id="parts"><b class="lb">Stacked pull requests, merged in order</b><ol>' + parts.map((p, i) => '<li data-part="' + (i + 1) + '">Part ' + (i + 1) + ' of ' + m + ' · ' +
    (i ? 'on part ' + i : 'base main') + ': ' + e(String(p.title || '')) + ' <span class="muted">(' + e([].concat(p.tasks || []).join(', ')) + ' · ~' + Math.round(p.estimate) + ' min · ~' + Math.round(p.lines) + ' lines)</span></li>').join('') + '</ol></div>';
}

function renderPlan(d, { esc, reply, change, overview, missed }) {
  const e = esc; const rp = reply || '/flow ok'; const rpJs = JSON.stringify(rp).replace(/</g, '\\u003c').replace(/[\u2028\u2029]/g, ' ');
  const s = d.spec; const T = d.tasks; const pg = s.page || {}; const sh = s.short || {};

  // A picture of the parts: an optional dotted box (the frame), rows of parts and arrows inside it, rows outside it (pages.md).
  const node = (x) => {
    if (typeof x === 'string') return ARROWS.includes(x) ? '<i>' + e(x) + '</i>' : '<span class="n">' + e(x) + '</span>';
    const m = MARK[x.k]; return m ? '<span class="n ' + m[0] + '" data-mark="' + e(x.k) + '">' + m[1] + e(x.t) + '</span>' : '<span class="n' + (x.warn ? ' hot' : '') + '">' + e(x.t) + '</span>';
  };
  const row = (r) => '<div class="row">' + r.map(node).join('') + '</div>';
  const pic = (p) => {
    if (!p) return '';
    if (Array.isArray(p)) return p.length ? '<div class="arch">' + row(p) + '</div>' : ''; // the older flat list of chips: one row
    const inner = (p.rows || []).map(row).join('');
    return '<div class="arch">' + (p.box ? '<div class="box"><em>' + e(p.box) + '</em>' + inner + '</div>' : inner) +
      ((p.outs || []).length ? '<div class="outs">' + p.outs.map(row).join('') + '</div>' : '') + '</div>';
  };
  const q = (label) => '<button type="button" class="q" aria-pressed="false" data-s="' + e(label) + '" aria-label="' + e(label) + ' is not clear to me">?</button>';
  const part = (cls, id, label, inner) => '<section class="' + cls + '" id="' + id + '"><h2>' + label + '</h2>' + inner + q(label) + '</section>';

  const todayText = pg.today || [(s.today || []).join('. '), s.todayEnd].filter(Boolean).join(' → ');
  const today = part('t', 'today', 'Today', '<p>' + e(todayText) + '</p>' + pic(pg.todayPic || s.todayPic));
  const problem = part('p', 'problem', 'Problem', '<p>' + e(pg.problem || sh.problem || s.why) + '</p>');
  const fixPics = pg.fixPics || [s.howPic, s.afterPic].filter(Boolean);
  const fix = part('f', 'fix', 'Fix', '<p>' + e(pg.fix || sh.fix || s.how) + '</p>' + fixPics.map(pic).join(''));

  // What we change: the planner's list by area; else the repo's modules with the touched boxes marked (build-page.js, modules-svg.js).
  const list = Array.isArray(pg.change) && pg.change.length ? '<div class="wc">' + pg.change.map((a) => '<b class="lb">' + e(a.area) + '</b><ul>' +
    a.items.map((it) => { const m = MARK[it.kind] || MARK['~']; return '<li data-part="' + e(it.kind) + '"><mark>' + m[1] + e(it.name) + '</mark>' + m[2] + ': ' + e(it.what) + '</li>'; }).join('') + '</ul>').join('') + '</div>' : '';
  const what = list || change ? part('w', 'change', 'What we change', list || change) : '';

  const total = jobEstimate(d);
  // What runs at the same time (waves): shown when a wave holds two tasks or more; the build runs them side by side, then one check of all.
  const wv = T.length > 1 ? waves(T) : null; const par = wv && !wv.problems.length && wv.waves.some((w) => w.length > 1);
  const runs = par ? '<div class="waves" id="waves"><b class="lb">What runs at the same time</b><ol>' + wv.waves.map((w, i) => '<li data-wave="' + (i + 1) + '">Wave ' + (i + 1) + ': ' + e(w.join(', ')) + (w.length > 1 ? ' <span class="muted">side by side</span>' : '') + '</li>').join('') +
    '<li data-wave="check">Then one check of all the pieces together</li></ol></div>' : '';
  const tickets = '<ol class="tk">' + T.map((t) => {
    const meta = [par ? 'wave ' + (wv.of[t.id] + 1) : '', modelOf(t), typeof t.estimate === 'number' ? '~' + Math.round(t.estimate) + ' min of agent work' : ''].filter(Boolean).join(' · ');
    const nf = filesOf(t).folders.length;
    return '<li data-ticket="' + e(t.id) + '"><b>' + e(t.id) + '</b><span class="nm">' + e(t.title) + '</span>' + (meta ? '<em' + (typeof t.estimate === 'number' ? ' data-estimate="' + e(t.id) + '"' : '') + '>' + e(meta) + '</em>' : '') + (nf ? '<em class="fo" data-folders="' + nf + '">folders: ' + nf + '</em>' : '') + (typeof t.noTest === 'string' && t.noTest.trim() ? '<span class="muted" data-no-test="' + e(t.id) + '">Not tested: ' + e(t.noTest.trim()) + '</span>' : '') + '</li>';
  }).join('') + '</ol><p class="tot" data-estimate-total>' + (total === null ? 'Whole job: no estimate yet. Ask the planner for one per ticket.' : 'Whole job: ~' + mins(total) + ' of agent work') + '</p>' + runs + stack(d.parts, e);
  const spec = part('s', 'tickets', 'Spec and tickets', '<p>' + e(pg.spec || s.title) + '</p>' + tickets);

  const end = '<div class="end"><code id="reply">' + e(rp) + '</code><button type="button" id="copy">Copy my answer</button></div>' +
    '<p class="hint">Press ? next to a part that is not clear; it goes into your answer.</p>';

  // Folded, after the answer: what the reviewer checks, for a reader who wants it. Never needed to approve.
  const ag = Array.isArray(s.agreed) ? s.agreed : [];
  const brk = Array.isArray(s.canBreak) && s.canBreak.length ? s.canBreak : [];
  // The reach of a ticket: each whole folder as its own entry first, then the single files.
  const filesLine = (t) => { const f = filesOf(t); const all = f.folders.map((x) => x.trim().replace(/\*+$/, '') + ' (whole folder)').concat(f.files); return all.length ? ' <span class="muted">Files: ' + e(all.join(' · ')) + '</span>' : ''; };
  const li = (attr, i, x) => '<li ' + attr + '="' + (i + 1) + '">' + e(x) + '</li>';
  // The tests and generated files no task lists (build-page.js missedFiles), under the ticket whose file they follow from; a note when not checked.
  const ms = missed && Array.isArray(missed.missed) ? missed.missed : []; const notes = missed && Array.isArray(missed.notes) ? missed.notes : [];
  // More than MANY from one source (a file many tests reach) is one line with the count: the full list is in .flow/plan-missed.json.
  const MANY = 3; const one = (m) => '<span class="miss" data-missed="' + e(m.file) + '">Not in the plan: ' + e(m.file) + ' (' + (m.kind === 'test' ? 'covers ' : 'generated from ') + e(m.source) + ')</span>';
  const many = (g) => '<span class="miss" data-missed-many="' + g.length + '">Not in the plan: ' + g.length + (g[0].kind === 'test' ? ' tests that cover ' : ' files generated from ') + e(g[0].source) + ' (the list: .flow/plan-missed.json)</span>';
  const missLine = (t) => { const gs = new Map(); for (const m of ms.filter((x) => x.task === t.id)) { const k = m.kind + '\n' + m.source; gs.set(k, (gs.get(k) || []).concat([m])); }
    return Array.from(gs.values()).map((g) => (g.length > MANY ? many(g) : g.map(one).join(''))).join(''); };
  const more = (ag.length ? '<h3>Agreed behaviour</h3><ul class="dl" id="agreed">' + ag.map((x, i) => li('data-agreed', i, x)).join('') + '</ul>' : '') +
    (brk.length ? '<h3>What else could break</h3><ul class="dl" id="breaks">' + brk.map((x, i) => li('data-break', i, splitBreak(x).join(' → '))).join('') + '</ul>' : '') +
    '<h3>Each ticket</h3>' + notes.map((x) => '<p class="muted" data-missed-note>' + e(x) + '</p>').join('') + T.map((t) => '<p class="dt" data-depth-ticket="' + e(t.id) + '"><b>' + e(t.id) + '</b> ' + e(t.does || first(t.how)) +
      ' <span class="muted">Risk: ' + e(first((t.watch || [])[0]) || 'none listed') + '</span>' + filesLine(t) + missLine(t) + '</p>').join('');
  const fold = '<details id="more"><summary>More: ' + [ag.length ? 'agreed behaviour' : '', brk.length ? 'what else could break' : '', 'each ticket'].filter(Boolean).join(', ') + '</summary>' + more + '</details>';

  // Against a decision or the vision: never folded, the user sees it before approving.
  const ga = Array.isArray(s.against) ? s.against : [];
  const against = ga.length ? '<section id="against"><h2>Goes against what was decided</h2><ul>' + ga.map((x, i) => li('data-against', i, x)).join('') + '</ul></section>' : '';
  const nm = ms.length; const count = nm ? '<p class="hint miss" id="missed" data-missed-count="' + nm + '">' + nm + ' file' + (nm > 1 ? 's' : '') + ' the plan may miss — see the tickets in More</p>' : '';
  const plan = '<main id="pv"' + (overview ? ' role="tabpanel" aria-labelledby="tab-plan"' : '') + '><h1>Plan: ' + e(d.title) + '</h1><p class="hint" id="do">Read the plan, then press Copy my answer and paste it in the chat.</p>' + count + against + today + problem + fix + what + spec + end + fold + '</main>';
  const tabs = overview ? '<div class="tabs" role="tablist"><button type="button" role="tab" id="tab-plan" aria-selected="true" aria-controls="pv">Plan</button>' +
    '<button type="button" role="tab" id="tab-repo" aria-selected="false" aria-controls="rv">Repo overview</button></div>' : '';
  const repo = overview ? '<main id="rv" role="tabpanel" aria-labelledby="tab-repo" hidden><iframe src="overview.html" title="Repo overview"></iframe></main>' : '';
  const script = '<script>(function(){var tabs=[].slice.call(document.querySelectorAll("[role=tab]"));' +
    'tabs.forEach(function(t){t.addEventListener("click",function(){tabs.forEach(function(x){var on=x===t;x.setAttribute("aria-selected",on);document.getElementById(x.getAttribute("aria-controls")).hidden=!on})})});' +
    'var r=document.getElementById("reply"),b=document.getElementById("copy"),qs=[].slice.call(document.querySelectorAll(".q"));' +
    'function draw(){var u=qs.filter(function(x){return x.getAttribute("aria-pressed")==="true"}).map(function(x){return x.getAttribute("data-s")});r.textContent=u.length?"Not clear to me: "+u.join(", "):' + rpJs + '}' +
    'qs.forEach(function(x){x.addEventListener("click",function(){x.setAttribute("aria-pressed",x.getAttribute("aria-pressed")!=="true");draw()})});' +
    'function sel(){var g=document.createRange();g.selectNodeContents(r);var w=getSelection();w.removeAllRanges();w.addRange(g);b.textContent="Selected: press Ctrl+C"}' +
    'b.addEventListener("click",function(){try{navigator.clipboard.writeText(r.textContent).then(function(){b.textContent="Copied"},sel)}catch(x){sel()}setTimeout(function(){b.textContent="Copy my answer"},1800)})})()</script>';

  const fill = { PLAN_TITLE: e('Plan: ' + d.title), PLAN_BODY: tabs + plan + repo + script }; // one pass: a title that looks like a placeholder is never re-scanned
  return fs.readFileSync(path.join(__dirname, 'plan-template.html'), 'utf8').replace(/\/\*(PLAN_TITLE|PLAN_BODY)\*\//g, (m, k) => fill[k]);
}
module.exports = { renderPlan, splitBreak, waves, sizeProblems, SIZE };

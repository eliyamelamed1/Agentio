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
const ARROWS = ['→', '←', '⇄', '↔', '↳', '↓', '↑'];
const MARK = { '+': ['new', '+ ', 'added'], '~': ['ch', '~ ', 'changed'], '-': ['del', '− ', 'removed'] };

/** A task's `files` split in whole folders (a glob ending with /** or /*) and single files, each in the plan's order. */
const FOLDER = /\/\*\*?$/;
function filesOf(t) {
  const all = Array.isArray(t.files) ? t.files.filter((f) => typeof f === 'string' && f.trim()) : [];
  return { folders: all.filter((f) => FOLDER.test(f.trim())), files: all.filter((f) => !FOLDER.test(f.trim())) };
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
  const tickets = '<ol class="tk">' + T.map((t) => {
    const meta = [modelOf(t), typeof t.estimate === 'number' ? '~' + Math.round(t.estimate) + ' min of agent work' : ''].filter(Boolean).join(' · ');
    const nf = filesOf(t).folders.length;
    return '<li data-ticket="' + e(t.id) + '"><b>' + e(t.id) + '</b><span class="nm">' + e(t.title) + '</span>' + (meta ? '<em' + (typeof t.estimate === 'number' ? ' data-estimate="' + e(t.id) + '"' : '') + '>' + e(meta) + '</em>' : '') + (nf ? '<em class="fo" data-folders="' + nf + '">folders: ' + nf + '</em>' : '') + (typeof t.noTest === 'string' && t.noTest.trim() ? '<span class="muted" data-no-test="' + e(t.id) + '">Not tested: ' + e(t.noTest.trim()) + '</span>' : '') + '</li>';
  }).join('') + '</ol><p class="tot" data-estimate-total>' + (total === null ? 'Whole job: no estimate yet. Ask the planner for one per ticket.' : 'Whole job: ~' + mins(total) + ' of agent work') + '</p>';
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
module.exports = { renderPlan, splitBreak };

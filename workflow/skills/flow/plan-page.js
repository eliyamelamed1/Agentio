'use strict';
// The plan page in the short format the owner picked (4 Dec). Everything above the dashed "stop here" line is enough to approve:
// In short (3 rows), the spec shown openly, what else can break (3 rows), the tickets as a plain list. Everything below ("Depth") is
// folded. Written as static HTML on purpose: it reads without a script, and the markup can be checked without a browser.
const fs = require('fs'); const path = require('path');

const SHOWN_BREAKS = 3; // more rows above the line would push the tickets off the first screen
const first = (t) => { const m = /^(.*?[.!?])(\s|$)/.exec(String(t || '')); return m ? m[1] : String(t || ''); };
const clip = (t, n) => (t.length <= n ? t : t.slice(0, n - 1).replace(/\s+\S*$/, '') + '…');
const ICONS = {
  p: '<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>',
  f: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
  r: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/>',
};
/** "what could break → how we will notice" split in two; "nothing: reason" stays whole. */
const splitBreak = (s) => { const m = /^([\s\S]*?)\s*(?:→|->)\s*([\s\S]*)$/.exec(s); return m && !/^nothing:/i.test(s) ? [m[1], m[2]] : [s]; };
// The model table (team/lib.js): beside this file in the chat pack, under .claude/team/ once installed, team/ in the kit's sources.
const TEAM = (() => { for (const p of [path.join(__dirname, 'team', 'lib.js'), path.join(__dirname, '..', '..', 'team', 'lib.js'), path.join(__dirname, '..', '..', '..', 'team', 'lib.js')]) if (fs.existsSync(p)) return require(p); return null; })();
/** The model a ticket runs on: its own, else the table's row for its kind or size (team/lib.js modelFor). */
const modelOf = (t) => t.model || (TEAM ? TEAM.label(TEAM.modelFor(t)) : '');
/** 35m, 1h35 (minutes in). */
const mins = (n) => (n < 60 ? Math.round(n) + 'm' : Math.floor(n / 60) + 'h' + String(Math.round(n % 60)).padStart(2, '0'));
/** The whole job's estimate: its own number, else the tasks added up; null when no task has one. */
const jobEstimate = (d) => (typeof d.estimate === 'number' ? d.estimate : (d.tasks || []).every((t) => typeof t.estimate === 'number') && (d.tasks || []).length ? d.tasks.reduce((n, t) => n + t.estimate, 0) : null);
const doneWhen = (it) => (it.test ? 'when ' + it.test[1] + ', it should ' + it.test[2] + '.' : it.check || (it.proof || [])[0] || it.afterEnd || '');

function renderPlan(d, { esc, chips, reply, change }) {
  const e = esc; const rp = reply || '/flow ok'; const rpJs = JSON.stringify(rp).replace(/</g, '\\u003c').replace(/[\u2028\u2029]/g, ' '); const s = d.spec; const T = d.tasks; const t0 = T[0] || {};
  const ul = (cls, a) => '<ul class="' + cls + '">' + a.map((x) => '<li>' + e(x) + '</li>').join('') + '</ul>';
  const sh = s.short || {};
  const rows = [['p', 'Problem', 'problem', sh.problem || clip(first(s.why), 120)], ['f', 'Fix', 'fix', sh.fix || clip(first(s.how), 120)], ['r', 'First result', 'first', sh.first || (t0.id ? t0.id + ': ' + t0.afterEnd : '')]];
  const short = '<section id="short"><h3>In short</h3><ul class="tl">' + rows.map(([c, label, key, text]) =>
    '<li class="' + c + '" data-short="' + key + '"><svg viewBox="0 0 24 24" aria-hidden="true">' + ICONS[c] + '</svg><span class="k">' + label + '</span><span class="v">' + e(text) + '</span></li>').join('') + '</ul></section>';

  // The behaviour the user confirmed on the questions page, word for word: the first thing to check before approving.
  const ag = Array.isArray(s.agreed) ? s.agreed : [];
  const agreed = ag.length ? '<section id="agreed"><h3>Agreed behaviour</h3><ul class="ag">' + ag.map((x, i) => '<li data-agreed="' + (i + 1) + '">' + e(x) + '</li>').join('') + '</ul></section>' : '';
  const row = (c, key, label, inner) => '<div class="' + c + '" data-spec="' + key + '"><span class="lb">' + label + '</span><span>' + inner + '</span></div>';
  const done = (s.proof || []).length ? ul('', s.proof) + (s.check ? '<p class="muted">By hand: ' + e(s.check) + '</p>' : '') : e(doneWhen(s));
  const spec = '<section id="spec"><h3>The spec: ' + e(s.title) + '</h3><div class="st">' +
    row('s1', 'solve', 'What we solve', e(s.why)) +
    row('s2', 'today', 'Today', e((s.today || []).join(' · ')) + ' → <b>' + e(s.todayEnd) + '</b>' + (chips(s.todayPic) || '')) +
    row('s3', 'suggest', 'What I suggest', e(s.how) + (chips(s.howPic) || '')) +
    row('s4', 'after', 'After', e((s.after || []).join(' · ')) + ' → <b>' + e(s.afterEnd) + '</b>' + (chips(s.afterPic) || '')) +
    row('s5', 'done', 'Done when', done) +
    row('s6', 'not', 'Not doing', s.tail ? e(s.tail) : '<span class="muted">Nothing listed.</span>') + '</div></section>';

  // The repo's modules with the boxes the tickets' files touch marked + or ~ (build-page.js, modules-svg.js); a line when there is no modules.json.
  const what = change ? '<section id="change"><h3>What we change</h3>' + change + '</section>' : '';

  const brk = Array.isArray(s.canBreak) && s.canBreak.length ? s.canBreak : null;
  const brkRow = (x, attr, i) => { const p = splitBreak(x); return '<li ' + attr + '="' + i + '"' + (p.length === 1 ? ' class="one"' : '') + '>' + (p.length === 1 ? e(p[0]) : '<span class="bw">' + e(p[0]) + '</span><span class="ba">→</span><span class="bn">' + e(p[1]) + '</span>') + '</li>'; };
  const breaks = brk ? '<section id="breaks"><h3>What else could break</h3><ul class="bk">' + brk.slice(0, SHOWN_BREAKS).map((x, i) => brkRow(x, 'data-break', i + 1)).join('') + '</ul>' +
    (brk.length > SHOWN_BREAKS ? '<p class="muted bk-more">' + (brk.length - SHOWN_BREAKS) + ' more in Depth</p>' : '') + '</section>' : '';

  const tickets = '<section id="tickets"><h3>The ' + T.length + ' ticket' + (T.length > 1 ? 's' : '') + ', in build order</h3><ol class="tk">' + T.map((t) =>
    '<li data-ticket="' + e(t.id) + '"><span class="id">' + e(t.id) + '</span><span class="nm">' + e(t.title) + '</span>' + (modelOf(t) ? '<span class="chip mdl">' + e(modelOf(t).split(' ')[0]) + '</span>' : '<span></span>') + (typeof t.estimate === 'number' ? '<span class="est" data-estimate="' + e(t.id) + '">~' + mins(t.estimate) + '</span>' : '<span></span>') + '</li>').join('') + '</ol>' +
    '<div class="est-total" data-estimate-total>' + (jobEstimate(d) === null ? 'Whole job: no estimate yet. Ask the planner to fill one per ticket and for the whole job.' : 'Whole job: ~' + mins(jobEstimate(d)) + ' of work, not counting your time') + '</div></section>';

  const stop = '<div class="cut" data-stop role="separator">Stop here: you can approve now. Below is depth, if you want it.</div>';

  const ticketDepth = T.map((t) => '<div class="dt" data-depth-ticket="' + e(t.id) + '"><p><b>' + e(t.id) + ' · ' + e(t.title) + '</b> <span class="muted">' + e([modelOf(t), t.size ? 'size ' + t.size : '', (t.needs || []).length ? 'needs ' + t.needs.join(', ') : ''].filter(Boolean).join(' · ')) + '</span></p><div class="st">' +
    '<div class="s3"><span class="lb">Does</span><span>' + e(t.does || first(t.how)) + '</span></div>' +
    '<div class="s4"><span class="lb">Done when</span><span>' + e(doneWhen(t)) + '</span></div>' +
    '<div class="s1"><span class="lb">Risk</span><span>' + e(first((t.watch || [])[0]) || 'None listed.') + '</span></div></div></div>').join('');
  const risks = (s.watch || []).concat(T.filter((t) => (t.watch || []).length).map((t) => t.id + ': ' + first(t.watch[0])));
  const verified = (s.proof || []).concat(s.check ? ['By hand: ' + s.check] : []);
  const fold = (title, inner) => '<details><summary>' + title + '</summary>' + inner + '</details>';
  const depth = '<section id="depth"><h3>Depth</h3>' + fold('Each ticket: what it does, done when, risk', ticketDepth) + // no tests list: the user trusts the review with tests; the result page proves each agreed line

    (brk ? fold('What else could break (' + brk.length + ')', '<ul class="bk">' + brk.map((x, i) => brkRow(x, 'data-break-depth', i + 1)).join('') + '</ul>') : '') +
    fold('Risks', ul('dl', risks.length ? risks : ['None listed.'])) + fold('How the whole thing is verified', verified.length ? ul('dl', verified) : '<p class="muted">Nothing listed.</p>') + '</section>';

  const note = '<label class="note"><span class="lb">Anything to change? (optional)</span><textarea id="note" rows="3"></textarea></label>' +
    '<div class="reply"><code id="reply">' + e(rp) + '</code><button type="button" id="copy">Copy my reply</button></div>' +
    '<script>var n=document.getElementById("note"),r=document.getElementById("reply"),b=document.getElementById("copy");' +
    'n.addEventListener("input",function(){r.textContent=n.value.trim()||' + rpJs + '});' +
    'b.addEventListener("click",function(){try{navigator.clipboard.writeText(r.textContent).then(function(){b.textContent="Copied"},function(){b.textContent="Select and copy"})}catch(x){b.textContent="Select and copy"}})</script>';

  const body = '<h1>Plan: ' + e(d.title) + '</h1><p class="need"><b>Need you:</b> approve the plan. Reply <b>' + e(rp) + '</b>, or write what to change in the box at the bottom.</p>' +
    agreed + short + spec + what + breaks + tickets + stop + depth + note;
  const fill = { PLAN_TITLE: e('Plan: ' + d.title), PLAN_BODY: body }; // one pass: a title that looks like a placeholder is never re-scanned
  return fs.readFileSync(path.join(__dirname, 'plan-template.html'), 'utf8').replace(/\/\*(PLAN_TITLE|PLAN_BODY)\*\//g, (m, k) => fill[k]);
}
module.exports = { renderPlan, splitBreak };

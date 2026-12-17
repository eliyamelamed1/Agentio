'use strict';
// The result page, built from explain.json data (pages.md "explain.json") through the parts:
//   resultPage(data, ctx) -> full HTML.   data = explain.json, plus optional "screens" ({desktop, phone, before: {desktop, phone}}: paths of
//   png files). ctx (all optional) = what build-page.js render() takes (reply, markName, flow, type, unlockChanges, supervisor, past,
//   pastHeading) plus dir (where the screens paths are read; a path outside it is left out), stamp (the flow-result meta, 64 hex) and
//   loosened (the records the page must show; a page that leaves one out is refused, as build-page.js does).
// The parts the system checks are NOT built twice: the items (past a rule, supervisor, needs you, extras, unlocks, the review, the
//   summary, the changes, the record, the lesson) and the leading note come from build-page.js render(), which writes them as the data lines
//   `var NOTE=...;` and `var X=[...];`. This page parses those two lines, draws every item in the approved look, and writes the very same
//   two lines into its own head-less data script, so the hooks and their tests read the same bytes. Retiring build-page.js means moving
//   its item assembly (render(), the `else` branch of kind explain) next to this file and keeping both lines.
// Left: the page marks (first), the note, the system's parts that need the user (past a rule, supervisor, needs you, extras, unlocks),
//   Understand (Task, Now), Act (Try it), Check (Problems found). Right: Before -> After (only when screens can be read), Proven / Not checked
//   with Promises, What changed, Record (approvals, reporting, pace, improve), Lesson. Foot: Not approved, Approve ("/flow ok" is copied).
//   Nav: stage Result, Interview, Plan and Build done.
const fs = require('fs');
const path = require('path');
const { esc, sectionHeader, table, shell } = require('./index.js');
const { validate } = require('./validate.js');
const B = require('../build-page.js');

const REPLY = '/flow ok';
const STAMP_RE = /^[0-9a-f]{64}$/;
const SCREEN_VIEWS = ['desktop', 'phone'];
const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' };
const ARROW = '\u2192';
const LEAD = ['past', 'sup', 'park', 'ext', 'unl'];
const LABEL_SEP = ' \u00b7 ';

const icon = (inner) => '<svg class="i" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + inner + '</svg>';
const I = {
  task: '<circle cx="8" cy="8" r="6"/><circle cx="8" cy="8" r="2.5"/>', now: '<path d="M2.5 8h10M9 4.5L12.5 8 9 11.5"/>',
  try: '<circle cx="8" cy="8" r="6"/><path d="M6.6 5.6l4 2.4-4 2.4z"/>',
  bug: '<rect x="4.5" y="5" width="7" height="8" rx="3.5"/><path d="M8 5V3M5.5 3.5l1.3 1.6M10.5 3.5L9.2 5.1M4.5 9H2.5M11.5 9h2M4.8 11.8l-1.6 1M11.2 11.8l1.6 1"/>',
  ok: '<circle cx="8" cy="8" r="6"/><path d="M5.5 8.1l1.8 1.8 3.3-3.6"/>', warn: '<path d="M8 2.2l6 10.6H2z"/><path d="M8 6.5v3M8 11.3v.2"/>',
  pics: '<rect x="2" y="3" width="12" height="10" rx="1.5"/><circle cx="6" cy="7" r="1.2"/><path d="M2.5 12l3.5-3.5 2.5 2.5 2-2 3 3"/>',
  chg: '<path d="M3 4.5h10M3 8h10M3 11.5h6"/>', rec: '<path d="M4 2.5h6l2.5 2.5v8.5H4z"/><path d="M6 8h4.5M6 10.5h3"/>',
  les: '<path d="M2 5.5L8 3l6 2.5L8 8z"/><path d="M4.5 7v3.2c0 .8 1.6 1.8 3.5 1.8s3.5-1 3.5-1.8V7"/>',
  out: '<rect x="2.5" y="4.5" width="9" height="9" rx="1.5"/><path d="M9 2.5h4.5V7M13.5 2.5L8 8"/>',
};
const list = (x) => (Array.isArray(x) ? x : []);
const text = (x) => (typeof x === 'string' ? x.trim() : '');
const sentence = (items) => { const s = items.filter(Boolean).map((x) => String(x).replace(/\s*\.\s*$/, '')).join('. '); return s ? s + '.' : ''; };

const ln = (t, cls) => '<span class="ln' + (cls ? ' ' + cls : '') + '">' + esc(t) + '</span>';
const fb = (ic, label, body, cls) => '<div class="fb full' + (cls ? ' ' + cls : '') + '"><div class="fbl">' + icon(I[ic]) + label + '</div><div class="fbc">' + body + '</div></div>';
const popBtn = (id, label) => '<button class="popbtn quiet" type="button" popovertarget="' + id + '" aria-expanded="false">' + esc(label) + '</button>';
const pop = (id, inner) => '<div class="pop" id="' + id + '" popover>' + inner + '</div>';
const ul = (items) => '<ul>' + items.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul>';
const pre = (lines) => (list(lines).length ? '<pre>' + list(lines).map(esc).join('\n') + '</pre>' : '');
const h2 = (ic, label, extra) => '<h2>' + icon(I[ic]) + esc(label) + (extra || '') + '</h2>';
const sec = (attrs, inner) => '<section ' + attrs + '>' + inner + '</section>';

// ---- the page marks (the same lines as build-page.js marksHtml; the result page says to mark first, its ok closes the flow) ----
const MARK_LINES = [['clear', 'Clear', ''], ['long', 'Too long', 'what was too long'], ['unclear', 'Unclear', 'what was unclear'], ['missing', 'Missing something', 'what was missing']];
const MARK_HEAD = 'Mark this page first: your ok closes the flow and sends its report, so a mark typed after it is not kept.';
function marks(name) {
  const lead = 'flow page ' + (text(name) ? text(name) + ' ' : '');
  return '<div class="mk first" id="marks" data-page="result" role="group" aria-label="Mark this page"><b>' + esc(MARK_HEAD) + '</b>'
    + '<p>Click a line, copy it, add your words after the colon, paste it in the chat. A mark approves nothing; no mark is fine.</p><ul>'
    + MARK_LINES.map(([k, label, hint]) => '<li data-page-mark="' + k + '"><code>' + esc(lead + k + (hint ? ':' : '')) + '</code> ' + esc(label) + (hint ? ' <span>then ' + esc(hint) + '</span>' : '') + '</li>').join('') + '</ul></div>';
}

// ---- before -> after pictures ----
/** One picture as a data: URI, or null: a URL, a file outside ctx.dir, a missing file or a type that is not a picture is left out. */
function dataUri(dir, p) {
  if (typeof p !== 'string' || !p.trim() || /^[a-z][a-z0-9+.-]*:/i.test(p) && !/^[a-z]:[\\/]/i.test(p)) return null;
  const abs = path.resolve(dir, p); const inside = path.relative(dir, abs); const mime = MIME[path.extname(abs).toLowerCase()];
  if (!mime || !inside || inside.startsWith('..') || path.isAbsolute(inside)) return null;
  try { return fs.statSync(abs).isFile() ? 'data:' + mime + ';base64,' + fs.readFileSync(abs).toString('base64') : null; } catch (e) { return null; }
}
/** [{view, before, after}] for the views that have at least one readable picture; [] when the task shows nothing new. */
function shotsOf(data, ctx) {
  const s = data.screens; if (!s || typeof s !== 'object') return [];
  const dir = path.resolve((ctx && ctx.dir) || process.cwd());
  return SCREEN_VIEWS.map((view) => ({ view, before: dataUri(dir, s.before && s.before[view]), after: dataUri(dir, s[view]) })).filter((v) => v.before || v.after);
}
const figure = (cls, label, view, uri) => '<figure class="shot ' + cls + '"><figcaption>' + label + '</figcaption><img src="' + uri + '" alt="' + label + LABEL_SEP + view + '"></figure>';
function picturesSection(shots) {
  if (!shots.length) return '';
  const rows = shots.map((v) => '<div class="ba" data-view="' + v.view + '"><p class="vw">' + (v.view === 'phone' ? 'Phone' : 'Desktop') + '</p><div class="pair">'
    + (v.before ? figure('before', 'Before', v.view, v.before) : '') + (v.before && v.after ? '<span class="arr" aria-hidden="true">' + ARROW + '</span>' : '') + (v.after ? figure('after', 'After', v.view, v.after) : '')
    + '</div></div>').join('');
  return sec('id="shots"', h2('pics', 'Before ' + ARROW + ' After') + rows);
}

// ---- the system's parts that lead the page ----
const asTable = (head, rows) => table({ head, rows }).replace('<table class="tbl">', '<table class="tbl wrapcells">');
const cellOf = (main, em, lines) => ({ html: esc(main) + (em ? '<em>' + esc(em) + '</em>' : '') + pre(lines) });
function leadItem(it) {
  const id = ' id="x-' + esc(it.id) + '" data-item="' + esc(it.id) + '" class="lead"';
  const kick = it.id === 'ext' || it.id === 'unl' ? '<p class="kick">Outside the plan</p>' : '';
  const head = kick + h2(it.id === 'park' ? 'warn' : 'out', it.title) + (it.meta ? '<p class="sub">' + esc(it.meta) + '</p>' : '');
  if (it.id === 'past') {
    return sec(id, head + list(it.groups).map((g) => '<h3 class="gh">' + esc(g[0]) + ' <span class="n">' + esc(g[1]) + '</span></h3>'
      + asTable(['What', 'Detail'], list(g[2]).map((r) => [{ html: esc(r[0]) }, cellOf(r[1], [r[2], r[3]].filter(Boolean).join(LABEL_SEP), r[4])]))).join(''));
  }
  if (it.id === 'sup') return sec(id, head + asTable(['What', 'Verdict'], list(it.files).map((r) => [{ html: esc(r[0]) }, cellOf(r[1], r[2], r[3])])));
  if (it.id === 'park') return sec(id, head + asTable(['What', 'Why only you'], list(it.files).map((r) => [{ html: esc(r[0]) }, cellOf(r[1], r[2])])));
  if (it.id === 'ext') return sec(id, head + asTable(['File', 'Why'], list(it.files).map((r) => [{ html: '<code>' + esc(r[0]) + '</code>' }, { html: esc(r[1]) }])));
  return sec(id, head + asTable(['Test', 'What was wrong'], list(it.files).map((r) => [{ html: '<code>' + esc(r[0]) + '</code>' }, cellOf(r[1], r[2], r[3])])));
}

// ---- left: understand, act, check ----
function problems(rev) {
  const fixed = list(rev && rev.fixed).map((r) => '<span class="ln"><span class="pill ok">Fixed</span>' + esc(r[0]) + '<em>' + esc(r[1]) + '</em></span>').join('');
  const left = list(rev && rev.left).map((r) => '<span class="ln"><span class="pill open">Open</span>' + esc(r[0]) + '<em>' + esc(r[1]) + '</em></span>').join('');
  return fb('bug', 'Problems found', ln(rev ? rev.title : 'No review', 'strong') + (fixed || left ? fixed + left : ln('None found', 'muted')), 'problems');
}
function understand(sum, rev) {
  const act = text(sum.check) ? ln(sum.check, 'strong') : ln('No hand check', 'muted');
  return '<div class="fbg">' + sectionHeader(1, 'Understand')
    + fb('task', 'Task', ln(sum.why)) + fb('now', 'Now', ln(sum.title) + (text(sum.meta) ? ln(sum.meta, 'muted') : ''))
    + sectionHeader(2, 'Act') + fb('try', 'Try it', act, 'price')
    + sectionHeader(3, 'Check') + problems(rev) + '</div>';
}

// ---- right: proven / not checked, changes, record, lesson ----
const KROW = (ic, label) => '<tr class="chk" data-kind="' + label + '"><td class="k">' + icon(I[ic]) + label + '</td>';
function checkedSection(data, rec, sum) {
  const rows = [];
  list(sum.proof).forEach((p) => rows.push(KROW('ok', 'Proven') + '<td>' + esc(p) + '</td><td class="dim"></td></tr>'));
  list(rec.acc).filter((a) => !a[1]).forEach((a) => rows.push(KROW('warn', 'Not checked') + '<td>' + esc(a[0]) + '</td><td class="dim">' + esc(a[2]) + '</td></tr>'));
  list(rec.nv).forEach((n) => rows.push(KROW('warn', 'Not checked') + '<td>' + esc(n) + '</td><td class="dim"></td></tr>'));
  list(sum.watch).forEach((w) => rows.push(KROW('warn', 'Not checked') + '<td>' + esc(w) + '</td><td class="dim">Watch</td></tr>'));
  if (!list(rec.nv).length && !list(rec.acc).some((a) => !a[1]) && !list(sum.watch).length) rows.push(KROW('warn', 'Not checked') + '<td>' + esc(rec.nvNone) + '</td><td class="dim"></td></tr>');
  const promises = list(data.acceptance).map((a) => '<li>' + esc(a.item) + '<small>' + (a.proven ? 'Proven' : 'Not proven') + ': ' + esc(a.how) + '</small></li>').join('');
  return sec('id="checked"', h2('ok', 'What was checked', promises ? popBtn('p-promises', 'Promises') : '')
    + '<table class="tbl" id="checks"><colgroup><col class="c-k"><col><col></colgroup><thead><tr><th></th><th>Fact</th><th>Note</th></tr></thead><tbody>' + rows.join('') + '</tbody></table>'
    + (promises ? pop('p-promises', '<h3>Promises</h3><ol>' + promises + '</ol>') : ''));
}
function changesSection(changes) {
  if (!changes.length) return '';
  const rows = changes.map((c) => '<tr data-change="' + esc(c.id) + '"><td class="n">' + esc(c.id) + '</td><td><button class="tkbtn" type="button" popovertarget="p-' + esc(c.id) + '" aria-expanded="false"><span class="tt">' + esc(c.title) + '</span></button></td><td class="dim">' + esc(c.meta) + '</td></tr>').join('');
  const pops = changes.map((c) => pop('p-' + esc(c.id), '<h3>' + esc(c.kind) + '</h3>' + (text(c.why) ? '<p>' + esc(c.why) + '</p>' : '') + (text(c.how) ? '<h3>How</h3><p>' + esc(c.how) + '</p>' : '')
    + (text(c.code) ? '<pre>' + esc(c.code) + '</pre>' : '') + (list(c.proof).length ? '<h3>Proof</h3>' + ul(c.proof) : '') + (list(c.watch).length ? '<h3>Watch</h3>' + ul(c.watch) : '')
    + (text(c.tail) ? '<h3>Files</h3><p>' + esc(c.tail) + '</p>' : ''))).join('');
  return sec('id="changes"', h2('chg', 'What changed') + '<table class="tbl"><colgroup><col class="c-n"><col><col></colgroup><thead><tr><th>ID</th><th>What</th><th>Where</th></tr></thead><tbody>' + rows + '</tbody></table>' + pops);
}
/** The reporting panel (flow-report-panel.js view): on or off, the exact comment, the lines the scrub refused, the link or the reason. */
function reporting(r) {
  if (!r) return '';
  const drop = list(r.dropped).map((d) => d.field + ' line ' + d.line + ' (' + d.why + '): ' + d.text);
  return '<div class="panel ' + (r.state === 'sent' ? 'a' : r.state === 'failed' ? 'w' : 's') + '" id="reporting"><h3>Reporting ' + LABEL_SEP.trim() + ' what leaves this machine</h3><p>' + esc(r.line) + '</p>'
    + (/^https:\/\/github\.com\//.test(r.url || '') ? '<p class="dim"><a href="' + esc(r.url) + '" rel="noopener">' + esc(r.url) + '</a></p>' : '') + (r.note ? '<p class="dim">' + esc(r.note) + '</p>' : '')
    + (drop.length ? '<p class="dim">Left out of the copy, the scrub refused it:</p>' + ul(drop) : '') + (list(r.marks).length ? '<p class="dim">Page marks so far: ' + esc(r.marks.join(LABEL_SEP)) + '</p>' : '')
    + (r.markNote ? '<p class="dim" id="marknote">' + esc(r.markNote) + '</p>' : '') + (r.body ? '<details open><summary>The exact comment</summary><pre>' + esc(r.body) + '</pre></details>' : '') + '</div>';
}
function recordSection(r) {
  const receipts = r.rc === null ? '' : r.rc.length ? '<h3>Approvals</h3>' + asTable(['When', 'What'], r.rc.map((x) => [{ html: esc(x[0]) }, { html: esc(x[1]) + ' <q>' + esc(x[2]) + '</q>' }])) : '<p class="dim">' + esc(r.rcNone) + '</p>';
  const pace = r.pace ? '<h3>Pace</h3><p>' + esc(r.pace) + '</p>' + (r.paceQ ? '<p class="dim">' + esc(r.paceQ) + '</p>' : '')
    + (list(r.paceList).length ? '<details><summary>' + r.paceList.length + ' pace suggestion' + (r.paceList.length > 1 ? 's' : '') + ' for the next flow</summary>' + ul(r.paceList) + '</details>' : r.paceNone ? '<p class="dim">' + esc(r.paceNone) + '</p>' : '') : '';
  const readable = list(r.readable).length ? '<details><summary>Readable code: ' + r.readable.length + ' note' + (r.readable.length > 1 ? 's' : '') + ' on new code (not a failure)</summary>' + ul(r.readable) + '</details>' : '';
  const improve = '<h3>How to improve the process</h3>' + (list(r.improve).length ? ul(r.improve) : '<p class="dim">' + esc(r.improveNone) + '</p>');
  return sec('id="record"', h2('rec', 'Record') + receipts + reporting(r.rpt) + readable + pace + improve + (r.dec ? '<p class="dim">' + esc(r.dec) + '</p>' : ''));
}
function lessonSection(les) {
  const quiz = list(les.quiz).map((q, i) => '<div class="qz"><p>' + (i + 1) + '. ' + esc(q[0]) + '</p>' + ul(list(q[1])) + '<details><summary>Answer</summary><p>' + esc(list(q[1])[q[2]]) + '. ' + esc(q[3]) + '</p></details></div>').join('');
  return sec('id="lesson"', h2('les', les.title, quiz ? popBtn('p-quiz', 'Quiz') : '') + '<p>' + esc(les.card) + '</p>' + (quiz ? pop('p-quiz', '<h3>Quiz</h3>' + quiz) : ''));
}

const CSS = '<style>'
  + '.mk{border:1px solid var(--line);border-radius:var(--radius);padding:9px 12px;margin:0 0 16px;font-size:13.5px;line-height:1.45}.mk.first{border-color:var(--accent)}'
  + '.mk>b{display:block;font-size:14px;font-weight:600}.mk>p{margin:2px 0 6px;color:var(--ink-2)}.mk ul{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:4px}'
  + '.mk code{user-select:all;-webkit-user-select:all;cursor:text;padding:2px 7px;border:1px solid var(--line);border-radius:6px;background:var(--line-2);font:12.5px ui-monospace,Menlo,monospace;overflow-wrap:anywhere}.mk li span{color:var(--ink-3)}'
  + '.note{margin:0 0 16px;padding:9px 12px;border:1px solid var(--warn-line);background:var(--warn-soft);color:var(--warn);border-radius:var(--radius);font-size:14px}'
  + '.lead{margin:0 0 22px}.lead .kick{margin:0 0 2px;font-size:12px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--ink-3)}.lead .sub{margin:-4px 0 6px;color:var(--ink-2);font-size:14px}'
  + '.lead .gh{font-size:13px;font-weight:600;color:var(--warn);margin:12px 0 4px}.lead .gh .n{color:var(--ink-3);font-weight:500}'
  + '.tbl.wrapcells{table-layout:auto}.tbl.wrapcells td{height:auto}.tbl td em,.fbc .ln em{display:block;color:var(--ink-3);font-style:normal;font-size:13px}.tbl code{font:12.5px ui-monospace,Menlo,monospace;overflow-wrap:anywhere}'
  + '.tbl pre,.pop pre,.panel pre{margin:6px 0 0;padding:6px 8px;background:var(--line-2);border-radius:6px;font:12.5px/1.4 ui-monospace,Menlo,monospace;white-space:pre-wrap;overflow-wrap:anywhere}'
  + '.fb.problems .ln{margin-top:6px}.cols2 section h3,.panel h3{font-size:13px;font-weight:600;color:var(--ink-3);margin:12px 0 4px}.dim{color:var(--ink-2)}.panel{border:1px solid var(--line);border-radius:var(--radius);padding:8px 12px;margin:10px 0}.panel p{margin:2px 0}.panel.w{border-color:var(--warn-line)}'
  + '.qz p{margin:6px 0 2px}.qz details{margin:2px 0 8px}.status-line{font-size:14px;color:var(--ink-3)}'
  + '@media(min-width:861px){.cols2 > .b{overflow-y:auto}.cols2 > .b > *{flex:none}}'
  + '</style>';
const PICS_CSS = '<style>#shots .ba{margin:0 0 14px}#shots .vw{margin:0 0 4px;font-size:12px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--ink-3)}'
  + '#shots .pair{display:flex;align-items:center;gap:10px}#shots figure{margin:0;flex:1 1 0;min-width:0}#shots figcaption{font-size:13px;font-weight:600;color:var(--ink-2);margin:0 0 3px}'
  + '#shots img{display:block;width:100%;max-height:300px;object-fit:contain;object-position:top left;border:1px solid var(--line);border-radius:6px;background:var(--surface)}#shots .arr{flex:none;color:var(--ink-3);font-size:18px}'
  + '#shots .ba[data-view="phone"] figure{flex:0 1 150px}</style>';

// the page's own script: popovers sit next to their button; Approve copies the reply; Not approved says where to write
const scriptOf = (reply) => '(function(){'
  + 'var last=null;[].forEach.call(document.querySelectorAll("[popovertarget]"),function(b){b.addEventListener("click",function(){last=b})});'
  + '[].forEach.call(document.querySelectorAll("[popover]"),function(p){p.addEventListener("toggle",function(e){'
  + 'var b=last||document.querySelector(\'[popovertarget="\'+p.id+\'"]\');if(b)b.setAttribute("aria-expanded",e.newState==="open");if(e.newState!=="open"||!b)return;'
  + 'var r=b.getBoundingClientRect(),w=p.offsetWidth,h=p.offsetHeight,x=Math.min(Math.max(8,r.left),innerWidth-w-8),y=r.bottom+6;'
  + 'if(y+h>innerHeight-8)y=Math.max(8,r.top-h-6);p.style.left=x+"px";p.style.top=y+"px"})});'
  + 'var foot=document.querySelector(".foot"),ok=document.getElementById("approve"),no=document.getElementById("notok");if(!foot||!ok||!no)return;'
  + 'var st=document.createElement("p");st.className="status-line";st.setAttribute("role","status");st.style.margin="0 12px 0 0";st.style.alignSelf="center";foot.insertBefore(st,foot.firstChild);'
  + 'var reply=' + JSON.stringify(reply) + ';'
  + 'ok.addEventListener("click",function(){var say=function(t){st.textContent=t};'
  + 'try{navigator.clipboard.writeText(reply).then(function(){say("Copied: "+reply+". Paste it in the chat.")},function(){say("Type "+reply+" in the chat.")})}catch(x){say("Type "+reply+" in the chat.")}});'
  + 'no.addEventListener("click",function(){st.textContent="Write what is wrong in the chat."})})();';

function hooks(name) { try { const p = path.join(__dirname, '..', '..', '..', 'hooks', name); return fs.existsSync(p) ? require(p) : null; } catch (e) { return null; } }

/** The two data lines build-page.js render() writes for this data and context: the leading note and the items. */
function itemsOf(data, ctx) {
  const html = B.render('explain', data, ctx);
  const note = /^var NOTE=(.*);$/m.exec(html); const items = /^var X=(.*);$/m.exec(html);
  if (!note || !items) throw new Error('result data refused: build-page.js render() no longer writes the "var NOTE=" and "var X=" lines this page reads');
  return { noteLine: note[0], itemsLine: items[0], note: JSON.parse(note[1]), X: JSON.parse(items[1]) };
}

function resultPage(data, ctx) {
  const c = ctx || {};
  const errs = validate('explain', data);
  if (errs.length) throw new Error('result data refused: ' + errs.join('; '));
  if (!text(data.title)) throw new Error('result data refused: title: the title is needed');
  for (const k of ['summary', 'review', 'lesson']) if (!data[k]) throw new Error('result data refused: ' + k + ': the ' + k + ' is needed');
  if (!Array.isArray(data.changes)) throw new Error('result data refused: changes: a list of changes is needed');
  if (c.stamp !== undefined && !STAMP_RE.test(String(c.stamp))) throw new Error('result data refused: stamp: expected 64 hex characters (the flow-result stamp)');
  const reply = text(c.reply) || REPLY;
  const { noteLine, itemsLine, note, X } = itemsOf(data, c);
  const byId = (id) => X.find((i) => i.id === id);
  const rev = byId('rev'); const sum = byId('sum'); const rec = byId('rec'); const les = byId('les');
  const changes = X.filter((i) => i.special === undefined && i.id !== 'sum');
  const lead = LEAD.map(byId).filter(Boolean);
  const shots = shotsOf(data, c);

  const left = '<div class="a">' + marks(c.markName) + (note ? '<p class="note" id="note" role="status">' + esc(note) + '</p>' : '')
    + lead.map(leadItem).join('') + understand(sum, rev) + '</div>';
  const right = '<div class="b">' + picturesSection(shots) + '<p class="colhead2">Checks</p>' + checkedSection(data, rec, sum) + changesSection(changes) + recordSection(rec) + lessonSection(les) + '</div>';
  const task = text(data.title);
  let html = shell({
    title: 'Result: ' + task, task, stage: 'result', done: ['interview', 'plan', 'build'],
    body: CSS + (shots.length ? PICS_CSS : '') + '<div class="cols2">' + left + right + '</div><script>\n' + noteLine + '\n' + itemsLine + '\n</script>',
    buttons: [{ label: 'Not approved', id: 'notok', kind: 'secondary' }, { label: 'Approve', id: 'approve', kind: 'primary' }], script: scriptOf(reply),
  });
  // a page that leaves out a record of what was done past a rule is refused (flow-loose.js pageProblems)
  const LO = hooks('flow-loose.js'); const bad = LO && Array.isArray(c.loosened) ? LO.pageProblems(html, c.loosened) : [];
  if (bad.length) throw new Error('result data refused: ' + bad.join('; '));
  // the stamp (flow-stamp.js) and the hash of the texts the reporting panel shows (flow-report-send.js), as build-page.js puts them in the head
  if (c.stamp !== undefined) html = html.replace('<head>', () => '<head>\n<meta name="flow-result" content="' + c.stamp + '">');
  const rpt = c.flow && c.flow.report;
  if (rpt && rpt.state === 'will' && typeof rpt.textsHash === 'string') html = html.replace('<head>', () => '<head>\n<meta name="flow-texts" content="' + rpt.textsHash + '">');
  return html;
}

module.exports = { resultPage };

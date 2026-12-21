'use strict';
// The plan page, built from plan.json data (pages.md "plan.json") through the parts:
// planPage(data, ctx?) -> full HTML (ctx: see planPage). Left: the decisions it goes against (0032), the count of files the plan missed,
// then Understand (Task, Today, After, How
// it works, Example), Check (Verify + the tests in a popover),
//   Cost & limits (Price, Waves of decision 0031, Not doing, Risk in a popover). Right: Spec (the agreed lines as When -> Then) and Tickets
//   (one row per task, its title opens the ticket in a popover), Total. Foot: Change plan, Approve ("/flow ok" is copied).
// Works with the older plan.json (no parts, no page, no estimate): every row falls back to what the plan has, a missing number is a dash.
const { esc, icon, list, text, sentence, sectionHeader, table, shell } = require('./index.js');
const { changePicture } = require('./change-picture.js');
const { validate } = require('./validate.js');
const fs = require('fs');
const path = require('path');
const { waves } = require('./plan-rules.js'); // decision 0031: one writer of the waves rule

// The model table (team/lib.js): beside build-page.js in the chat pack, under .claude/team/ once installed, team/ in the kit's sources.
const TEAM = (() => {
  for (const up of [[], ['..', '..'], ['..', '..', '..']]) {
    const p = path.join(__dirname, '..', ...up, 'team', 'lib.js');
    if (fs.existsSync(p)) return require(p);
  }
  return null;
})();
/** The model a ticket runs on: its own, else the table's row for its kind or size (team/lib.js modelFor); '' when there is no table. */
const modelOf = (t) => text(t.model) || (TEAM ? TEAM.label(TEAM.modelFor(t)) : '');

const REPLY = '/flow ok';
const PROOF_LINES = 2; // proof lines read out in Verify; the popover holds them all
const MIN_PER_HOUR = 60;
const TENTHS = 10;
const HOUR_TENTH_MIN = 6; // minutes in a tenth of an hour
const DASH = '\u2013';
const ARROW = ' \u2192 ';

const I = {
  task: '<circle cx="8" cy="8" r="6"/><circle cx="8" cy="8" r="2.5"/>', today: '<circle cx="8" cy="8" r="6"/><path d="M8 4.8V8l2.2 1.4"/>',
  after: '<path d="M2.5 8h10M9 4.5L12.5 8 9 11.5"/>', how: '<path d="M3 4.5h10M3 8h10M3 11.5h6"/>',
  ex: '<path d="M6 13h4M6.5 11h3M8 2.5a4 4 0 0 0-2.3 7.3c.5.4.8.8.8 1.2h3c0-.4.3-.8.8-1.2A4 4 0 0 0 8 2.5z"/>',
  ver: '<path d="M8 1.8l5 2v3.8c0 3-2.2 5.3-5 6.6-2.8-1.3-5-3.6-5-6.6V3.8z"/><path d="M5.8 8l1.6 1.6 3-3.2"/>',
  price: '<path d="M2.5 8.6V3.2a.7.7 0 0 1 .7-.7h5.4l5 5-6.1 6.1z"/><circle cx="5.6" cy="5.6" r="1"/>',
  waves: '<path d="M2.5 5h8M8 2.5L10.5 5 8 7.5M2.5 11h8M8 8.5l2.5 2.5L8 13.5"/>',
  no: '<circle cx="8" cy="8" r="6"/><path d="M5.8 5.8l4.4 4.4M10.2 5.8l-4.4 4.4"/>', x: '<path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/>',
  risk: '<path d="M8 2.2l6 10.6H2z"/><path d="M8 6.5v3M8 11.3v.2"/>',
  spec: '<rect x="2.5" y="2.5" width="11" height="11" rx="1.5"/><path d="M2.5 6.5h11M6.5 6.5v7"/>',
  doc: '<path d="M4 2.5h6l2.5 2.5v8.5H4z"/><path d="M6 8h4.5M6 10.5h3"/>',
  tk: '<rect x="2.5" y="3" width="11" height="3.5" rx="1"/><rect x="2.5" y="9.5" width="11" height="3.5" rx="1"/>',
};

const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
/** ~5.8 h from 60 minutes up, else ~45 min; a dash when there is no number. */
const mins = (m) => (!isNum(m) ? DASH : m >= MIN_PER_HOUR ? '~' + Math.round(m / HOUR_TENTH_MIN) / TENTHS + ' h' : '~' + Math.round(m) + ' min');
const jobMinutes = (d) => (isNum(d.estimate) ? d.estimate : list(d.tasks).length && list(d.tasks).every((t) => isNum(t.estimate)) ? list(d.tasks).reduce((n, t) => n + t.estimate, 0) : null);

const fb = (full, ic, label, body, extra) => '<div class="fb' + (full ? ' full' : '') + (extra && extra.cls ? ' ' + extra.cls : '') + '"' + (extra && extra.id ? ' id="' + extra.id + '"' : '') + '><div class="fbl">' + icon(I[ic]) + label + '</div><div class="fbc">' + body + '</div></div>';
const ln = (t) => '<span class="ln">' + esc(t) + '</span>';
const popBtn = (id, label) => '<button class="popbtn quiet" type="button" popovertarget="' + id + '" aria-expanded="false">' + label + '</button>';
const ul = (items) => '<ul>' + items.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul>';
const pop = (id, inner) => '<div class="pop" id="' + id + '" popover>' + inner + '</div>';

// "Not in this task: a, b (c, d). Next sentence." -> ['a', 'b (c, d)']; commas inside brackets do not split
function notDoing(tail) {
  const first = String(tail || '').replace(/^\s*Not in this task:\s*/i, '').split('. ')[0].replace(/\.\s*$/, '');
  return first.split(/,\s*(?![^()]*\))/).map((x) => x.trim()).filter(Boolean);
}

// the lines that prove the plan: the spec's own proof, else the tests the tickets name (each once)
function proofLines(d) {
  const own = list(d.spec.proof).filter(Boolean);
  if (own.length) return own;
  const seen = [];
  list(d.tasks).forEach((t) => (list(t.proof).length ? list(t.proof) : list(t.test)).forEach((x) => { if (x && seen.indexOf(x) < 0) seen.push(x); }));
  return seen;
}

function understand(d) {
  const s = d.spec;
  const pg = s.page || {};
  const sh = s.short || {};
  const task = text(pg.fix) || text(sh.fix) || text(s.why) || text(s.title) || d.title;
  const today = text(pg.today) || [sentence(list(s.today)), text(s.todayEnd)].filter(Boolean).join(' \u2192 ');
  const after = sentence(list(s.after));
  const parts = list(d.parts);
  const how = parts.length ? '<ol class="how">' + parts.map((p) => '<li>' + esc(p.title) + '</li>').join('') + '</ol>' : text(s.how) ? ln(s.how) : '';
  return '<div class="fbg">' + sectionHeader(1, 'Understand')
    + whatYouGet(s)
    + fb(true, 'task', 'Task', ln(task))
    + (today ? fb(false, 'today', 'Today', esc(today)) : '')
    + (after ? fb(false, 'after', 'After', esc(after)) : '')
    + (how ? fb(true, 'how', 'How it works', how) : '')
    + (text(s.check) ? fb(true, 'ex', 'Example', '<span class="ex">' + esc(s.check) + '</span>') : '')
    + sectionHeader(2, 'Check')
    + checkRow(d)
    + sectionHeader(3, 'Cost & limits')
    + priceRow(d) + wavesRow(d) + notDoingRow(d) + riskRow(d) + '</div>' + proofPop(d) + riskPop(d);
}

/** Behaviour first (issue 125): the agreed "When X → Y" lines, what the owner gets, open the plan; files and mechanisms come after. */
function whatYouGet(s) {
  const agreed = list(s.agreed);
  if (!agreed.length) return '';
  const lines = agreed.map((line) => {
    const m = String(line).replace(/^When /, '').split(ARROW);
    return '<li>' + esc(cap(m[0])) + (m.length > 1 ? ' <span class="to">&rarr;</span> ' + esc(m.slice(1).join(ARROW)) : '') + '</li>';
  });
  return fb(true, 'after', 'What you get', '<ul class="get">' + lines.join('') + '</ul>');
}

function checkRow(d) {
  const lines = proofLines(d);
  return fb(true, 'ver', 'Verify', lines.length ? esc(sentence(lines.slice(0, PROOF_LINES))) + popBtn('p-proof', 'Tests') : esc('No tests listed'));
}
const proofPop = (d) => (proofLines(d).length ? pop('p-proof', '<h3>Tests</h3>' + ul(proofLines(d))) : '');

function priceRow(d) {
  const stat = (fig, label) => '<div class="stat"><span class="fig">' + esc(fig) + '</span><span class="cap">' + label + '</span></div>';
  const parts = list(d.parts);
  const stats = stat(mins(jobMinutes(d)), 'Build time') + (isNum(d.lines) ? stat('~' + d.lines, 'Lines') : '') + (parts.length ? stat(String(parts.length), 'Stacked PRs') : '');
  const watch = text(list(d.spec.watch)[0]);
  return '<div class="fb full price"><div class="fbl">' + icon(I.price) + 'Price</div><div class="fbc"><div class="stats">' + stats + '</div>' + (watch ? ln(watch) : '') + '</div></div>';
}

// decision 0031: which tickets run at the same time (the same function the state report uses)
function wavesRow(d) {
  const T = list(d.tasks);
  if (T.length < 2) return '';
  const w = waves(T);
  const body = w.problems.length ? ln(w.problems.join('. '))
    : '<ol class="how">' + w.waves.map((ids, i) => '<li data-wave="' + (i + 1) + '">Wave ' + (i + 1) + ': ' + esc(ids.join(', ')) + (ids.length > 1 ? ' <span class="muted">side by side</span>' : '') + '</li>').join('') + '</ol>'
      + '<span class="ln muted">Then one check of all the pieces together</span>';
  return fb(true, 'waves', 'Waves', body, { id: 'waves' });
}

function notDoingRow(d) {
  const items = notDoing(d.spec.tail);
  return fb(false, 'no', 'Not doing', '<ul class="nd">' + (items.length ? items.map((n) => '<li>' + icon(I.x) + '<span>' + esc(n) + '</span></li>').join('') : '<li><span>' + esc('Nothing listed') + '</span></li>') + '</ul>');
}

function riskRow(d) {
  const brk = list(d.spec.canBreak).length;
  const ag = list(d.spec.against).length;
  const said = [brk ? brk + (brk === 1 ? ' place can' : ' places can') + ' break; each has a test that turns red.' : '', ag ? ag + (ag === 1 ? ' decision' : ' decisions') + ' this goes against.' : ''].filter(Boolean).join(' ');
  return fb(false, 'risk', 'Risk', said ? esc(said) + popBtn('p-risk', 'What') : esc('Nothing listed'));
}
function riskPop(d) {
  const brk = list(d.spec.canBreak);
  const ag = list(d.spec.against);
  return brk.length || ag.length ? pop('p-risk', (brk.length ? '<h3>What can break</h3>' + ul(brk) : '') + (ag.length ? '<h3>Decisions this changes</h3>' + ul(ag) : '')) : '';
}

function specSection(d) {
  const agreed = list(d.spec.agreed);
  const rows = agreed.map((line, i) => {
    const m = String(line).replace(/^When /, '').split(ARROW);
    const when = cap(m[0]);
    const then = m.slice(1).join(ARROW);
    return [String(i + 1), { html: esc(when) + (then ? ' <span class="to">&rarr;</span> ' + esc(then) : '') }, { html: '<span class="chip wrap">automatic test</span>' }];
  });
  const t = table({ head: ['#', 'Rule', 'How we check'], rows }).replace('<table class="tbl">', '<table class="tbl" id="spec"><colgroup><col class="c-n"><col><col class="c-chk"></colgroup>')
    .replace(/<td>(\d+)<\/td>/g, '<td class="n">$1</td>');
  return '<section><h2>' + icon(I.spec) + 'Spec <button class="iconbtn" type="button" popovertarget="p-rules" aria-expanded="false" aria-label="Exact rules" title="Exact rules">' + icon(I.doc) + '</button></h2>'
    + t + pop('p-rules', '<h3>Exact rules</h3>' + ul(agreed)) + '</section>';
}

// The tests and generated files no ticket lists (.flow/plan-missed.json), under the ticket whose file they follow from.
// More than MANY from one source (a file many tests reach) is one line with the count: the full list is in .flow/plan-missed.json.
const MANY = 3;
const missedOf = (missed) => (missed && Array.isArray(missed.missed) ? missed.missed.filter((m) => m && text(m.file)) : []);
const missOne = (m) => '<span class="miss" data-missed="' + esc(m.file) + '">Not in the plan: ' + esc(m.file) + ' (' + (m.kind === 'test' ? 'covers ' : 'generated from ') + esc(m.source) + ')</span>';
const missMany = (g) => '<span class="miss" data-missed-many="' + g.length + '">Not in the plan: ' + g.length + (g[0].kind === 'test' ? ' tests that cover ' : ' files generated from ') + esc(g[0].source) + ' (the list: .flow/plan-missed.json)</span>';
function missLines(ms, id) {
  const gs = new Map();
  for (const m of ms.filter((x) => x.task === id)) { const k = m.kind + '\n' + m.source; gs.set(k, (gs.get(k) || []).concat([m])); }
  return Array.from(gs.values()).map((g) => (g.length > MANY ? missMany(g) : g.map(missOne).join(''))).join('');
}
/** The count on the first screen (and the notes of the check that found them): the lines themselves sit under their tickets. */
function missedCount(missed) {
  const n = missedOf(missed).length;
  const notes = missed && Array.isArray(missed.notes) ? missed.notes.filter((x) => text(x)) : [];
  return (n ? '<p class="misscount" id="missed" data-missed-count="' + n + '">' + n + ' file' + (n > 1 ? 's' : '') + ' the plan may miss: each is listed under its ticket</p>' : '')
    + notes.map((x) => '<p class="dim" data-missed-note>' + esc(x) + '</p>').join('');
}
// decision 0032: the decisions this plan goes against (spec.against), each line at the top of the page; the Risk row keeps the count
function againstBox(d) {
  const ag = list(d.spec.against).filter((x) => text(x));
  return ag.length ? '<div class="misscount against" id="against" data-against="' + ag.length + '"><b>Goes against ' + ag.length + (ag.length === 1 ? ' decision' : ' decisions') + '</b>'
    + ag.map((x) => '<span class="ln">' + esc(x) + '</span>').join('') + '</div>' : '';
}
const MISS_CSS = '<style>.misscount{margin:0 0 14px;padding:8px 12px;border:1px solid var(--warn-line);background:var(--warn-soft);color:var(--warn);border-radius:var(--radius);font-size:13.5px}'
  + '.against b{display:block;font-weight:600}.against .ln{display:block;overflow-wrap:anywhere}'
  + '.miss{display:block;margin:2px 0 0;font-size:12.5px;color:var(--warn);overflow-wrap:anywhere}.cols2 p.dim{margin:0 0 10px;font-size:13px;color:var(--ink-3)}</style>';

// a ticket planned with no test ("noTest": why): its reason, one compact line under the title
const noTestLine = (t) => (text(t.noTest) ? '<span class="notest" data-no-test="' + esc(t.id) + '" style="display:block;margin:2px 0 0;font-size:12.5px;color:var(--ink-3);overflow-wrap:anywhere">Not tested: ' + esc(t.noTest) + '</span>' : '');

function ticketsSection(d, ms) {
  const T = list(d.tasks);
  const parts = list(d.parts);
  const w = T.length > 1 ? waves(T) : null;
  const wv = w && !w.problems.length ? w : null;
  const prOf = (id) => { const i = parts.findIndex((p) => list(p.tasks).indexOf(id) >= 0); return parts.length ? (i >= 0 ? String(i + 1) : DASH) : '1'; };
  const rows = T.map((t) => [
    { html: esc(t.id) },
    { html: '<button class="tkbtn" type="button" popovertarget="p-' + esc(t.id) + '" aria-expanded="false"><span class="tt">' + esc(t.title) + '</span></button>' + noTestLine(t) + missLines(ms || [], t.id) },
    { html: '<span class="chip rule">' + prOf(t.id) + '</span>' },
    { html: esc(isNum(t.estimate) ? '~' + Math.round(t.estimate) + ' min' : DASH) },
    { html: '<span class="chip">' + esc(modelOf(t) || DASH) + '</span>' },
  ]);
  const body = table({ head: ['ID', 'What gets built', 'PR', 'Time', 'Model'], rows })
    .replace('<table class="tbl">', '<table class="tbl"><colgroup><col class="c-n"><col><col class="c-cov"><col class="c-tm"><col class="c-sz"></colgroup>')
    .replace(/<td>(~\d+ min|\u2013)<\/td>/g, '<td class="tm">$1</td>')
    .replace(/<tr><td>([^<]*)<\/td>/g, (m, id) => '<tr data-ticket="' + id + '"><td class="n">' + id + '</td>');
  const total = jobMinutes(d);
  const pops = T.map((t) => {
    const tests = list(t.proof).length ? list(t.proof) : list(t.test);
    const meta = [t.id, modelOf(t), list(t.needs).length ? 'needs ' + list(t.needs).join(', ') : '', wv ? 'wave ' + (wv.of[t.id] + 1) : ''].filter(Boolean).join(' \u00b7 ');
    return pop('p-' + esc(t.id), '<h3>' + esc(meta) + '</h3><p>' + esc(text(t.does) || text(t.how) || t.title) + '</p>'
      + (text(t.why) ? '<h3>Why</h3><p>' + esc(t.why) + '</p>' : '') + (tests.length ? '<h3>Test</h3>' + ul(tests) : '')
      + (list(t.files).length ? '<h3>Files</h3>' + ul(list(t.files)).replace('<ul>', '<ul class="files">') : ''));
  }).join('');
  return '<section><h2>' + icon(I.tk) + 'Tickets</h2>' + body
    + '<p class="total">' + icon(I.today) + '<b>Total</b> ' + esc(total === null ? 'no estimate yet' : mins(total)) + '</p>' + pops + '</section>';
}

// the page's own script: popovers sit next to their button; Implement and Auto send the press to Claude as a comment from the page,
// anchored on the button: "Plan: approve", the page's stamp (its flow-plan meta: the plan hash) and the Mode line (flow-turn.js and
// flow-press.js read it as the owner's approval). Where the page cannot send, they copy the words (Implement the reply, Auto
// "flow auto"); Change plan says where to write.
const scriptOf = (reply) => '(function(){'
  + 'var last=null;[].forEach.call(document.querySelectorAll("[popovertarget]"),function(b){b.addEventListener("click",function(){last=b})});'
  + '[].forEach.call(document.querySelectorAll("[popover]"),function(p){p.addEventListener("toggle",function(e){'
  + 'var b=last||document.querySelector(\'[popovertarget="\'+p.id+\'"]\');if(b)b.setAttribute("aria-expanded",e.newState==="open");if(e.newState!=="open"||!b)return;'
  + 'var r=b.getBoundingClientRect(),w=p.offsetWidth,h=p.offsetHeight,x=Math.min(Math.max(8,r.left),innerWidth-w-8),y=r.bottom+6;'
  + 'if(y+h>innerHeight-8)y=Math.max(8,r.top-h-6);p.style.left=x+"px";p.style.top=y+"px"})});'
  + 'var foot=document.querySelector(".foot"),ok=document.getElementById("ok"),impl=document.getElementById("impl"),chg=document.getElementById("chg");if(!foot||!ok||!impl||!chg)return;'
  + 'var st=document.createElement("p");st.className="status-line";st.setAttribute("role","status");st.style.margin="0 12px 0 0";st.style.alignSelf="center";foot.insertBefore(st,foot.firstChild);'
  + 'var reply=' + JSON.stringify(reply) + ',say=function(t){st.textContent=t};'
  + 'var copy=function(w,then){try{navigator.clipboard.writeText(w).then(function(){say("Copied: "+w+". Paste it in the chat"+then)},function(){say("Type "+w+" in the chat"+then)})}catch(x){say("Type "+w+" in the chat"+then)}};'
  + 'var press=function(btn,mode,w,then){var m=document.querySelector(\'meta[name="flow-plan"]\'),text="Plan: approve\\n"+(m&&m.content?"Page: "+m.content+"\\n":"")+"Mode: "+mode;'
  + '(async function(){try{var c=window.claude&&window.claude.use?await window.claude.use("comments"):null;'
  + 'if(c&&(await c.canSendToClaude())==="available"){await c.sendToClaude({anchor:await c.anchorFor(btn),text:text});say("Sent to Claude");return}}catch(x){}copy(w,then)})()};'
  + 'ok.addEventListener("click",function(){press(ok,"auto","flow auto",", then "+reply+".")});'
  + 'impl.addEventListener("click",function(){press(impl,"implement",reply,".")});'
  + 'chg.addEventListener("click",function(){st.textContent="Write what to change in the chat."})})();';

// ctx (optional) = { reply, modules, missed, type }: reply is the word Approve copies ("/flow ok"; a chat passes "ok"); modules { m, dir }
// | { none: true } (the "What we change" picture); missed the content of
// .flow/plan-missed.json (the files the plan missed, under their tickets); type the flow's type (a research plan has no picture line).
/** The task tier line of a page (0, 1 or 2 and its reason, as text); nothing for a flow with none. Not the factory card's risk tier. */
function tierLine(c) {
  let s = c && c.flow && c.flow.state; // the result page's context carries the flow state
  const dir = c && (c.dir || (c.modules && c.modules.dir)); // the plan page's does not: read the state copy in .flow/
  if (!s && c.taskTier === undefined && dir) {
    try { s = JSON.parse(require('fs').readFileSync(path.join(dir, '.flow', 'state.json'), 'utf8')); } catch (e) { s = null; }
  }
  const n = c && c.taskTier !== undefined ? c.taskTier : s && s.taskTier;
  if (n !== 0 && n !== 1 && n !== 2) return '';
  const w = c.taskTier !== undefined ? c.taskTierWhy : s && s.taskTierWhy;
  const why = typeof w === 'string' ? w.trim().slice(0, 200) : '';
  return '<p class="tierline" style="margin:0 0 12px;font-size:14px"><b>Task tier ' + n + '</b>' + (why ? ' · ' + esc(why) : '') + '</p>';
}

function planPage(data, ctx) {
  const c = ctx || {};
  const errs = validate('plan', data);
  if (errs.length) throw new Error('plan data refused: ' + errs.join('; '));
  if (!data.spec || typeof data.spec !== 'object') throw new Error('plan data refused: spec: the spec is needed');
  if (!list(data.tasks).length) throw new Error('plan data refused: tasks: at least one ticket is needed');
  const title = text(data.title) || text(data.spec.title) || 'Plan';
  const ms = missedOf(c.missed);
  const against = againstBox(data);
  const left = '<div class="a">' + against + missedCount(c.missed) + understand(data) + '</div>';
  const right = '<div class="b"><p class="colhead2">Work breakdown</p>' + specSection(data) + ticketsSection(data, ms)
    + changePicture('plan', data, c) + '</div>';
  const html = shell({
    title: 'Plan: ' + title, task: title, stage: 'plan', done: ['interview'], body: (ms.length || against ? MISS_CSS : '') + tierLine(c) + '<div class="cols2">' + left + right + '</div>',
    buttons: [{ label: 'Change plan', id: 'chg', kind: 'secondary' }, { label: 'Implement', id: 'impl', kind: 'secondary' }, { label: 'Auto', id: 'ok', kind: 'primary' }], script: scriptOf(text(c.reply) || REPLY),
  });
  return require('./interview-live.js').stagePage(html, 'plan'); // the interview's look, on every page (owner, 18 Dec)
}

module.exports = { planPage, notDoing, mins, tierLine };

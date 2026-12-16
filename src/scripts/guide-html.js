'use strict';
// docs/guide.html from the guide data (scripts/guide.js): one self-contained file, no external URL, font, script or image, light and
// dark, desktop and phone. The tokens are read from the plan page's own template, so the guide wears the kit's look and cannot drift
// from it. Offline, no dependencies, Node 18+.
const fs = require('fs'); const path = require('path');
const KIT = path.resolve(__dirname, '..', '..');

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Escaped text with `code` spans. */
const md = (s) => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>');
const num = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
/** The one line for the count of rows nothing enforces: the toggle's label and the only place the number is written. */
const notEnforcedText = (t) => 'not enforced ' + t.notEnforced + ': ' + t.instruction + ' instruction only \u00b7 ' + t.coverage + ' coverage only \u00b7 ' + t.form + ' form only';

/** The plan template's colour tokens: { light, dark } as "--x:y;" strings. Throws when the template changed shape. */
function tokens(file) {
  const t = fs.readFileSync(file || path.join(KIT, 'src', 'workflow', 'skills', 'flow', 'plan-template.html'), 'utf8');
  const root = /:root\{color-scheme:light dark;([^}]*)\}/.exec(t); const dark = /@media \(prefers-color-scheme:dark\)\{:root\{([^}]*)\}\}/.exec(t);
  if (!root || !dark) throw new Error('workflow/skills/flow/plan-template.html no longer has the :root token blocks the guide page reads');
  return { light: root[1].replace(/\s*\n\s*/g, ''), dark: dark[1].replace(/\s*\n\s*/g, '') };
}
const css = (tk) => `
:root{color-scheme:light dark;${tk.light}}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){color-scheme:dark;${tk.dark}}}
:root[data-theme="light"]{color-scheme:light;${tk.light}}
:root[data-theme="dark"]{color-scheme:dark;${tk.dark}}
:root{--cv:#4a5694;--cvB:#eceefa}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--cv:#aab4f0;--cvB:#222740}}
:root[data-theme="light"]{--cv:#4a5694;--cvB:#eceefa}
:root[data-theme="dark"]{--cv:#aab4f0;--cvB:#222740}
*{box-sizing:border-box}
html,body{margin:0}
body{background:var(--bg);color:var(--ink);font:14px/1.45 -apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;overflow-wrap:anywhere}
main{max-width:1240px;margin:0 auto;padding:14px 16px 40px}
h1{font-size:21px;line-height:1.2;margin:0}
h3{font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);margin:16px 0 5px}
a{color:inherit;text-decoration-color:var(--line);text-underline-offset:2px}
a:hover{text-decoration-color:var(--acc)}
b{font-weight:600}
code{font-family:var(--mono);font-size:12px}
button,input{font:inherit;color:inherit}
:focus-visible{outline:2px solid var(--acc);outline-offset:2px}
.muted{color:var(--muted)}
.lb{font:600 11px var(--mono);text-transform:uppercase;letter-spacing:.04em;color:var(--muted)}
.mb{display:inline-block;max-width:100%;font-size:11.5px;line-height:1.5;border:1px solid var(--line);background:var(--soft);border-radius:8px;padding:0 7px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;vertical-align:middle}
.mb.am{border-color:var(--gate);background:var(--gateB);color:var(--gate);font-weight:600}
.mb.ac{border-color:var(--acc);color:var(--acc)}
.mb.ok{border-color:var(--ok);background:var(--okB);color:var(--ok)}
.mb.dim{border-style:dashed;color:var(--muted);background:transparent}
.mb.cv{border-color:var(--cv);background:var(--cvB);color:var(--cv)}
.mb.fm{border-color:var(--line);background:var(--soft);color:var(--muted)}
.mb.off{border-style:dashed;border-color:var(--gate);color:var(--gate);background:transparent}
.imp{font-size:12px;color:var(--muted);margin-right:4px}
button.more{cursor:pointer;color:var(--ink);font-weight:600}
button.more:hover{border-color:var(--muted)}
.btn{background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:3px 10px;cursor:pointer}
.btn:hover{border-color:var(--muted)}
/* header: one screen */
.top{display:flex;flex-direction:column;gap:7px;margin-bottom:10px}
.t1{display:flex;align-items:center;gap:10px}
.t1 h1{flex:1}
.lede{margin:0;font-size:15px}
.stops{display:flex;flex-wrap:wrap;gap:4px 8px;margin:0;padding:0;list-style:none}
.stops li{border-left:3px solid var(--gate);background:var(--gateB);border-radius:0 8px 8px 0;padding:2px 10px;font-size:13px}
.stops b{color:var(--gate)}
.tot{display:flex;flex-wrap:wrap;gap:2px 16px;margin:0;padding:0;list-style:none;align-items:baseline}
.tot li b{font-size:16px}
.load{display:flex;align-items:center;gap:8px;font-size:12.5px;color:var(--muted);flex-wrap:wrap}
.meter{flex:0 1 220px;min-width:90px;height:8px;border:1px solid var(--line);border-radius:6px;background:var(--soft);overflow:hidden}
.meter i{display:block;height:100%;background:var(--acc)}
.ctl{display:flex;flex-wrap:wrap;gap:6px 14px;align-items:center}
.ctl input[type=search]{flex:1 1 260px;max-width:460px;min-width:0;border:1px solid var(--line);border-radius:8px;background:var(--bg);padding:6px 10px}
.ctl label{display:inline-flex;gap:6px;align-items:center;cursor:pointer;font-size:13px}
.legend{margin:0;padding:0;list-style:none;display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:2px 18px;font-size:12px;color:var(--muted)}
.legend .mb{margin-right:4px}
nav{display:flex;flex-wrap:wrap;gap:4px;border-bottom:1px solid var(--line);padding-bottom:6px}
nav button{background:none;border:1px solid var(--line);border-radius:999px;padding:3px 12px;cursor:pointer;color:var(--muted);font-size:13px}
nav button[aria-selected="true"]{border-color:var(--ink);color:var(--ink);font-weight:600;box-shadow:inset 0 0 0 1px var(--ink)}
nav button .n{font:600 11px var(--mono);margin-left:5px;color:var(--muted)}
nav button.none{opacity:.45}
/* panels */
.panel{display:block}
.js .panel[hidden]{display:none}
.q{margin:8px 0 2px;color:var(--muted);font-size:13px}
.ex{margin:8px 0}
.ex summary{cursor:pointer;font-weight:600;font-size:13px}
.ex summary .muted{font-weight:400}
.ex table{width:100%;border-collapse:collapse;margin-top:5px;font-size:13px}
.ex th{font:600 11px var(--mono);text-transform:uppercase;letter-spacing:.04em;color:var(--muted);text-align:left;padding:2px 10px 3px 0;border-bottom:1px solid var(--line)}
.ex td{padding:3px 10px 3px 0;border-bottom:1px solid var(--line);vertical-align:top}
.ex td:first-child{white-space:nowrap;font-weight:600;width:1%}
.ex.wide td:first-child{white-space:normal;min-width:130px;width:22%}
.gh{margin:14px 0 4px}
/* rows: one line on a desktop */
.rows{border:1px solid var(--line);border-radius:10px;overflow:hidden}
.row{display:grid;grid-template-columns:minmax(120px,170px) minmax(0,1fr) 78px minmax(70px,130px) minmax(150px,280px) 66px 64px;gap:0 10px;align-items:center;padding:4px 12px;border-top:1px solid var(--line);cursor:pointer;min-height:30px}
.row:first-child{border-top:0}
.row.h{cursor:default;background:var(--soft);font:600 10.5px var(--mono);text-transform:uppercase;letter-spacing:.04em;color:var(--muted);min-height:26px}
.row[hidden]{display:none}
.row:not(.h):hover{background:var(--soft)}
.row>span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.row .nm{font-weight:600}
.row .nm a{text-decoration:none}
.row .nm a:hover{text-decoration:underline}
.row .fc{font-size:12.5px;color:var(--muted)}
.row .en{display:flex;flex-wrap:nowrap;gap:3px;align-items:center}
.row .en .mb{flex:0 1 auto;min-width:0;margin:0}
.row .en .imp{flex:none;margin:0 3px 0 0}
.row .en button.more{flex:none}
.row.more .en,.row.open .en{flex-wrap:wrap}
.js .row:not(.more):not(.open) .en .x{display:none}
.tgl{display:block;width:100%;background:none;border:0;padding:0;margin:0;text-align:left;cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.row.open .tgl{white-space:normal}
.row .sz{text-align:right;font:12px var(--mono);color:var(--muted);background:linear-gradient(90deg,var(--accB) var(--w,0%),transparent 0);border-radius:4px;padding:0 4px}
.row .dt{display:none;grid-column:1/-1;overflow:visible;white-space:normal;margin:4px 0 3px;padding:6px 10px;border-left:3px solid var(--acc);background:var(--soft);border-radius:0 8px 8px 0;font-size:13px;cursor:default}
.row.open{background:var(--soft)}
.row.open .dt{display:block}
.row.open .ds,.row.open .en,.row.more .en{white-space:normal;overflow:visible}
.row.open .en .mb,.row.more .en .mb{flex:none;max-width:100%}
.dt div{margin:1px 0}
.dt .k{display:inline-block;min-width:96px;font:600 11px var(--mono);text-transform:uppercase;letter-spacing:.04em;color:var(--muted)}
.empty{padding:14px;color:var(--muted)}
.foot{margin-top:18px;font-size:12px;color:var(--muted)}
/* phone: a row is at most three lines */
@media (max-width:760px){
 main{padding:10px 10px 32px}
 h1{font-size:19px}
 .row{grid-template-columns:minmax(0,1fr) auto auto;grid-template-areas:"nm tg in" "ds ds ds" "en en en";gap:1px 6px;padding:7px 10px}
 .row.h{display:none}
 .row .nm{grid-area:nm}.row .tg{grid-area:tg}.row .in{grid-area:in}.row .ds{grid-area:ds}.row .en{grid-area:en}
 .row .fc,.row .sz{display:none}
 .row .dt{grid-area:auto;grid-column:1/-1}
 .row .dt .k{display:block}
 .ex table,.ex tbody,.ex tr,.ex td{display:block;width:100%}
 .ex thead{display:none}
 .ex tr{border-bottom:1px solid var(--line);padding:4px 0}
 .ex td{border:0;padding:0}
 .ex td:first-child{white-space:normal}
 .ex td[data-l]::before{content:attr(data-l) ": ";font:600 10.5px var(--mono);text-transform:uppercase;color:var(--muted)}
 .ex td:first-child::before{content:none}
 .ctl input[type=search]{max-width:none}
}
@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}
`;

/** Tabs whose tables come before the rows (the rows of the others are the point, the tables follow). */
const EXTRAS_FIRST = ['workflow', 'guards', 'factory', 'evals'];
const CHIP_CLASS = { rule: 'ok', case: 'ok', seal: 'ok', coverage: 'cv', check: 'fm', off: 'off' };
const SHOWN = 2; // chips shown before "+N"
const chip = (e, extra) => '<span class="mb ' + CHIP_CLASS[e.type] + (extra ? ' ' + extra : '') + '"' + (e.type === 'check' ? '' : ' title="' + esc(e.title) + '"') + '>' + esc(e.label) + '</span>';
function enforcementCell(it) {
  const chips = it.enforced.concat(it.coverage, it.form, it.off);
  const many = chips.map((e, i) => chip(e, i >= SHOWN ? 'x' : '')).join(' ') + (chips.length > SHOWN ? ' <button type="button" class="mb more" data-n="' + (chips.length - SHOWN) + '" aria-expanded="false" title="show the other ' + (chips.length - SHOWN) + '">+' + (chips.length - SHOWN) + '</button>' : '');
  if (it.state === 'instruction') return '<span class="mb am" title="nothing blocks, fails, is told to look or is checked when this is not followed">instruction only</span>';
  if (it.state === 'agents') return '<span class="imp" title="a blind run by agents, scored against a rubric, before a release">run by agents before a release</span>';
  if (it.state === 'implementation') return '<span class="imp" title="not an instruction: nothing to follow">' + (it.kind === 'code' ? 'code' : 'implementation') + '</span>' + many;
  return many;
}
const installClass = (v) => (v === 'default' ? '' : v === 'opt-in' ? 'ac' : 'dim');
let seq = 0;
function row(it, maxSize, facetLabel) {
  // The chips already name every owner (all of them show when the row is open): the detail holds only what the row does not.
  const detail = [['path', '<code>' + esc(it.path) + '</code>']].concat(it.full ? [['full text', esc(it.full)]] : [])
    .concat(it.facet ? [[facetLabel || 'facet', esc(it.facet)]] : []).concat(it.size != null ? [['always loaded', num(it.size) + ' characters (name + description, in every session)']] : [])
    .concat(it.state === 'instruction' ? [['enforced by', 'nothing: no rule, seal, case, coverage case or check names it']] : []).concat(it.detail.map((d) => [d[0], esc(d[1])]));
  const w = it.size != null && maxSize ? Math.round((it.size / maxSize) * 100) : 0; const id = 'd-' + (++seq);
  return '<div class="row" data-row data-state="' + it.state + '"' + (['coverage', 'form', 'instruction'].includes(it.state) ? ' data-ne="1"' : '') + '>'
    + '<span class="nm"><a href="../' + esc(it.path) + '">' + esc(it.name) + '</a></span>'
    + '<span class="ds"><button type="button" class="tgl" aria-expanded="false" aria-controls="' + id + '">' + md(it.description) + '</button></span>'
    + '<span class="tg"><i class="mb' + (it.tag === 'code only' ? ' ac' : '') + '">' + esc(it.tag) + '</i></span>'
    + '<span class="fc">' + esc(it.facet) + '</span>'
    + '<span class="en">' + enforcementCell(it) + '</span>'
    + '<span class="in"><i class="mb ' + installClass(it.install) + '">' + esc(it.install) + '</i></span>'
    + '<span class="sz" style="--w:' + w + '%">' + (it.size != null ? num(it.size) : '') + '</span>'
    + '<div class="dt" id="' + id + '">' + detail.map((d) => '<div><span class="k">' + esc(d[0]) + '</span> ' + d[1] + '</div>').join('') + '</div></div>';
}
function extra(x) {
  if (!x.rows.length) return '';
  return '<details class="ex' + (x.wide ? ' wide' : '') + '"' + (x.rows.length <= 8 && !x.collapsed ? ' open' : '') + '><summary>' + esc(x.title) + ' <span class="muted">(' + x.rows.length + (x.summary ? ': ' + esc(x.summary) : '') + ')</span></summary><table><thead><tr>' + x.head.map((h) => '<th>' + esc(h) + '</th>').join('') + '</tr></thead><tbody>'
    + x.rows.map((r) => '<tr>' + r.map((c, i) => '<td' + (i ? ' data-l="' + esc(x.head[i]) + '"' : '') + '>' + md(c) + '</td>').join('') + '</tr>').join('') + '</tbody></table></details>';
}
function panel(tab, maxSize) {
  const head = '<div class="row h"><span>name</span><span>what it is</span><span>tag</span><span>' + esc(tab.facetLabel) + '</span><span>what enforces it</span><span>installed</span><span>chars</span></div>';
  let last = null; let open = false; let body = '';
  for (const it of tab.items) {
    const g = it.group || '';
    if (!open || g !== last) { if (open) body += '</div>'; if (g) body += '<h3 class="gh">' + esc(g) + '</h3>'; body += '<div class="rows">' + head; open = true; last = g; }
    body += row(it, maxSize, tab.facetLabel);
  }
  if (open) body += '</div>';
  return '<section class="panel" id="p-' + tab.id + '" role="tabpanel" aria-labelledby="t-' + tab.id + '" data-tab="' + tab.id + '"><p class="q">' + esc(tab.question) + ' <span class="muted">Folders: ' + tab.claims.map((c) => '<code>' + esc(c) + '</code>').join(' ') + '</span></p>'
    + (EXTRAS_FIRST.includes(tab.id) ? tab.extras.map(extra).join('') + body : body + tab.extras.map(extra).join('')) + '<p class="empty" hidden data-empty>No row on this tab matches.</p></section>';
}

const SCRIPT = `(function(){
var d=document,root=d.documentElement;root.className+=' js';
var tabs=[].slice.call(d.querySelectorAll('nav button')),panels=[].slice.call(d.querySelectorAll('.panel')),rows=[].slice.call(d.querySelectorAll('[data-row]'));
var q=d.getElementById('q'),io=d.getElementById('io'),ioN=d.getElementById('ioN'),theme=d.getElementById('theme'),all=ioN.textContent;
rows.forEach(function(r){r._t=r.textContent.toLowerCase()});
function show(id,keep){tabs.forEach(function(b){b.setAttribute('aria-selected',String(b.dataset.tab===id));b.tabIndex=b.dataset.tab===id?0:-1});
 panels.forEach(function(p){p.hidden=p.dataset.tab!==id});if(!keep&&history.replaceState)history.replaceState(null,'','#'+id)}
function current(){var b=tabs.filter(function(x){return x.getAttribute('aria-selected')==='true'})[0];return b?b.dataset.tab:tabs[0].dataset.tab}
function apply(){var s=q.value.trim().toLowerCase().split(/\\s+/).filter(Boolean),only=io.checked,n0=0,per={};
 rows.forEach(function(r){var ok=s.every(function(w){return r._t.indexOf(w)>-1});
  if(r.dataset.ne==='1'&&ok)n0++;if(only&&r.dataset.ne!=='1')ok=false;r.hidden=!ok;var p=r.closest('.panel').dataset.tab;if(ok)per[p]=(per[p]||0)+1});
 ioN.textContent=s.length?'not enforced: '+n0+' match the filter':all;
 panels.forEach(function(p){var n=per[p.dataset.tab]||0;[].forEach.call(p.querySelectorAll('.rows'),function(b){var any=!!b.querySelector('[data-row]:not([hidden])');b.hidden=!any;var h=b.previousElementSibling;if(h&&h.className==='gh')h.hidden=!any});
  [].forEach.call(p.querySelectorAll('details.ex'),function(x){x.hidden=!!(s.length||only)});
  p.querySelector('[data-empty]').hidden=n>0||!p.querySelector('[data-row]')});
 tabs.forEach(function(b){var n=per[b.dataset.tab]||0;b.querySelector('.n').textContent=n;b.classList.toggle('none',n===0)});
 if((s.length||only)&&!per[current()]){var f=tabs.filter(function(b){return per[b.dataset.tab]})[0];if(f)show(f.dataset.tab,true)}}
tabs.forEach(function(b){b.addEventListener('click',function(){show(b.dataset.tab)});
 b.addEventListener('keydown',function(e){var i=tabs.indexOf(b),n=e.key==='ArrowRight'?i+1:e.key==='ArrowLeft'?i-1:-1;if(n>=0){e.preventDefault();var t=tabs[(n+tabs.length)%tabs.length];show(t.dataset.tab);t.focus()}})});
function open(r){var o=!r.classList.contains('open');r.classList.toggle('open',o);r.querySelector('.tgl').setAttribute('aria-expanded',String(o))}
d.addEventListener('click',function(e){var m=e.target.closest('button.more');
 if(m){var w=m.closest('.row'),o=!w.classList.contains('more');w.classList.toggle('more',o);m.setAttribute('aria-expanded',String(o));m.textContent=o?'less':'+'+m.dataset.n;return}
 if(e.target.closest('a')||e.target.closest('.dt'))return;var r=e.target.closest('.row[data-row]');if(r)open(r)});
q.addEventListener('input',apply);io.addEventListener('change',apply);
theme.addEventListener('click',function(){var t=root.getAttribute('data-theme'),dark=t?t==='dark':matchMedia('(prefers-color-scheme: dark)').matches;root.setAttribute('data-theme',dark?'light':'dark')});
if(matchMedia('(max-width:760px)').matches)[].forEach.call(d.querySelectorAll('details.ex'),function(x){x.open=false});
var h=(location.hash||'').slice(1);show(tabs.some(function(b){return b.dataset.tab===h})?h:tabs[0].dataset.tab,true);apply();
})();`;

/** The page, as one string. data: the object scripts/guide.js builds. */
function render(data, tokenFile) {
  seq = 0;
  const k = data.kit; const t = k.totals; const al = t.alwaysLoaded; const pct = al.budget ? Math.min(100, Math.round((al.chars / al.budget) * 100)) : 0;
  const maxSize = Math.max.apply(null, [0].concat(data.tabs.map((x) => x.items.map((i) => i.size || 0)).reduce((a, b) => a.concat(b), [])));
  return '<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>' + esc(k.name) + ' · guide</title>\n<style>' + css(tokens(tokenFile)) + '</style>\n</head>\n<body>\n<main>\n'
    + '<header class="top">\n<div class="t1"><h1>' + esc(k.name) + ' <span class="muted">guide</span></h1><button class="btn" id="theme" type="button" aria-label="Switch between light and dark" title="Switch between light and dark">theme</button></div>\n'
    + '<p class="lede">' + esc(k.sentence) + '</p>\n'
    + '<ol class="stops">' + k.stops.map((s) => '<li><b>' + s.n + ' · ' + esc(s.title) + '</b> ' + esc(s.does) + '</li>').join('') + '</ol>\n'
    + '<ul class="tot"><li><b>' + t.skills + '</b> skills</li><li><b>' + t.vendored + '</b> vendored <span class="muted">+ ' + t.linkOnly + ' link only</span></li><li><b>' + t.agents + '</b> agents</li><li><b>' + t.rules + '</b> rules</li><li><b>' + t.evalCases + '</b> eval cases</li><li><b>' + t.decisions + '</b> decisions</li></ul>\n'
    + '<div class="load"><span>always loaded: <b>' + num(al.chars) + '</b>' + (al.budget ? ' of ' + num(al.budget) + ' characters' : ' characters') + ' (skills ' + num(al.skills) + ' · agents ' + num(al.agents) + ' · hooks ' + num(al.hooks) + ')</span>' + (al.budget ? '<span class="meter" title="' + pct + '% of the budget"><i style="width:' + pct + '%"></i></span>' : '') + '</div>\n'
    + '<div class="ctl"><input type="search" id="q" placeholder="Filter rows on every tab (name, text, rule, model...)" aria-label="Filter rows across all tabs" autocomplete="off"><label><input type="checkbox" id="io"> show only: <span id="ioN">' + notEnforcedText(t) + '</span></label></div>\n'
    + '<ul class="legend">'
    + '<li><span class="mb ok">enforced</span> a hook rule, seal, independence guard, receipt requirement or Level 1 mechanics case blocks, refuses, fails or records when it is not followed.</li>'
    + '<li><span class="mb cv">coverage</span> a Level 1 coverage case: the reviewer\'s checklist names it; nothing fails if the model misses it.</li>'
    + '<li><span class="mb fm">form checked</span> a --check script or test validates only its shape or sync (most rows: a lint reads every guide, decision and vendored skill).</li>'
    + '<li><span class="mb am">instruction only</span> none of the three: only the text asks for it.</li>'
    + '<li><span class="mb dim">implementation</span> code, hook rules and eval cases are the means, not instructions: counted nowhere.</li>'
    + '<li><span class="mb dim">run by agents</span> the four full-run eval cases and the flow-against-a-plain-prompt set: blind runs by agents, not checked on a change.</li>'
    + '<li><span class="mb off">off by default</span> a rule that is off unless the user switches it on enforces nothing until then.</li>'
    + '</ul>\n'
    + '<nav role="tablist" aria-label="Parts of the kit">' + data.tabs.map((x) => '<button type="button" role="tab" id="t-' + x.id + '" data-tab="' + x.id + '" aria-controls="p-' + x.id + '" aria-selected="false">' + esc(x.title) + '<span class="n">' + x.items.length + '</span></button>').join('') + '</nav>\n</header>\n'
    + data.tabs.map((x) => panel(x, maxSize)).join('\n') + '\n<p class="foot">Built from the repo by <code>node src/scripts/guide.js</code>; <code>--check</code> fails when this page is out of date. The same data on demand: <code>node src/scripts/guide.js --json</code>. Click a row for the full text.</p>\n</main>\n<script>' + SCRIPT + '</script>\n</body>\n</html>\n';
}
module.exports = { render, tokens, esc, md };

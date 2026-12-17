'use strict';
// T2: the parts library (src/workflow/skills/flow/parts). Pages are built from these parts only.
// API under test:
//   parts/index.js : esc(s), chip(text, {warn}), sectionHeader(num, text), table({head:[..], rows:[[..]]}),
//                    nav({task, stage, done:[..]}), foot(buttons:[{label,id?,kind?:'primary'|'secondary',hidden?}]),
//                    shell({title, task, stage, done, body, buttons}), STAGES, CSS, SCRIPT
//   parts/look.css : the sample pages' shared CSS + the approved-look overrides
//   parts/page.js  : module.exports = the ONE script text (a string)
//   parts/validate.js : validate(kind, data) -> [error strings]; [] when valid; names the field path
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path'); const vm = require('vm');
const dir = path.join(__dirname, '..', 'parts');
const P = require('../parts/index.js');
const V = require('../parts/validate.js');
const SCRIPT = require('../parts/page.js');
const fx = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', n + '.json'), 'utf8'));
const clone = (o) => JSON.parse(JSON.stringify(o));
const reorder = (o) => Array.isArray(o) ? o.map(reorder) : (o && typeof o === 'object') ? Object.fromEntries(Object.keys(o).reverse().map((k) => [k, reorder(o[k])])) : o;
const CSS = fs.readFileSync(path.join(dir, 'look.css'), 'utf8');

const page = () => ({
  title: 'Lock an account', task: 'Lock an account', stage: 'plan', done: ['interview'],
  body: P.sectionHeader(2, 'Questions') + P.chip('S · Sonnet') + P.table({ head: ['ID', 'What'], rows: [['T1', 'Count tries'], ['T2', 'Lock']] }),
  buttons: [{ label: 'Change plan', kind: 'secondary', id: 'back' }, { label: 'Approve', kind: 'primary', id: 'go' }],
});

test('the same data with keys in another order gives byte-identical HTML', () => {
  const a = P.shell(page()); const b = P.shell(reorder(page()));
  assert.equal(a, b);
  assert.equal(P.table({ head: ['A'], rows: [['x']] }), P.table({ rows: [['x']], head: ['A'] }));
  assert.equal(P.chip({ text: 'x', warn: true }), P.chip(reorder({ text: 'x', warn: true })));
});
test('all text is HTML-escaped', () => {
  const d = page(); d.title = '<script>alert(1)</script>'; d.task = 'a & "b" <i>';
  const h = P.shell(d);
  assert.doesNotMatch(h, /<script>alert\(1\)/); assert.match(h, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/); assert.match(h, /a &amp; &quot;b&quot; &lt;i&gt;/);
  assert.match(P.chip('<b>'), /&lt;b&gt;/); assert.match(P.table({ head: ['<h>'], rows: [['<r>']] }), /&lt;h&gt;[\s\S]*&lt;r&gt;/);
});

test('validate: an unknown field is refused and its path is named', () => {
  const q = fx('questions'); q.questions[0].options[1].colour = 'red';
  assert.ok(V.validate('questions', q).some((e) => e.includes('questions[0].options[1].colour')));
  const p = fx('plan'); p.tasks[1].bogus = 1;
  assert.ok(V.validate('plan', p).some((e) => e.includes('tasks[1].bogus')));
  const p2 = fx('plan'); p2.spec.extra = 'x';
  assert.ok(V.validate('plan', p2).some((e) => e.includes('spec.extra')));
  const x = fx('explain'); x.summary.nope = 'x';
  assert.ok(V.validate('explain', x).some((e) => e.includes('summary.nope')));
  const top = fx('questions'); top.surprise = true;
  assert.ok(V.validate('questions', top).some((e) => e.includes('surprise')));
});
test('validate: an unknown kind is refused and named; build data with an unknown field is refused with its path', () => {
  assert.ok(V.validate('bogus', {}).some((e) => e.includes('bogus')));
  const e = V.validate('build', { title: 'x', zzz: 1 });
  assert.ok(Array.isArray(e) && e.some((m) => m.includes('zzz')));
});
for (const kind of ['questions', 'plan', 'explain']) {
  test('validate: the current ' + kind + ' fixture still validates', () => assert.deepEqual(V.validate(kind, fx(kind)), []));
}
test('validate: the real .flow/plan.json still validates', () => {
  // .flow/ is never committed (the plan is throwaway): a checkout with a flow open checks its real plan, any other the fixture.
  const f = path.join(__dirname, '..', '..', '..', '..', '..', '.flow', 'plan.json');
  assert.deepEqual(V.validate('plan', fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : fx('plan')), []);
});
test('validate: key order of the data does not change the verdict', () => {
  for (const kind of ['questions', 'plan', 'explain']) assert.deepEqual(V.validate(kind, reorder(fx(kind))), []);
});

test('nav: has the 4 stages, marks the current one and ticks the done ones', () => {
  const h = P.nav({ task: 'My task', stage: 'plan', done: ['interview'] });
  for (const s of ['Interview', 'Plan', 'Build', 'Result']) assert.match(h, new RegExp('>' + s + '<'));
  assert.equal((h.match(/data-stage="/g) || []).length, 4);
  for (const s of ['interview', 'plan', 'build', 'result']) assert.match(h, new RegExp('data-stage="' + s + '"'));
  assert.match(h, /<li class="[^"]*\bcur\b[^"]*"[^>]*>(?:(?!<li)[\s\S])*?data-stage="plan"/);
  assert.match(h, /<li class="[^"]*\bdone\b[^"]*"[^>]*>(?:(?!<li)[\s\S])*?data-stage="interview"/);
  assert.match(h, /aria-current="step"/); assert.match(h, /My task/);
  assert.deepEqual(P.STAGES, ['interview', 'plan', 'build', 'result']);
});

// run the one script against a stub page
function run() {
  const l = {}; const posted = []; const clicks = [];
  const doc = { addEventListener: (t, f) => { (l[t] = l[t] || []).push(f); }, getElementById: (id) => (id === 'wsend' ? { click: () => clicks.push('send') } : null), querySelector: () => null };
  const win = { parent: { postMessage: (m) => posted.push(m) }, addEventListener: doc.addEventListener };
  const ctx = vm.createContext({ window: win, document: doc, console });
  vm.runInContext(SCRIPT, ctx);
  const fire = (t, e) => { e.preventDefault = e.preventDefault || (() => { e.prevented = true; }); (l[t] || []).forEach((f) => f(e)); (l.DOMContentLoaded || []).length; return e; };
  return { posted, clicks, fire, l };
}
test('script: a stage click posts {flowGo: stage} to the parent window', () => {
  const r = run();
  r.fire('click', { target: { closest: (s) => (s === '[data-stage]' ? { getAttribute: () => 'build' } : null) } });
  assert.deepEqual(r.posted, [{ flowGo: 'build' }]);
  const n = r.posted.length; r.fire('click', { target: { closest: () => null } }); assert.equal(r.posted.length, n);
});
test('script: Esc posts {flowClose: true}', () => {
  const r = run(); r.fire('keydown', { key: 'Escape', target: { tagName: 'BODY' } });
  assert.deepEqual(r.posted, [{ flowClose: true }]);
});
test('script: in the chat box Enter sends, Shift+Enter makes a new line', () => {
  const r = run(); const t = { tagName: 'TEXTAREA', id: 'wtext' };
  const e1 = r.fire('keydown', { key: 'Enter', shiftKey: false, target: t }); assert.equal(r.clicks.length, 1); assert.equal(e1.prevented, true);
  const e2 = r.fire('keydown', { key: 'Enter', shiftKey: true, target: t }); assert.equal(r.clicks.length, 1); assert.notEqual(e2.prevented, true);
  r.fire('keydown', { key: 'Enter', shiftKey: false, isComposing: true, target: t }); assert.equal(r.clicks.length, 1);
  assert.deepEqual(r.posted, []);
});
test('shell: carries the one script and the one CSS, nothing from the network', () => {
  const h = P.shell(page());
  assert.ok(h.includes(SCRIPT)); assert.ok(h.includes(CSS)); assert.doesNotMatch(h, /https?:\/\//);
});

test('css: the approved chat details are there', () => {
  assert.match(CSS, /\.chathead\{display:none/);                                   // no chat heading
  assert.match(CSS, /\.thread,\.thread:empty\{[^}]*overflow-y:auto[^}]*#F4F5F7/);     // grey, scrolling thread panel
  assert.match(CSS, /\.thread,\.thread:empty\{[^}]*height:clamp\(/);                  // fixed height, shown when empty
  assert.match(CSS, /\.wbox #wwait\{[^}]*display:inline-flex/);                       // "Claude is answering" pill inside the input bar
  assert.match(CSS, /\.wbox #wwait\{[^}]*border-radius:999px/);
  assert.match(CSS, /\.wbox\{[^}]*position:sticky;bottom:0/);                         // input pinned
  assert.match(CSS, /\.cols2 > \.b\{background:#fff/);                                // white right column
  assert.match(CSS, /\.opts\{gap:0 !important;border-top:1px solid var\(--line\)\}/); // flat option list
});
test('css: the foot sits bottom right and holds the buttons', () => {
  assert.match(CSS, /\.foot\{[^}]*justify-content:flex-end/);
  const f = P.foot([{ label: 'Back', kind: 'secondary', id: 'back' }, { label: 'Start', kind: 'primary', id: 'go', hidden: true }]);
  assert.match(f, /^<div class="foot"><div class="actions">/);
  assert.match(f, /<button class="btn btn-secondary" type="button" id="back">Back<\/button>/);
  assert.match(f, /<button class="btn btn-primary" type="button" id="go" hidden>Start<\/button>/);
  const h = P.shell(page()); assert.ok(h.indexOf('class="foot"') > h.indexOf('</nav>'));
  assert.equal((h.match(/class="foot"/g) || []).length, 1);
});

'use strict';
// T9: the interview foot ends with Plan and Auto mode, and the chat dock sits where the approved look puts it.
//   Foot (left to right): Back · Use recommended · Plan · Auto mode. Plan = btn-secondary (#plan), Auto mode = btn-primary (#auto).
//   Both appear when Start used to (every question answered), both save answers/main {ans, submitted, mode: "plan"|"auto"} and copy the
//   same answer text; only Auto mode's text ends with one more line, exactly "Mode: auto".
//   Dock: the thread panel is above the input bar (.wbox) in the output, and in the layout the right column does not scroll as a whole:
//   only the question scrolls, the thread and the input stay at its bottom (the input is never drawn above the thread).
// The page script is run here in a vm with a small fake document: clicks are called, nothing is drawn.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path'); const vm = require('vm');
const I = require('../parts/interview.js');
const P = require('../parts/index.js');
const { pageScript } = require('./live-page.js');
const data = () => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'pages', 'questions-groups.json'), 'utf8'));
const page = () => I.interviewPage(data());

const foot = (h) => h.match(/<div class="foot"><div class="actions">([\s\S]*?)<\/div><\/div>/)[1];
const buttons = (h) => [...foot(h).matchAll(/<button class="btn btn-(\w+)" type="button" id="(\w+)"( hidden)?>([^<]*)<\/button>/g)]
  .map((m) => ({ kind: m[1], id: m[2], hidden: !!m[3], label: m[4] }));

test('the foot: Back · Use recommended · Plan · Auto mode, Auto mode primary, Plan secondary, the last two hidden until the check', () => {
  const b = buttons(page());
  assert.deepEqual(b.map((x) => x.label), ['Back', 'Use recommended', 'Plan', 'Auto mode']);
  assert.deepEqual(b.map((x) => x.id), ['back', 'unsure', 'plan', 'auto']);
  assert.deepEqual(b.map((x) => x.kind), ['secondary', 'secondary', 'secondary', 'primary']);
  assert.deepEqual(b.map((x) => x.hidden), [false, false, true, true]);
  assert.doesNotMatch(foot(page()), /Start|id="go"/, 'the single Start button is gone');
  assert.equal((page().match(/class="foot"/g) || []).length, 1);
});

test('the chat dock in the output: the thread panel comes before the input bar, the "Claude is answering" line belongs to the input', () => {
  const h = page();
  assert.ok(h.indexOf('id="opts"') < h.indexOf('id="thread"'));
  assert.ok(h.indexOf('id="thread"') < h.indexOf('class="wbox"'), 'thread before .wbox');
  assert.ok(h.indexOf('class="wbox"') < h.indexOf('id="wtext"'));
  // the shared script moves #wwait into .wbox next to Send (the pill), so it must find both
  assert.match(P.SCRIPT, /s\.parentNode\.insertBefore\(w, s\)/);
  assert.match(h, /id="wsend"/); assert.match(h, /id="wwait"/);
});

test('css: the thread has a lower order than the input, and only the question scrolls so the dock stays at the bottom', () => {
  const css = P.CSS;
  const order = (sel) => Number((css.match(new RegExp('\\n' + sel.replace(/[.#]/g, '\\$&') + '\\{[^}]*?order:(\\d+)')) || [, NaN])[1]);
  assert.ok(order('.thread') < order('.wbox'), 'thread order < input order');
  const wide = css.slice(css.lastIndexOf('/* T9 chat dock'));
  assert.ok(wide.length > 0 && wide.length < css.length, 'the T9 dock block is in the CSS');
  assert.match(wide, /@media \(min-width:861px\)\{[^@]*\.cols2 > \.b\{[^}]*overflow:hidden/);   // the column itself does not scroll
  assert.match(wide, /#ask-view,#check-view\{[^}]*flex:1 1 auto[^}]*overflow-y:auto/);          // the question scrolls
  assert.match(wide, /\.dockline,\.thread,\.wbox\{[^}]*flex:none/);                             // the dock keeps its size at the bottom
});

// --- run the page script with a fake document
function boot() {
  const h = page();
  const run = pageScript(h); // the page's own script; the live look's scripts (every page, 18 Dec) follow it
  const els = {}; const timers = []; const sets = []; const copied = [];
  const el = (id) => els[id] || (els[id] = {
    id, style: {}, dataset: {}, firstChild: {}, hidden: false, disabled: false, textContent: '', innerHTML: '', value: '', on: {},
    addEventListener(t, f) { this.on[t] = f; }, focus() {}, querySelector() { return null; }, closest() { return null; },
  });
  const db = { doc: (p) => ({ set: (o) => { sets.push({ path: p, data: o }); return Promise.resolve(); }, onSnapshot() {} }),
    collection: () => ({ onSnapshot() {}, get: () => Promise.resolve({ docs: [] }), add: () => Promise.resolve({ id: 'x' }) }) };
  const ctx = vm.createContext({
    document: { documentElement: { lang: 'en' }, getElementById: el }, window: { claude: { use: (n) => Promise.resolve(n === 'db' ? db : null) } },
    navigator: { clipboard: { writeText: (t) => { copied.push(t); return Promise.resolve(); } } },
    setTimeout: (f) => { timers.push(f); return 0; }, setInterval: () => 0, Date, JSON, Set, Math, Array, Object, String, Number, Promise, parseFloat, isFinite,
  });
  vm.runInContext(run, ctx);
  const flush = async () => { for (let k = 0; k < 5; k++) { while (timers.length) timers.shift()(); await new Promise((r) => setImmediate(r)); } };
  return { el, sets, copied, flush };
}
async function answerAll(b) {
  await b.flush();
  assert.equal(b.el('plan').hidden, true); assert.equal(b.el('auto').hidden, true, 'hidden while a question is open');
  for (let k = 0; k < 20 && b.el('plan').hidden; k++) {
    b.el('opts').on.click({ target: { closest: (s) => (s === '.opt[data-k]' ? { dataset: { k: '0' } } : null) } });
    await b.flush();
  }
}
const submitted = (b) => b.sets.filter((s) => s.path === 'answers/main' && s.data.submitted).pop().data;

test('both buttons show when Start used to (every question answered), not before', async () => {
  const b = boot(); await answerAll(b);
  assert.equal(b.el('plan').hidden, false); assert.equal(b.el('auto').hidden, false);
  assert.equal(b.el('unsure').hidden, true, 'Use recommended leaves with the questions, as before');
});

test('Plan: saves answers/main with mode "plan" and copies the answers ending with the line "Mode: plan"', async () => {
  const b = boot(); await answerAll(b);
  b.el('plan').on.click(); await b.flush();
  const s = submitted(b);
  assert.equal(s.mode, 'plan'); assert.equal(typeof s.submitted, 'string'); assert.ok(Array.isArray(s.ans) && s.ans.length >= 6 && s.ans.every((a) => a !== null));
  assert.equal(b.copied.length, 1); assert.equal(b.copied[0].split('\n').pop(), 'Mode: plan'); assert.equal((b.copied[0].match(/Mode:/g) || []).length, 1);
  assert.equal(b.el('copied').textContent, 'Copied — paste it in the chat'); // T10: no comments in this view → copy fallback
});

test('Auto mode: saves mode "auto", copies the same text plus exactly one last line "Mode: auto"', async () => {
  const p = boot(); await answerAll(p); p.el('plan').on.click(); await p.flush();
  const a = boot(); await answerAll(a); a.el('auto').on.click(); await a.flush();
  const s = submitted(a);
  assert.equal(s.mode, 'auto'); assert.equal(typeof s.submitted, 'string'); assert.deepEqual(s.ans, submitted(p).ans);
  assert.equal(a.copied.length, 1);
  assert.equal(a.copied[0].split('\n').slice(0, -1).join('\n'), p.copied[0].split('\n').slice(0, -1).join('\n'));
  assert.equal(a.copied[0].split('\n').pop(), 'Mode: auto');
  assert.equal((a.copied[0].match(/Mode:/g) || []).length, 1);
  assert.equal(a.el('copied').textContent, 'Copied — paste it in the chat'); // T10: copy fallback
});

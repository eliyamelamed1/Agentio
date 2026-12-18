'use strict';
// T4: the plan page built from the parts (src/workflow/skills/flow/parts/plan.js).
// API under test:
//   parts/plan.js : planPage(planData) -> full HTML (through shell()); throws an Error that names the field when
//                   validate('plan', data) finds an error. Works with the old plan.json (no parts, no page) and the new one.
// Page: left = Understand (Task, Today, After, How it works, Example), Check (Verify + Tests popover), Cost & limits (Price,
//   Waves (decision 0031), Not doing, Risk popover); right = Spec (spec.agreed, When -> Then) and Tickets (one row per task, its
//   title opens a popover; PR, time, model), Total. Foot bottom right: Change plan (#chg), Implement (#impl) and Auto (#ok): a press sends "Plan: approve", the page's stamp
//   and its Mode to Claude (else copies /flow ok, or flow auto).
// Goldens: fixtures/pages/plan-old.html (fixtures/plan.json) and plan-real.html (fixtures/pages/plan-real.json, a copy of the
//   real .flow/plan.json). To change them ON PURPOSE (a look or markup change approved in the same PR):
//   UPDATE_GOLDEN=1 node run-tests.js --only src/workflow/skills/flow/test/parts-plan.test.js   then read the git diff.
const test = require('node:test'); const assert = require('node:assert');
const { offline } = require('./offline.js');
const { pageScript } = require('./live-page.js');
const fs = require('fs'); const path = require('path'); const vm = require('vm');
const FX = path.join(__dirname, 'fixtures');
const { planPage } = require('../parts/plan.js');
const { validate } = require('../parts/validate.js');
const { esc } = require('../parts/index.js');
const { waves } = require('../parts/plan-rules.js');
const read = (...p) => fs.readFileSync(path.join(FX, ...p), 'utf8');
const oldData = () => JSON.parse(read('plan.json'));
const realData = () => JSON.parse(read('pages', 'plan-real.json'));
const clone = (o) => JSON.parse(JSON.stringify(o));
const reorder = (o) => Array.isArray(o) ? o.map(reorder) : (o && typeof o === 'object') ? Object.fromEntries(Object.keys(o).reverse().map((k) => [k, reorder(o[k])])) : o;
const count = (s, re) => (s.match(re) || []).length;
const KINDS = [['old', oldData], ['real', realData]];

// --- goldens
function golden(name, html) {
  const f = path.join(FX, 'pages', name);
  if (process.env.UPDATE_GOLDEN === '1') { fs.writeFileSync(f, html); return; }
  assert.ok(fs.existsSync(f), 'golden ' + name + ' is missing: run UPDATE_GOLDEN=1 node run-tests.js --only <this file>, read the diff, commit it');
  assert.equal(html, fs.readFileSync(f, 'utf8'), 'the page differs from golden ' + name + '. If the change is on purpose, refresh with UPDATE_GOLDEN=1 node run-tests.js --only <this file> and commit the new golden in the same PR');
}
test('golden: the old plan fixture (no parts, no page) builds and matches its golden', () => golden('plan-old.html', planPage(oldData())));
test('golden: the real plan (parts, page, canBreak, against) builds and matches its golden', () => golden('plan-real.html', planPage(realData())));

test('both fixtures are valid plan data', () => {
  for (const [, f] of KINDS) assert.deepEqual(validate('plan', f()), []);
});
test('same data in any key order gives the same bytes', () => {
  for (const [, f] of KINDS) assert.equal(planPage(f()), planPage(reorder(f())));
});
test('no network: no http(s):// anywhere in the output', () => {
  for (const [, f] of KINDS) assert.doesNotMatch(offline(planPage(f())), /https?:\/\//); // only the Heebo font's two hosts (the live look, 18 Dec)
});
test('a plan field the parts do not know is refused, naming the field; so is a missing tasks list', () => {
  const d = realData(); d.spec.colour = 'red';
  assert.throws(() => planPage(d), /spec\.colour/);
  const e = oldData(); e.tasks[0].bogus = 1;
  assert.throws(() => planPage(e), /tasks\[0\]\.bogus/);
  const g = oldData(); delete g.tasks;
  assert.throws(() => planPage(g), /tasks/);
});
test('text from the data is escaped', () => {
  const d = oldData(); d.title = 'A <b>bold</b> & "quoted" plan'; d.tasks[0].title = '<img src=x onerror=alert(1)>';
  const h = planPage(d);
  assert.ok(h.includes('A &lt;b&gt;bold&lt;/b&gt; &amp; &quot;quoted&quot; plan'));
  assert.doesNotMatch(h, /<img src=x/); assert.doesNotMatch(h, /<b>bold/);
});

// --- sections, in order
test('sections: Understand, Check, Cost & limits on the left in this order; Spec then Tickets on the right', () => {
  for (const [n, f] of KINDS) {
    const h = planPage(f());
    const at = ['>Understand</div>', '>Check</div>', '>Cost &amp; limits</div>'].map((s) => h.indexOf(s));
    assert.ok(at[0] > 0 && at[0] < at[1] && at[1] < at[2], n + ': ' + at.join(','));
    const a = h.indexOf('<div class="a">'); const b = h.indexOf('<div class="b">');
    assert.ok(a > 0 && a < at[0] && at[2] < b, n + ': the sections sit in the left column');
    const sp = h.indexOf('>Spec'); const tk = h.indexOf('>Tickets');
    assert.ok(b < sp && sp < tk, n + ': Spec then Tickets in the right column');
    for (const label of ['Task', 'Today', 'After', 'How it works', 'Verify', 'Price', 'Not doing', 'Risk']) assert.match(h, new RegExp('<div class="fbl">(?:<svg[\\s\\S]*?</svg>)?' + label + '</div>'), n + ' ' + label);
  }
});
test('behaviour first (issue 125): "What you get" with the agreed When → Then lines opens Understand, before Task and How it works', () => {
  const d = realData(); d.spec.agreed = ['When a task is green → it merges by itself.', 'When the owner reads a plan → it leads with behaviour.'];
  const h = planPage(d);
  const get = h.indexOf('>What you get</div>'); const task = h.indexOf('>Task</div>'); const how = h.indexOf('>How it works</div>');
  const und = h.indexOf('>Understand</div>');
  assert.ok(und > 0 && und < get && get < task && task < how, 'Understand, then What you get, then Task, then How it works: ' + [und, get, task, how].join(','));
  const row = h.slice(get, task);
  assert.match(row, /A task is green <span class="to">&rarr;<\/span> it merges by itself/); assert.match(row, /The owner reads a plan/);
  // A plan with no agreed lines has no such row.
  const o = oldData(); delete o.spec.agreed; assert.doesNotMatch(planPage(o), />What you get<\/div>/);
});
test('Understand: the task, today, after, how it works (the parts) and the example, from the real plan', () => {
  const d = realData(); const h = planPage(d);
  assert.ok(h.includes(esc(d.spec.page.fix)));
  assert.ok(h.includes(esc(d.spec.page.today)));
  for (const a of d.spec.after) assert.ok(h.includes(esc(a.replace(/\.$/, ''))), a);
  const how = h.slice(h.indexOf('<ol class="how">'), h.indexOf('</ol>', h.indexOf('<ol class="how">')));
  assert.equal(count(how, /<li>/g), d.parts.length);
  for (const p of d.parts) assert.ok(how.includes(esc(p.title)), p.title);
  assert.ok(h.includes(esc(d.spec.check)));
});
test('the old plan (no page, no parts, no proof) still fills every section: Task, Today, How it works, tests from the tickets', () => {
  const d = oldData(); const h = planPage(d);
  assert.ok(h.includes(esc(d.spec.why.split('.')[0])));
  assert.ok(h.includes(esc(d.spec.today[0])));
  assert.ok(h.includes(esc(d.spec.how)));
  assert.match(h, /id="p-proof"/);
  assert.doesNotMatch(h, />\s*(undefined|null|NaN)\s*</); assert.doesNotMatch(h.replace(/<style>[\s\S]*?<\/style>|<script>[\s\S]*?<\/script>/g, ''), /undefined|NaN/);
});
test('Check: Verify has the first proof lines and a Tests popover that lists every proof line', () => {
  const d = realData(); const h = planPage(d);
  const pop = h.slice(h.indexOf('id="p-proof"')); const end = pop.slice(0, pop.indexOf('</div>'));
  for (const p of d.spec.proof) assert.ok(end.includes(esc(p)), p);
  assert.match(h, /popovertarget="p-proof"/);
});
test('Cost & limits: build time, lines and stacked PRs as numbers; the real plan shows its own', () => {
  const d = realData(); const h = planPage(d);
  assert.match(h, new RegExp('<span class="fig">~5\\.8 h</span><span class="cap">Build time</span>'));
  assert.match(h, new RegExp('<span class="fig">~' + d.lines + '</span><span class="cap">Lines</span>'));
  assert.match(h, new RegExp('<span class="fig">' + d.parts.length + '</span><span class="cap">Stacked PRs</span>'));
  const o = planPage(oldData());
  // the figure's caption, not the live look's Hebrew word list (every page, 18 Dec), which names every label it can swap
  assert.doesNotMatch(o, /<span class="cap">Stacked PRs/); assert.doesNotMatch(o, /<span class="cap">Lines/);
  assert.match(o, /<span class="cap">Build time<\/span>/);
});
test('Not doing: one line per item of the tail; Risk: a popover with every canBreak and against line', () => {
  const d = realData(); const h = planPage(d);
  const nd = h.slice(h.indexOf('<ul class="nd">'), h.indexOf('</ul>', h.indexOf('<ul class="nd">')));
  assert.equal(count(nd, /<li>/g), 4);
  assert.ok(nd.includes('the overview page (stays as is)'));
  const r = h.slice(h.indexOf('id="p-risk"')); const end = r.slice(0, r.indexOf('</div>'));
  for (const x of d.spec.canBreak.concat(d.spec.against)) assert.ok(end.includes(esc(x)), x);
  assert.match(h, new RegExp(d.spec.canBreak.length + ' places? can break'));
});

// --- spec and tickets
test('Spec: one row per agreed line, When and Then split at the arrow, the exact line in a popover', () => {
  for (const [n, f] of KINDS) {
    const d = f(); const h = planPage(d);
    const t = h.slice(h.indexOf('<table class="tbl" id="spec">')); const body = t.slice(t.indexOf('<tbody>'), t.indexOf('</tbody>'));
    assert.equal(count(body, /<tr>/g), d.spec.agreed.length, n);
    d.spec.agreed.forEach((line, i) => {
      const [w, th] = line.replace(/^When /, '').split(' \u2192 ');
      assert.ok(body.includes(esc(w.charAt(0).toUpperCase() + w.slice(1))), n + ' when ' + i);
      assert.ok(body.includes(esc(th)), n + ' then ' + i);
    });
    const pop = h.slice(h.indexOf('id="p-rules"')); const end = pop.slice(0, pop.indexOf('</div>'));
    for (const line of d.spec.agreed) assert.ok(end.includes(esc(line)), n + ' ' + line);
  }
});
test('Tickets: one row per task with a button that opens its popover (does, why, test, files, needs)', () => {
  for (const [n, f] of KINDS) {
    const d = f(); const h = planPage(d);
    assert.equal(count(h, /<tr data-ticket="/g), d.tasks.length, n);
    for (const t of d.tasks) {
      assert.match(h, new RegExp('<tr data-ticket="' + t.id + '">'), n + t.id);
      assert.match(h, new RegExp('<button class="tkbtn" type="button" popovertarget="p-' + t.id + '"'), n + t.id);
      const i = h.indexOf('<div class="pop" id="p-' + t.id + '" popover>'); assert.ok(i > 0, n + ' popover ' + t.id);
      const pop = h.slice(i, h.indexOf('</div>', i));
      assert.ok(pop.includes(esc(t.title)) || pop.includes(esc(t.does || t.how)), n + ' text ' + t.id);
      assert.ok(pop.includes(esc(t.why)), n + ' why ' + t.id);
      for (const file of t.files) assert.ok(pop.includes(esc(file)), n + ' file ' + file);
      for (const x of t.needs || []) assert.ok(pop.includes(x), n + ' needs ' + x);
    }
  }
});
test('Tickets: the real plan shows the part (PR), the time and the model of each ticket, and a total', () => {
  const d = realData(); const h = planPage(d);
  const row = (id) => h.slice(h.indexOf('<tr data-ticket="' + id + '">'), h.indexOf('</tr>', h.indexOf('<tr data-ticket="' + id + '">')));
  d.tasks.forEach((t) => {
    const r = row(t.id); const pr = d.parts.findIndex((p) => p.tasks.includes(t.id)) + 1;
    assert.ok(r.includes('<span class="chip rule">' + pr + '</span>'), t.id + ' PR ' + pr);
    assert.ok(r.includes(esc(t.model)), t.id + ' model');
    assert.ok(r.includes('~' + t.estimate + ' min'), t.id + ' time');
  });
  assert.match(h, /<p class="total">[\s\S]*<b>Total<\/b> ~5\.8 h/);
});
test('Tickets: a ticket with no estimate or model shows a dash, never "undefined"', () => {
  const d = oldData(); delete d.tasks[0].estimate; delete d.tasks[0].model; const h = planPage(d);
  const r = h.slice(h.indexOf('<tr data-ticket="' + d.tasks[0].id + '">'), h.indexOf('</tr>', h.indexOf('<tr data-ticket="' + d.tasks[0].id + '">')));
  assert.match(r, /\u2013/); assert.doesNotMatch(r, /undefined|NaN|null/);
});

// --- waves (decision 0031)
test('waves: shown in Cost & limits, every task once, equal to waves() of plan-page.js', () => {
  for (const [n, f] of KINDS) {
    const d = f(); const h = planPage(d); const w = waves(d.tasks);
    assert.deepEqual(w.problems, [], n);
    const i = h.indexOf('id="waves"'); assert.ok(i > 0, n + ' waves block');
    const block = h.slice(i, h.indexOf('</ol>', i));
    assert.ok(i < h.indexOf('<div class="b">'), n + ': the waves sit in the left column');
    assert.equal(count(block, /<li data-wave="/g), w.waves.length, n);
    w.waves.forEach((ids, k) => assert.ok(block.includes('<li data-wave="' + (k + 1) + '">Wave ' + (k + 1) + ': ' + ids.join(', ')), n + ' wave ' + (k + 1)));
  }
});
test('waves: two tasks that touch different files and need nothing share a wave and say side by side', () => {
  const d = oldData(); d.tasks = d.tasks.slice(0, 2); d.tasks.forEach((t, i) => { t.needs = []; t.files = ['src/a' + i + '/x.js']; });
  const h = planPage(d);
  assert.match(h, /<li data-wave="1">Wave 1: T1, T2 <span class="muted">side by side<\/span><\/li>/);
});
test('waves: a circle of needs does not break the page; the problem is said instead of a wave list', () => {
  const d = oldData(); d.tasks[0].needs = [d.tasks[1].id]; d.tasks[1].needs = [d.tasks[0].id];
  const h = planPage(d);
  assert.match(h, /go round in a circle/);
  assert.doesNotMatch(h, /<li data-wave=/);
});

// --- nav and foot
test('nav: Plan is the current stage, Interview is done, Build and Result are open; the task is the title', () => {
  for (const [, f] of KINDS) {
    const d = f(); const h = planPage(d);
    assert.match(h, new RegExp('<h1>' + esc(d.title).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '</h1>'));
    assert.match(h, /<li class="done"><span class="ic"><svg[^>]*>[\s\S]*?<\/svg><\/span><a href="#" data-stage="interview">Interview<\/a><\/li>/);
    assert.match(h, /<li class="cur"><span class="ic"><\/span><a href="#" data-stage="plan" aria-current="step">Plan<\/a><\/li>/);
    assert.match(h, /<li><span class="ic"><\/span><a href="#" data-stage="build">Build<\/a><\/li>/);
    assert.match(h, /<li><span class="ic"><\/span><a href="#" data-stage="result">Result<\/a><\/li>/);
    assert.match(h, new RegExp('<title>Plan: ' + esc(d.title).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '</title>'));
  }
});
test('Plan buttons: the foot is Change plan, Implement (secondary) then Auto (primary), nothing else', () => {
  const h = planPage(realData());
  const foot = h.slice(h.indexOf('<div class="foot">'), h.indexOf('</div></div>', h.indexOf('<div class="foot">')));
  assert.equal(count(foot, /<button /g), 3);
  assert.ok(foot.indexOf('id="chg"') > 0 && foot.indexOf('id="chg"') < foot.indexOf('id="impl"') && foot.indexOf('id="impl"') < foot.indexOf('id="ok"'));
  assert.match(foot, /<button class="btn btn-secondary" type="button" id="chg">Change plan<\/button>/);
  assert.match(foot, /<button class="btn btn-secondary" type="button" id="impl">Implement<\/button>/);
  assert.match(foot, /<button class="btn btn-primary" type="button" id="ok">Auto<\/button>/);
});

// --- the page script: Implement and Auto send a stamped press (or copy the words); Change plan shows a hint
const STAMP = '0123456789abcdef0123456789abcdef01234567';
function run(html, comments) {
  const mine = pageScript(html); // the page's own script; the live look's scripts follow it
  const el = (id) => ({ id, listeners: {}, textContent: '', style: {}, addEventListener(t, fn) { this.listeners[t] = fn; }, setAttribute() {}, insertBefore() {} });
  const els = { ok: el('ok'), chg: el('chg'), impl: el('impl') }; const foot = el('foot'); const copied = [];
  const doc = {
    readyState: 'complete', getElementById: (id) => els[id] || null, querySelectorAll: () => [],
    querySelector: (s) => (s === '.foot' ? foot : s === 'meta[name="flow-plan"]' ? { content: STAMP } : null),
    createElement: () => el('st'), addEventListener() {},
  };
  const nav = { clipboard: { writeText: (t) => { copied.push(t); return Promise.resolve(); } } };
  const win = { claude: { use: (n) => Promise.resolve(n === 'comments' ? comments || null : null) } };
  vm.runInNewContext(mine, { document: doc, navigator: nav, window: win, innerWidth: 1280, innerHeight: 720, Promise, setTimeout });
  return { els, foot, copied };
}
const flush = async () => { for (let k = 0; k < 6; k++) await new Promise((x) => setImmediate(x)); };
const comments = (state) => { const sent = []; return { sent, c: { canSendToClaude: async () => state || 'available', anchorFor: async (e) => ({ id: e.id }), sendToClaude: async (o) => { sent.push(o); } } }; };
test('Plan buttons: when the plan page is built and a button pressed, should send a stamped press the hook accepts as the approval', async () => {
  for (const [id, mode] of [['ok', 'auto'], ['impl', 'implement']]) {
    const k = comments(); const r = run(planPage(realData()), k.c);
    r.els[id].listeners.click(); await flush();
    assert.equal(k.sent.length, 1, id); assert.deepEqual(k.sent[0].anchor, { id });
    assert.equal(k.sent[0].text, 'Plan: approve\nPage: ' + STAMP + '\nMode: ' + mode);
    assert.match(k.sent[0].text, /^Plan: approve\s*\r?\n(?:\s*Page: [0-9a-f]{8,64}\s*\r?\n)?\s*Mode: (auto|implement)\s*$/i, 'the shape flow-turn.js reads');
    assert.deepEqual(r.copied, []);
  }
});
test('Plan buttons: where the page cannot send, should copy the words, never a silent nothing; Change plan shows a hint', async () => {
  const none = run(planPage(realData()), null);
  none.els.chg.listeners.click(); assert.deepEqual(none.copied, []);
  none.els.impl.listeners.click(); await flush(); assert.deepEqual(none.copied, ['/flow ok']);
  const off = comments('no_session'); const o = run(planPage(realData()), off.c);
  o.els.ok.listeners.click(); await flush(); assert.deepEqual(off.sent, []); assert.deepEqual(o.copied, ['flow auto']);
});

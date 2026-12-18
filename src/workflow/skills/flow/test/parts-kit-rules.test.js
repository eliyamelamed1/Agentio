'use strict';
// T11: the new-look pages keep the kit's page rules (pages.md): the page marks, the "What we change" picture, the files the plan missed.
// API under test:
//   parts/index.js        marksHtml(page, name)  the four mark lines (clear, long:, unclear:, missing:) as copyable lines; name prefixes them
//   parts/plan.js         planPage(data, ctx)    ctx = { reply, markName, modules, missed }; modules = { m, dir } | { none: true }; missed = the
//                         content of .flow/plan-missed.json ({ missed: [{ file, kind, source, task }], notes })
//   parts/result.js       resultPage(data, ctx)  ctx.modules as for the plan
//   parts/interview.js    interviewPage(data, ctx) ctx.markName
//   parts/plan-rules.js   waves, sizeProblems (moved out of plan-page.js); parts/result-items.js itemsOf (moved out of build-page.js)
// The parts never require plan-page.js or build-page.js (T7 deletes them).
const TMP = require('../../../../../test/tmp.js');
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const PARTS = path.join(__dirname, '..', 'parts');
const FX = path.join(__dirname, 'fixtures');
const { planPage } = require('../parts/plan.js');
const { resultPage } = require('../parts/result.js');
const { interviewPage } = require('../parts/interview.js');
const { marksHtml } = require('../parts/index.js');
const { withoutLook } = require('./live-page.js');
const rd = (...p) => JSON.parse(fs.readFileSync(path.join(FX, ...p), 'utf8'));
const planData = () => rd('pages', 'plan-real.json');
const resultData = () => rd('explain.json');
const ask = () => rd('pages', 'questions-groups.json');
const KEYS = ['clear', 'long:', 'unclear:', 'missing:'];

/** A project with src/ and docs/ on disk and a small modules.json (two folder boxes, one outside). */
function project() {
  const dir = TMP.make('kit-rules-');
  fs.mkdirSync(path.join(dir, 'src'), { recursive: true }); fs.mkdirSync(path.join(dir, 'docs'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'src', 'a.js'), 'x'); fs.writeFileSync(path.join(dir, 'docs', 'a.md'), 'x');
  const info = (what) => ({ what, when: 'When ' + what.toLowerCase(), inside: [['part', 'what the part does']] });
  const m = { frame: 'Toy repo', boxes: [Object.assign({ id: 'you', name: 'You', sub: 'the owner', x: 20, y: 30, outside: true }, info('You give the task.')),
    Object.assign({ id: 'src', name: 'src/', sub: 'the app', x: 220, y: 40 }, info('The app.')), Object.assign({ id: 'docs', name: 'docs/', sub: 'notes', x: 400, y: 40 }, info('Why it is built so.'))],
  edges: [{ from: 'you', to: 'src', label: 'a task' }],
  path: { steps: [Object.assign({ id: 's1', name: 'Task', sub: 'you say it' }, info('You say what you want.')), Object.assign({ id: 's2', name: 'Plan', sub: 'small steps', next: 'you approve' }, info('The work in small steps.'))] } };
  return { m, dir };
}
const touching = (d, files) => { d.tasks.forEach((t) => { t.files = []; }); d.tasks[0].files = files; return d; };

test('the rules moved into the parts: plan-rules.js has waves and sizeProblems, result-items.js has itemsOf', () => {
  const R = require('../parts/plan-rules.js'); const I = require('../parts/result-items.js');
  assert.equal(typeof R.waves, 'function'); assert.equal(typeof R.sizeProblems, 'function'); assert.equal(typeof I.itemsOf, 'function');
  assert.deepEqual(R.waves([{ id: 'A', files: ['x/a'] }, { id: 'B', files: ['y/b'] }]).waves, [['A', 'B']]);
  assert.deepEqual(R.waves([{ id: 'A', files: ['x/a'] }, { id: 'B', needs: ['A'], files: ['y/b'] }]).waves, [['A'], ['B']]);
  assert.match(R.sizeProblems({ tasks: [{ id: 'A' }], estimate: 90 }, 'feature').join('|'), /too big/);
});
test('no part requires plan-page.js or build-page.js, not even in a comment-free line of code', () => {
  for (const f of fs.readdirSync(PARTS).filter((x) => x.endsWith('.js'))) {
    const src = fs.readFileSync(path.join(PARTS, f), 'utf8');
    assert.doesNotMatch(src, /require\([^)]*(plan-page|build-page)(\.js)?['"]\)/, f);
  }
});

test('marksHtml: the four lines to copy, the project name in a home, the result page first and before the ok', () => {
  const h = marksHtml('plan', 'shop');
  for (const k of KEYS) assert.ok(h.includes('<code>flow page shop ' + k + '</code>'), k);
  assert.match(h, /data-page="plan"/); assert.match(h, /id="marks"/); assert.doesNotMatch(h, /class="pmarks first"/);
  const bare = marksHtml('interview', ''); for (const k of KEYS) assert.ok(bare.includes('<code>flow page ' + k + '</code>'), k);
  const r = marksHtml('result', null); assert.match(r, /class="pmarks first"/); assert.match(r, /Mark this page first/); assert.match(r, /closes the flow/);
  assert.ok(!marksHtml('plan', '<b>x</b>').includes('<b>x</b>'), 'the name is escaped');
});
test('the marks are on the interview, plan and result pages, above the approval line (result: first)', () => {
  const pl = planPage(planData(), { markName: 'shop' });
  for (const k of KEYS) assert.ok(pl.includes('<code>flow page shop ' + k + '</code>'), 'plan ' + k);
  assert.match(pl, /data-page="plan"/); assert.ok(pl.indexOf('id="marks"') < pl.indexOf('class="foot"'), 'plan: marks above the foot with Approve');
  const iv = interviewPage(ask(), { markName: 'shop' });
  for (const k of KEYS) assert.ok(iv.includes('<code>flow page shop ' + k + '</code>'), 'interview ' + k);
  assert.match(iv, /data-page="interview"/); assert.ok(iv.indexOf('id="marks"') < iv.indexOf('class="foot"'));
  const rs = resultPage(resultData(), { markName: 'shop' });
  for (const k of KEYS) assert.ok(rs.includes('<code>flow page shop ' + k + '</code>'), 'result ' + k);
  assert.match(rs, /class="pmarks first" id="marks" data-page="result"/); assert.ok(rs.indexOf('id="marks"') < rs.indexOf('class="fsec'), 'result: marks first');
  for (const h of [planPage(planData()), interviewPage(ask())]) assert.ok(h.includes('<code>flow page clear</code>'), 'no home: no name');
});

test('What we change: the modules picture with the touched boxes marked + new and ~ changed, on the plan and the result page', () => {
  const mo = project();
  const pl = planPage(touching(planData(), ['src/a.js', 'tools/gen.js']), { modules: mo });
  assert.match(pl, /data-what-we-change/); assert.match(pl, /\+ added/); assert.match(pl, /~ changed/); assert.match(pl, /What we change/);
  assert.match(pl, /class="mx-n ch"[^>]*><rect[^>]*\/><text[^>]*>~ src\/</, 'a touched box that exists is marked ~');
  assert.match(pl, /class="mx-n ch"[^>]*><rect[^>]*\/><text[^>]*>\+ tools\/</, 'a folder that is new is marked +');
  assert.match(pl, /class="mx-n dim"[^>]*><rect[^>]*\/><text[^>]*>docs\//, 'an untouched box is dimmed, not marked');
  assert.ok(pl.includes('mx-dia'), 'the picture itself');
  const d = resultData(); d.changes.forEach((c) => { c.files = []; }); d.changes[0].files = ['src/a.js'];
  const rs = resultPage(d, { modules: mo });
  assert.match(rs, /data-what-we-change/); assert.match(rs, /What we change/); assert.match(rs, /class="mx-n ch"/);
});
test('What we change: no modules.json is one line; no modules context draws nothing', () => {
  const none = planPage(planData(), { modules: { none: true } });
  assert.match(none, /No module picture[^<]*modules\.json/); assert.doesNotMatch(none, /data-what-we-change/); assert.equal((none.match(/data-no-modules/g) || []).length, 1);
  const rs = resultPage(resultData(), { modules: { none: true } });
  assert.match(rs, /data-no-modules/); assert.doesNotMatch(rs, /data-what-we-change/);
  for (const h of [planPage(planData()), resultPage(resultData())]) assert.doesNotMatch(h, /data-no-modules|data-what-we-change/);
  assert.doesNotMatch(planPage(planData(), { modules: { none: true }, type: 'research' }), /data-no-modules/, 'a research plan builds nothing: no picture line');
});
test('What we change: files that touch no box and only loose root files still draw a line, never a blank section', () => {
  const pl = planPage(touching(planData(), ['README.md']), { modules: project() });
  assert.match(pl, /Also at the root: README\.md/);
});

test('files the plan missed: "Not in the plan: ..." under its ticket, the count on the first screen, the notes', () => {
  const missed = { missed: [
    { file: 'src/scripts/test/board.test.js', kind: 'test', source: 'src/scripts/board.js', task: 'T1' },
    { file: 'docs/gen/board.html', kind: 'generated', source: 'src/scripts/board.js', task: 'T1' },
    { file: 'src/workflow/skills/flow/test/parts.test.js', kind: 'test', source: 'src/workflow/skills/flow/parts/index.js', task: 'T2' }], notes: ['Not checked: no git here'] };
  const h = planPage(planData(), { missed });
  assert.match(h, /id="missed" data-missed-count="3"/); assert.match(h, /3 files the plan may miss/);
  assert.ok(h.indexOf('data-missed-count') < h.indexOf('class="fsec s1"'), 'the count is on the first screen, before the first section');
  const rowIn = (html, id) => { const i = html.indexOf('data-ticket="' + id + '"'); return html.slice(i, html.indexOf('</tr>', i)); };
  const row = (id) => rowIn(h, id);
  assert.match(row('T1'), /Not in the plan: src\/scripts\/test\/board\.test\.js \(covers src\/scripts\/board\.js\)/);
  assert.match(row('T1'), /Not in the plan: docs\/gen\/board\.html \(generated from src\/scripts\/board\.js\)/);
  assert.match(row('T2'), /Not in the plan: src\/workflow\/skills\/flow\/test\/parts\.test\.js/); assert.doesNotMatch(row('T3'), /Not in the plan/);
  assert.match(h, /Not checked: no git here/);
  const many = { missed: [1, 2, 3, 4, 5].map((n) => ({ file: 'src/t' + n + '.test.js', kind: 'test', source: 'src/scripts/board.js', task: 'T1' })) };
  const hm = planPage(planData(), { missed: many }); assert.match(rowIn(hm, 'T1'), /Not in the plan: 5 tests that cover src\/scripts\/board\.js/);
  assert.match(hm, /data-missed-count="5"/);
  const none = planPage(planData(), { missed: { missed: [] } }); assert.doesNotMatch(withoutLook(none), /data-missed-count|Not in the plan/); // the live look's word list is not the page
  assert.doesNotMatch(planPage(planData()), /data-missed-count/);
});
test('the picture and the missed files escape their text', () => {
  const missed = { missed: [{ file: '<img src=x onerror=1>', kind: 'test', source: '<b>s</b>', task: 'T1' }] };
  const h = planPage(planData(), { missed }); assert.ok(!h.includes('<img src=x') && !h.includes('<b>s</b>'));
});
test('a ticket planned with no test shows "Not tested: <why>" under its title, escaped', () => {
  const d = planData(); d.tasks[0].noTest = 'a log <b>line</b>'; delete d.tasks[0].tests; delete d.tasks[0].test;
  const h = planPage(d, {});
  assert.ok(h.includes('data-no-test="' + d.tasks[0].id + '"') && h.includes('Not tested: a log &lt;b&gt;line&lt;/b&gt;'));
  assert.ok(!planPage(planData(), {}).includes('data-no-test'));
});

// An option picture is an allow-list (parts/svg-check.js): one <svg> root, known elements and attributes, no url(, javascript or entity.
test('a picture: the real fixture pictures are accepted, and an unknown element, handler, link or style is refused with its field path', () => {
  const V = require('../parts/validate.js');
  const d = JSON.parse(fs.readFileSync(path.join(FX, 'pages', 'questions-groups.json'), 'utf8'));
  assert.deepEqual(V.validate('questions', d), [], 'the fixture pictures stay valid');
  const real = d.questions.flatMap((q) => q.options).find((o) => o.img).img;
  const bad = (img) => { const x = JSON.parse(JSON.stringify(d)); x.questions[0].options[0].img = img; return V.validate('questions', x).join('\n'); };
  assert.equal(bad(real), '');
  const refused = [
    '<svg viewBox="0 0 9 9"><rect id="auto" width="9" height="9"/></svg>', // an id would take over the page's Auto mode button
    '<svg class="foot" viewBox="0 0 9 9"></svg>',
    '<svg><animate attributeName="x" onbegin="alert(1)"/></svg>',
    '<svg><rect><set attributeName="onmouseover" to="alert(1)"/></rect></svg>',
    '<svg viewBox="0 0 1 1"></svg><iframe srcdoc="<script>1</script>"></iframe><svg></svg>',
    '<svg><path href="javascript&#58;alert(1)"/></svg>',
    '<svg><a href="javascript:alert(1)"><rect/></a></svg>',
    '<svg><style>@import "//x"</style></svg>',
    '<svg><rect fill="url(//host/x)"/></svg>',
    '<svg><rect fill="URL( #a)"/></svg>',
    '<svg><rect onload="1"/></svg>',
    '<svg><!-- c --><rect/></svg>',
    '<svg><![CDATA[x]]></svg>',
    '<svg><text>&lt;&#x3C;</text></svg>',
    '<svg><rect/></svg><svg><rect/></svg>',
    '<svg><foreignObject><div/></foreignObject></svg>',
    '<svg><rect></svg>',
  ];
  for (const img of refused) assert.match(bad(img), /questions\[0\]\.options\[0\]\.img/, img);
  assert.equal(bad('<svg viewBox="0 0 9 9"><g><text x="1" y="2">a &amp; b &#39;c&#39;</text><title>t</title></g></svg>'), '');
});
test('the plan page takes the fields the kit reads: lenses (factory) and a task kind, effort, security (models)', () => {
  const d = planData(); d.lenses = ['page']; Object.assign(d.tasks[0], { kind: 'debug', effort: 'high', security: true }); d.tasks[1].security = 'true';
  assert.doesNotThrow(() => planPage(d, {}));
  d.tasks[0].security = 'yes'; assert.throws(() => planPage(d, {}), /tasks\[0\]\.security/);
});

// decision 0032: the decisions a plan goes against are shown at the TOP of the plan page, each line, before the first section
test('the plan shows each spec.against line at the top of the left column, before the first section, escaped; the Risk row keeps the count', () => {
  const d = planData(); d.spec.against = ['0026 local runs: we keep CI', 'a <b>bold</b> line'];
  const h = planPage(d, {});
  const first = h.indexOf('class="fsec s1"');
  for (const s of ['0026 local runs: we keep CI', 'a &lt;b&gt;bold&lt;/b&gt; line']) { const i = h.indexOf(s); assert.ok(i >= 0 && i < first, s + ' before the first section'); }
  assert.ok(!h.includes('<b>bold</b>'), 'escaped');
  assert.match(h, /data-against="2"/); assert.match(h, /2 decisions this goes against/);
  const none = planData(); none.spec.against = [];
  assert.doesNotMatch(planPage(none, {}), /data-against/, 'no against lines: no box');
});

test('the interview shows the understanding score with its bar and the unknowns, and the decided lines folded', () => {
  const q = ask(); q.understanding = { score: 64, bar: 90, unknown: ['Which page opens', 'Who <b>unlocks</b>'] };
  q.decided = ['Count per account', 'Lock for 15 minutes'];
  const h = interviewPage(q, {});
  const left = h.slice(h.indexOf('<div class="a">'), h.indexOf('<div class="b">'));
  assert.match(left, /Understanding: 64\/100/); assert.match(left, /data-understanding="64"/);
  assert.ok(left.includes('Which page opens') && left.includes('Who &lt;b&gt;unlocks&lt;/b&gt;') && !h.includes('<b>unlocks</b>'));
  assert.match(left, /<details[^>]*data-decided="2"[^>]*><summary>[^<]*Already decided: 2 — not asked again/);
  assert.ok(left.includes('Count per account') && left.includes('Lock for 15 minutes'));
  assert.ok(left.indexOf('Understanding: 64/100') < left.indexOf('id="steps"'), 'under Understand, above the questions');
  const plain = interviewPage(ask(), {});
  assert.doesNotMatch(plain, /data-understanding|data-decided/, 'a plain flow draws neither');
});

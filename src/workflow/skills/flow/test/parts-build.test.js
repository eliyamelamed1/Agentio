'use strict';
// T5: the build page built from the parts (src/workflow/skills/flow/parts/build.js).
// API under test:
//   parts/build.js : buildPage(buildData) -> full HTML (through shell()); throws an Error that names the field when
//                    validate('build', data) finds an error, or when step is not 1..9, a state is not done|building|waiting,
//                    current is not a ticket id, or there are no tickets.
// Data (build.json): {title, step, current?, tickets: [{id, title, state, role?, skills?, rule?, model?, estimate?}]}.
// Page: nav stage build (interview and plan done); left = Now ("Step N of 9: <flow step>"), Done, Next; right = one row per ticket
//   (state, role, skills, the rule that stopped it, model, time); the current ticket is marked (class cur, aria-current). No foot.
// Golden: fixtures/pages/build.html from fixtures/pages/build-real.json; refresh ON PURPOSE with
//   UPDATE_GOLDEN=1 node run-tests.js --only src/workflow/skills/flow/test/parts-build.test.js   then read the git diff.
const test = require('node:test'); const assert = require('node:assert');
const { offline } = require('./offline.js');
const fs = require('fs'); const path = require('path');
const FX = path.join(__dirname, 'fixtures', 'pages');
const { buildPage } = require('../parts/build.js');
const { validate } = require('../parts/validate.js');
const data = () => JSON.parse(fs.readFileSync(path.join(FX, 'build-real.json'), 'utf8'));
const reorder = (o) => Array.isArray(o) ? o.map(reorder) : (o && typeof o === 'object') ? Object.fromEntries(Object.keys(o).reverse().map((k) => [k, reorder(o[k])])) : o;
const rowOf = (h, id) => (h.match(new RegExp('<li class="qrow[^"]*" data-ticket="' + id + '"[\\s\\S]*?</li>')) || [''])[0];

test('golden: the build page matches its golden', () => {
  const f = path.join(FX, 'build.html'); const html = buildPage(data());
  if (process.env.UPDATE_GOLDEN === '1') { fs.writeFileSync(f, html); return; }
  assert.ok(fs.existsSync(f), 'golden build.html is missing: run UPDATE_GOLDEN=1 node run-tests.js --only <this file>, read the diff, commit it');
  assert.equal(html, fs.readFileSync(f, 'utf8'), 'the page differs from golden build.html; refresh with UPDATE_GOLDEN=1 only for a change on purpose');
});
test('the fixture is valid build data; validate("build") knows exactly the T5 fields', () => {
  assert.deepEqual(validate('build', data()), []);
  const d = data(); d.of = 9; d.tickets[0].colour = 'red';
  const e = validate('build', d);
  assert.ok(e.some((m) => m.startsWith('of:')) && e.some((m) => m.includes('tickets[0].colour')));
});
test('same data in any key order gives the same bytes; no http(s):// in the output', () => {
  assert.equal(buildPage(data()), buildPage(reorder(data())));
  assert.doesNotMatch(offline(buildPage(data())), /https?:\/\//); // only the Heebo font's two hosts (the live look, 18 Dec)
});
test('Step N of 9 names the flow step, and the page has no foot', () => {
  const h = buildPage(data());
  assert.match(h, /Step 4 of 9: Build/);
  assert.match(buildPage(Object.assign(data(), { step: 7 })), /Step 7 of 9: Review/);
  // the live look (every page, 18 Dec) gives every page the same footer box; on the build page it stays empty: no button, no marks
  assert.match(h, /<div class="foot"><div class="ivinfoot ivnomk" aria-hidden="true"><\/div><div class="actions"><\/div><\/div>/);
  assert.equal((h.match(/class="foot"/g) || []).length, 1);
});
test('nav: stage Build is current, Interview and Plan are done', () => {
  const h = buildPage(data());
  assert.match(h, /<li class="done"><span class="ic"><svg[\s\S]*?<\/svg><\/span><a href="#" data-stage="interview">/);
  assert.match(h, /<li class="done"><span class="ic"><svg[\s\S]*?<\/svg><\/span><a href="#" data-stage="plan">/);
  assert.match(h, /<li class="cur"><span class="ic"><\/span><a href="#" data-stage="build" aria-current="step">/);
});
test('every ticket is a row with its state; only the current one is marked', () => {
  const h = buildPage(data());
  for (const [id, st] of [['T1-A', 'done'], ['T1-B', 'done'], ['T2', 'building'], ['T3', 'waiting']]) {
    const r = rowOf(h, id); assert.ok(r, id + ' has a row'); assert.match(r, new RegExp('data-state="' + st + '"'));
  }
  assert.match(rowOf(h, 'T2'), /class="qrow cur"/); assert.match(rowOf(h, 'T2'), /aria-current="step"/);
  assert.match(rowOf(h, 'T1-A'), /class="qrow done"/);
  assert.equal((h.match(/aria-current="step"/g) || []).length, 2); // the nav's Build and the current ticket
  assert.doesNotMatch(rowOf(h, 'T3'), /cur|aria-current/);
  assert.ok(h.indexOf('data-ticket="T1-A"') < h.indexOf('data-ticket="T1-B"') && h.indexOf('data-ticket="T2"') < h.indexOf('data-ticket="T3"'));
});
test('a row shows role, skills, the rule that stopped it, model and time; nothing is printed for a missing rule or skills', () => {
  const h = buildPage(data()); const r = rowOf(h, 'T2');
  assert.match(r, /builder/); assert.match(r, /error-handling/); assert.match(r, /locked tests: edit is blocked/);
  assert.match(r, /Opus/); assert.match(r, /~40 min/);
  assert.doesNotMatch(rowOf(h, 'T1-A'), /class="rule"/); assert.doesNotMatch(rowOf(h, 'T3'), /Skills|class="rule"/);
});
test('with no current given, the first building ticket is the current one', () => {
  const d = data(); delete d.current;
  assert.match(rowOf(buildPage(d), 'T2'), /qrow cur/);
});
test('Done and Next lines come from the ticket states', () => {
  const h = buildPage(data());
  assert.match(h, /T1-A, T1-B/); assert.match(h, /T3/);
  assert.match(h, /Simplify/); // the flow step after Build
});
test('refused with the field named: unknown field, bad state, step outside 1..9, unknown current, no tickets', () => {
  const a = data(); a.tickets[1].bogus = 1; assert.throws(() => buildPage(a), /tickets\[1\]\.bogus/);
  const b = data(); b.tickets[2].state = 'running'; assert.throws(() => buildPage(b), /tickets\[2\]\.state/);
  const c = data(); c.step = 10; assert.throws(() => buildPage(c), /step/);
  const c0 = data(); c0.step = 0; assert.throws(() => buildPage(c0), /step/);
  const d = data(); d.current = 'T9'; assert.throws(() => buildPage(d), /current/);
  const e = data(); e.tickets = []; assert.throws(() => buildPage(e), /tickets/);
  const f = data(); delete f.title; assert.throws(() => buildPage(f), /title/);
});
test('text from the data is escaped', () => {
  const d = data(); d.title = 'A <b>x</b> & "q"'; d.tickets[0].title = '<img src=x onerror=alert(1)>'; d.tickets[2].rule = '<script>1</script>';
  const h = buildPage(d);
  assert.ok(h.includes('A &lt;b&gt;x&lt;/b&gt; &amp; &quot;q&quot;'));
  assert.doesNotMatch(h, /<img src=x/); assert.doesNotMatch(h, /<script>1/);
});

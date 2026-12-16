'use strict';
// Round 1 review of the flow logs, the page lens: the page marks wrap at a phone's width without changing the line to copy, and the plan
// page refuses to build when the line the marks sit above is gone (it never silently drops them).
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..', '..', '..', '..');
const B = require(path.join(ROOT, 'src', 'workflow', 'skills', 'flow', 'build-page.js')); const PP = require(path.join(ROOT, 'src', 'workflow', 'skills', 'flow', 'plan-page.js'));
const fx = (n) => JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'workflow', 'skills', 'flow', 'test', 'fixtures', n + '.json'), 'utf8'));
const mkCode = (html) => { const m = /\.mk code\{[^}]*\}/.exec(html); assert.ok(m, 'the marks have their style'); return m[0]; };

test('The marks\' lines may wrap: no nowrap, overflow-wrap:anywhere, on every page that has marks', () => {
  for (const kind of ['plan', 'questions', 'explain']) {
    const css = mkCode(B.render(kind, fx(kind)));
    assert.match(css, /overflow-wrap:anywhere/, kind); assert.doesNotMatch(css, /nowrap/, kind);
  }
});

test('A long project name: the line to copy is still one piece of text, whole, so a click selects it and a paste holds it', () => {
  const name = 'a-very-long-project-name-' + 'x'.repeat(60);
  const html = B.render('plan', fx('plan'), { markName: name });
  for (const mark of ['clear', 'long:', 'unclear:', 'missing:']) assert.ok(html.includes('<code>flow page ' + name + ' ' + mark + '</code>'), 'the whole line, no inserted break: ' + mark);
  assert.doesNotMatch(html, /<wbr>|&shy;|­|​/, 'no break character is put into a line');
});

test('The plan page is refused when the line the marks sit above is missing; with it the marks are there', () => {
  const real = PP.renderPlan;
  try {
    PP.renderPlan = () => '<main><h1>Plan</h1><div class="finish"></div></main>';
    assert.throws(() => B.render('plan', fx('plan')), (e) => /NOT built/.test(e.message) && /<div class="end">/.test(e.message) && /marks/.test(e.message), 'a clear message, not a page without marks');
  } finally { PP.renderPlan = real; }
  const ok = B.render('plan', fx('plan')); assert.ok(ok.includes('id="marks"'), 'the marks are in the page'); assert.ok(ok.indexOf('id="marks"') < ok.indexOf('<div class="end">'), 'above the approval line');
});

'use strict';
// Round 1 review of the flow logs, the page lens: the page marks wrap at a phone's width without changing the line to copy, and the plan
// page never silently drops them (T7: the marks are part of the plan page's own layout now, no anchor line to lose).
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..', '..', '..', '..');
const B = require(path.join(ROOT, 'src', 'workflow', 'skills', 'flow', 'build-page.js'));
const fx = (n) => JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'workflow', 'skills', 'flow', 'test', 'fixtures', n + '.json'), 'utf8'));
const mkCode = (html) => { const m = /\.pmarks code\{[^}]*\}/.exec(html); assert.ok(m, 'the marks have their style'); return m[0]; };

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

test('The plan page always carries its marks, above the approval button, whatever else is on it (modules, missed files, a research plan)', () => {
  const research = fx('plan'); research.type = 'research'; delete research.spec.canBreak;
  for (const o of [undefined, { modules: { none: true } }, { missed: { missed: [{ task: 'T1', file: 'a.test.js', kind: 'test', source: 'a.js' }], notes: [] } }, { type: 'research', modules: { none: true } }]) {
    const html = B.render('plan', o && o.type === 'research' ? research : fx('plan'), o);
    assert.equal((html.match(/id="marks"/g) || []).length, 1, 'one marks box'); assert.ok(html.indexOf('id="marks"') < html.indexOf('id="ok"'), 'above the approval button');
  }
});

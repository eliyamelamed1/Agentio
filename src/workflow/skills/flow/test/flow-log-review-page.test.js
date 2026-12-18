'use strict';
// Round 1 review of the flow logs, the page lens: the page marks once wrapped at a phone's width and sat on the plan page. Since the
// phone layout B (owner, 18 Dec) no page shows the marks at all: no style, no line to copy, no box, whatever else is on the page. The
// typed verbs (`flow page ...`) still work; only the page UI went.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..', '..', '..', '..');
const B = require(path.join(ROOT, 'src', 'workflow', 'skills', 'flow', 'build-page.js'));
const fx = (n) => JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'workflow', 'skills', 'flow', 'test', 'fixtures', n + '.json'), 'utf8'));
const NO_MARKS = /\.pmarks|class="pmarks|id="marks"|data-page-mark|<code>flow page /;

test('No page marks\' lines and no style for them, on every page that once had marks', () => {
  for (const kind of ['plan', 'questions', 'explain']) assert.doesNotMatch(B.render(kind, fx(kind)), NO_MARKS, kind);
});

test('A long project name in a home: no line to copy carries it, so the page has nothing that a long name can break', () => {
  const name = 'a-very-long-project-name-' + 'x'.repeat(60);
  const html = B.render('plan', fx('plan'), { markName: name });
  assert.ok(!html.includes(name), 'the project name is in no mark line');
  assert.doesNotMatch(html, NO_MARKS);
  assert.doesNotMatch(html, /<wbr>|&shy;|\u00ad|\u200b/, 'no break character is put into the page');
});

test('The plan page never carries marks, whatever else is on it (modules, missed files, a research plan); its approval button stays', () => {
  const research = fx('plan'); research.type = 'research'; delete research.spec.canBreak;
  for (const o of [undefined, { modules: { none: true } }, { missed: { missed: [{ task: 'T1', file: 'a.test.js', kind: 'test', source: 'a.js' }], notes: [] } }, { type: 'research', modules: { none: true } }]) {
    const html = B.render('plan', o && o.type === 'research' ? research : fx('plan'), o);
    assert.doesNotMatch(html, NO_MARKS, 'no marks box'); assert.equal((html.match(/id="ok"/g) || []).length, 1, 'the approval button');
  }
});

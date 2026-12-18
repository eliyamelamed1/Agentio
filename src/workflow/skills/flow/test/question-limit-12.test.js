'use strict';
// The questions page holds every open decision of the first round: up to 12 questions (issue 102). 13 is refused, with the limit named.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const B = require('../build-page.js');
const { interviewPage } = require('../parts/interview.js');
const fx = () => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'questions.json'), 'utf8'));
const GROUPS = ['Behavior', 'Scope', 'Verification', 'Cost & limits'];
const withN = (n) => { const d = fx(); const q = d.questions[0]; d.questions = Array.from({ length: n }, (_, i) => Object.assign(JSON.parse(JSON.stringify(q)), { key: 'k' + i, label: 'Q' + i, group: GROUPS[i % 4] })); return d; };

test('a page with 12 questions is valid and builds, every question on it', () => {
  const d = withN(12); assert.deepEqual(B.validate('questions', d), []);
  const html = interviewPage(d); for (let i = 0; i < 12; i++) assert.ok(html.includes('Q' + i), 'question ' + i);
});
test('a page with 13 questions is refused and the refusal names the limit', () => {
  assert.match(B.validate('questions', withN(13)).join('|'), /13 questions, limit 12/);
});
test('the method text and the builder agree on 12', () => {
  const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  assert.match(read('SKILL.md'), /up to 12 per page/); assert.match(read('pages.md'), /\*\*questions\*\*: 1 to 12/);
});

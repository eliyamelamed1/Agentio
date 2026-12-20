'use strict';
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const B = require('../build-page.js'); const { planPage } = require('../parts/plan.js');
const planHtml = (ctx) => planPage(fx('plan'), ctx); // build-page.js does not pass the tier to the plan page yet (see .flow/LATER.md)
const fx = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', n + '.json'), 'utf8'));

test('plan page: a task tier and its reason show in the header as "Task tier"', () => {
  const html = planHtml({ taskTier: 2, taskTierWhy: '4 files, 3 or more' });
  assert.match(html, /Task tier 2/); assert.match(html, /4 files, 3 or more/);
});
test('result page: the task tier shows too', () => {
  const html = B.render('explain', fx('explain'), { taskTier: 1, taskTierWhy: '3 steps in 2 files' });
  assert.match(html, /Task tier 1/); assert.match(html, /3 steps in 2 files/);
});
test('a flow with no task tier shows no tier line on either page', () => {
  assert.doesNotMatch(planHtml({}), /Task tier/); assert.doesNotMatch(B.render('explain', fx('explain')), /Task tier/);
});
test('the reason is text, never markup', () => {
  const html = planHtml({ taskTier: 0, taskTierWhy: '<img src=x onerror=alert(1)>' });
  assert.doesNotMatch(html, /<img src=x/); assert.match(html, /Task tier 0/);
});
test('a tier that is not 0, 1 or 2 is not shown', () => {
  assert.doesNotMatch(planHtml({ taskTier: 9, taskTierWhy: 'x' }), /Task tier/);
});
test('the plan page keeps the factory card tier and the task tier apart', () => {
  const html = planHtml({ taskTier: 2, taskTierWhy: 'risk' }); assert.doesNotMatch(html, /Task tier 2[^<]*card/i);
});
test('result page: the tier comes from the open flow state when the page context carries it', () => {
  const html = B.render('explain', fx('explain'), { flow: { state: { taskTier: 2, taskTierWhy: 'risk: a risky area' } } });
  assert.match(html, /Task tier 2/); assert.match(html, /risk: a risky area/);
});
test('plan page: the tier is read from the .flow/state.json copy of the project dir', () => {
  const d = fs.mkdtempSync(path.join(require('os').tmpdir(), 'tp-')); fs.mkdirSync(path.join(d, '.flow'));
  fs.writeFileSync(path.join(d, '.flow', 'state.json'), JSON.stringify({ taskTier: 1, taskTierWhy: 'two files' }));
  const h = planHtml({ modules: { none: true }, dir: d });
  assert.ok(h.includes('Task tier 1') && h.includes('two files'));
});

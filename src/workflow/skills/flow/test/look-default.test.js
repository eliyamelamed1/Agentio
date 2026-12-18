'use strict';
// Look by default (issue 125, flow 2; the owner approved it on 18 Dec): every page builds with the look the owner shaped (the
// interview's "live" look: top bar with stage marks, theme menu, Hebrew switch, one footer, chat). The `look` field is no longer needed;
// "live" in an older file is still accepted, and there is no way to build the old plain page.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const { planPage } = require('../parts/plan.js');
const { buildPage } = require('../parts/build.js');
const { resultPage } = require('../parts/result.js');
const { interviewPage } = require('../parts/interview.js');
const V = require('../parts/validate.js');

const FX = path.join(__dirname, 'fixtures', 'pages');
const read = (...p) => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', ...p), 'utf8'));
const ctx = { dir: FX, markName: 'shop' };
const LOOK = /ivthb/; // the live look's top bar (parts/interview-live.js)

test('Look by default: when any page is built with no look field, should have the live look', () => {
  const pages = {
    questions: interviewPage(read('pages', 'questions-groups.json')),
    plan: planPage(read('pages', 'plan-real.json'), ctx),
    build: buildPage(read('pages', 'build-real.json')),
    result: resultPage(read('explain.json'), ctx),
  };
  for (const [kind, html] of Object.entries(pages)) assert.match(html, LOOK, kind);
  // "live" in an older file builds the same page.
  assert.equal(planPage(Object.assign(read('pages', 'plan-real.json'), { look: 'live' }), ctx), pages.plan);
  assert.deepEqual(V.validate('plan', Object.assign(read('pages', 'plan-real.json'), { look: 'live' })), []);
});

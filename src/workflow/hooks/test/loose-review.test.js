'use strict';
// T5, the review in the loose way: a FAIL is fixed in place (the flow stays in review, the plan's files open); after 2 FAIL rounds the
// flow goes on and the open findings lead the result page. More cases (the strict way as today, only the failed lens re-reads, the
// security re-read after a security fix, a change after the last review, the author never writes REVIEW.md): loose-review-more.test.js.
const test = require('node:test'); const assert = require('node:assert');
const path = require('path'); const cp = require('child_process');
const { fs, L, project, cli, state, setState, say, edit, at, signedReview, TASKS } = require('./helper');
const HOOKS = process.env.AGENTIO_TEST_HOOKS ? path.resolve(process.env.AGENTIO_TEST_HOOKS) : path.resolve(__dirname, '..');
const BUILD = path.join(HOOKS, '..', 'skills', 'flow', 'build-page.js');
const FX = path.join(__dirname, '..', '..', 'skills', 'flow', 'test', 'fixtures', 'explain.json');
const FAIL = 'RESULT: FAIL\n## Fix\n- src/login.js:1 — the 5th try is not counted — count it [code-edge] [high]\n## Skipped\n';
/** A loose flow in review, both tasks red, the code green and verified. */
function review() {
  const d = project(); assert.match(say(d, 'flow trust').out, /the loose way/);
  at(d, 'review'); setState(d, { tasks: TASKS.map((t) => Object.assign({}, t, { redSeen: true })) });
  fs.mkdirSync(d + '/src', { recursive: true }); fs.writeFileSync(d + '/src/login.js', 'v1'); fs.writeFileSync(d + '/green', '');
  assert.equal(cli(d, 'verify').code, 0); return d;
}
const nothingWaits = (d, step) => { const s = state(d); assert.ok(!s.needYou, step + ': ' + s.needYou); assert.equal(L.waiting(s), null, step); };

test('the loose way: a review FAIL keeps the flow in review, with the plan\'s files open for the fix', () => {
  const d = review(); signedReview(d, FAIL);
  const r = cli(d, 'next'); assert.equal(r.code, 0, r.err);
  assert.equal(state(d).phase, 'review', 'no way back through build'); assert.equal(state(d).reviewRounds, 1);
  assert.ok(fs.existsSync(d + '/.flow/REVIEW-1.md'), 'the findings kept');
  assert.equal(edit(d, 'src/login.js').code, 0, 'a file of the plan is open'); nothingWaits(d, 'after the first FAIL');
});

test('the loose way: after 2 FAIL rounds the flow goes on, and the open findings lead the result page', () => {
  const d = review(); signedReview(d, FAIL); assert.equal(cli(d, 'next').code, 0);
  fs.writeFileSync(d + '/src/login.js', 'v2'); assert.equal(cli(d, 'verify').code, 0, 'one full run after the fix');
  signedReview(d, FAIL); const r = cli(d, 'next'); assert.equal(r.code, 0, r.err);
  const s = state(d); assert.equal(s.phase, 'retro', 'the flow goes on'); assert.ok(s.reviewOpen); assert.equal(s.reviewRounds, 2);
  assert.equal(s.reviewFindings, '.flow/REVIEW-2.md'); nothingWaits(d, 'after the second FAIL');
  fs.writeFileSync(d + '/.flow/explain.json', fs.readFileSync(FX, 'utf8'));
  const b = cp.spawnSync(process.execPath, [BUILD, 'explain', '--dir', d], { encoding: 'utf8', env: Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: d }) }); assert.equal(b.status, 0, b.stderr);
  const NOTE = JSON.parse(/^var NOTE=(.*);$/m.exec(fs.readFileSync(d + '/.flow/explain.html', 'utf8'))[1]);
  assert.match(NOTE, /^Review: still failing after 2 rounds/, 'the open findings lead: ' + NOTE);
});

'use strict';
// T5, beside the locked loose-review.test.js: the strict way as today; only the lens that failed reads again; a security fix needs a
// security reviewer on the final code before review is left; a change after the last review is recorded, not reviewed, and voids
// "verified"; the author still cannot write REVIEW.md.
const test = require('node:test'); const assert = require('node:assert');
const path = require('path'); const cp = require('child_process');
const { fs, L, project, hook, cli, state, setState, say, edit, at, seenWrite, signedReview, TASKS } = require('./helper');
const LO = require('../flow-loose'); const LR = require('../flow-loose-review'); const H = require('../flow-home');
const HOOKS = process.env.AGENTIO_TEST_HOOKS ? path.resolve(process.env.AGENTIO_TEST_HOOKS) : path.resolve(__dirname, '..');
const BUILD = path.join(HOOKS, '..', 'skills', 'flow', 'build-page.js');
const FX = path.join(__dirname, '..', '..', 'skills', 'flow', 'test', 'fixtures', 'explain.json');
const unset = () => fs.rmSync(LO.file(), { force: true });
const FIX = (id) => 'RESULT: FAIL\n## Fix\n- src/login.js:1 — wrong — fix it [' + id + '] [high]\n## Skipped\n';
const PASS = 'RESULT: PASS\n## Fix\n## Skipped\n';
const head = (d, role) => 'Reviewer: ' + (role || 'codebase-owner') + '\nModel: test\nI did not write this.\nReviewed: code ' + L.treeHash(d) + '\n';
/** A flow at `phase` (the loose way when `loose`), both tasks red, the code green and verified. */
function flowAt(phase, loose) {
  unset(); const d = project(); if (loose) assert.match(say(d, 'flow trust').out, /the loose way/);
  at(d, phase); setState(d, { tasks: TASKS.map((t) => Object.assign({}, t, { redSeen: true })) });
  fs.mkdirSync(d + '/src', { recursive: true }); fs.writeFileSync(d + '/src/login.js', 'v1'); fs.writeFileSync(d + '/green', '');
  assert.equal(cli(d, 'verify').code, 0); return d;
}
const fixAndVerify = (d, text) => { fs.writeFileSync(d + '/src/login.js', text); assert.equal(cli(d, 'verify').code, 0); };
const nothingWaits = (d, step) => { const s = state(d); assert.ok(!s.needYou, step + ': ' + s.needYou); assert.equal(L.waiting(s), null, step); };
function page(d) {
  const x = JSON.parse(fs.readFileSync(FX, 'utf8')); fs.writeFileSync(d + '/.flow/explain.json', JSON.stringify(x)); fs.rmSync(d + '/.flow/explain.html', { force: true });
  const b = cp.spawnSync(process.execPath, [BUILD, 'explain', '--dir', d], { encoding: 'utf8', env: Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: d }) });
  let html = ''; try { html = fs.readFileSync(d + '/.flow/explain.html', 'utf8'); } catch (e) { /* not built */ }
  return { code: b.status, err: b.stderr, html };
}

test('the strict way as today: a FAIL goes back to build, 4 rounds, no fix in place, nothing recorded; the plan\'s files close after review', () => {
  const d = flowAt('review', false); signedReview(d, FIX('code-edge'));
  let r = cli(d, 'next'); assert.equal(r.code, 0, r.err); assert.equal(state(d).phase, 'build'); assert.equal(state(d).verified, false); assert.match(r.out, /round 1 of 4/);
  const e = flowAt('review', false); setState(e, { reviewRounds: 3 }); signedReview(e, FIX('code-edge'));
  r = cli(e, 'next'); assert.equal(r.code, 0, r.err); const s = state(e); assert.equal(s.phase, 'retro'); assert.ok(s.reviewOpen); assert.ok(!(s.loosened || []).length, 'nothing recorded');
  assert.equal(edit(e, 'src/login.js').code, 2, 'retro: no project file changes');
  assert.equal(LR.rounds(), L.REVIEW_ROUNDS); assert.equal(H.lateOpen({ phase: 'retro' }), false);
});

test('only the lens that failed reads again: its fresh reviewer alone signs the next round; the answer names it', () => {
  assert.deepEqual(LR.lensesOf(FIX('code-edge') + FIX('sec-input')), ['code']); // the first "## Fix" only
  assert.deepEqual(LR.lensesOf('## Fix\n- a [sec-input]\n- b — security: a token in the log\n- c [second-prod]\n- d [code-errors]\n## Skipped\n- e [page-widths]\n'), ['security', 'second', 'code']);
  const d = flowAt('review', true);
  seenWrite(d, '.flow/REVIEW.md', head(d) + head(d) + head(d) + FIX('code-edge').replace('[high]', '[high]\n- src/login.js:2 — the edge — fix [second-prod] [low]'));
  let r = cli(d, 'next'); assert.equal(r.code, 0, r.err); assert.equal(state(d).phase, 'review');
  assert.match(r.out, /only the lens that failed \(code, second\)/); assert.ok(!state(d).secFix, 'no security finding');
  assert.match(cli(d, 'next').err, /REVIEW\.md needs one line/, 'the next round needs its record');
  fs.writeFileSync(d + '/src/login.js', 'v2'); assert.match(cli(d, 'next').err, /Run: flow-state\.js verify/, 'one full run after the fix');
  assert.equal(cli(d, 'verify').code, 0); seenWrite(d, '.flow/REVIEW.md', head(d) + '## Fixed\n- the 5th try\n' + PASS);
  r = cli(d, 'next'); assert.equal(r.code, 0, r.err); assert.equal(state(d).phase, 'retro', 'one fresh reviewer for the failed lens is enough'); nothingWaits(d, 'retro');
  unset();
});

test('a security fix: before review is left a fresh security reviewer reads the final code once more (its own record, signed, its FAIL counted)', () => {
  const d = flowAt('review', true); signedReview(d, FIX('sec-input'));
  let r = cli(d, 'next'); assert.equal(r.code, 0, r.err); assert.match(r.out, /REVIEW-security\.md/); assert.equal(state(d).secFix.round, 1);
  fixAndVerify(d, 'v2 escaped'); signedReview(d, PASS);
  r = cli(d, 'next'); assert.notEqual(r.code, 0); assert.match(r.err, /a security fix changed the code after round 1/);
  seenWrite(d, '.flow/REVIEW-security.md', head(d).replace(/[0-9a-f]{40}/, '0'.repeat(40)) + 'Lens: security\n' + PASS);
  assert.match(cli(d, 'next').err, /stale/, 'signed for an older code: refused');
  seenWrite(d, '.flow/REVIEW-security.md', head(d) + 'Lens: security\n' + PASS);
  r = cli(d, 'next'); assert.equal(r.code, 0, r.err); assert.equal(state(d).phase, 'retro');
  // Its FAIL counts with the round: after round 2 the flow goes on with the findings open.
  const e = flowAt('review', true); signedReview(e, FIX('sec-input')); cli(e, 'next'); fixAndVerify(e, 'v2');
  signedReview(e, PASS); seenWrite(e, '.flow/REVIEW-security.md', head(e) + FIX('sec-authz'));
  r = cli(e, 'next'); assert.equal(r.code, 0, r.err); assert.equal(state(e).phase, 'retro'); assert.ok(state(e).reviewOpen);
  assert.ok(fs.existsSync(e + '/.flow/REVIEW-security-2.md'), 'kept with its round'); assert.equal(state(e).loosened.filter((x) => x.kind === 'review-open').length, 1);
  // No change after the security round: no re-read owed.
  const f = flowAt('review', true); signedReview(f, FIX('sec-input')); cli(f, 'next'); signedReview(f, PASS);
  r = cli(f, 'next'); assert.equal(r.code, 0, r.err); assert.equal(state(f).phase, 'retro');
  unset();
});

test('a change after the last review: the plan\'s files stay open in retro and explain, each change recorded as not reviewed; the full run repeats', () => {
  const d = flowAt('retro', true);
  assert.equal(edit(d, 'src/login.js').code, 0, 'a file of the plan is open'); fs.writeFileSync(d + '/src/login.js', 'v3');
  assert.equal(edit(d, 'docs/other.md').code, 2, 'a file outside the plan is not'); assert.equal(edit(d, '.claude/settings.json').code, 2);
  say(d, '/flow drop docs/other.md'); // the blocked file is kept to add (blocked-asks.test.js); the user leaves it out
  let s = state(d); const rec = s.loosened.find((x) => x.kind === 'after-review'); assert.ok(rec, 'recorded'); assert.equal(rec.what, 'src/login.js'); assert.match(rec.detail, /not reviewed/);
  assert.equal(s.verified, false, 'verified is void'); nothingWaits(d, 'retro');
  fs.writeFileSync(d + '/.flow/RETRO.md', '- one lesson\n'); for (const a of [['decision', '--none', 'none'], ['pace', '--none', 'a toy flow']]) assert.equal(cli(d, ...a).code, 0);
  assert.match(cli(d, 'next').err, /no green full run/, 'the full run repeats'); assert.equal(cli(d, 'verify').code, 0); assert.equal(cli(d, 'next').code, 0);
  // At the result page: the change is listed, and the page is not approved before a full run of the code as it is.
  let p = page(d); assert.equal(p.code, 0, p.err); assert.ok(p.html.includes('src/login.js') && p.html.includes('not reviewed'), 'listed as not reviewed');
  assert.equal(edit(d, 'src/logout.js').code, 0); fs.writeFileSync(d + '/src/logout.js', 'late');
  p = page(d); assert.equal(p.code, 0, p.err); // the page is as new as the record: what still refuses is the missing full run
  assert.match(say(d, 'ok').out, /Nothing was approved: a file changed after the review and the code had no full run since/); assert.ok(!state(d).approvals.explain);
  assert.equal(cli(d, 'verify').code, 0); p = page(d); assert.equal(p.code, 0, p.err);
  assert.match(say(d, 'ok').out, /The user approved the result/); unset();
  assert.equal(H.lateOpen({ phase: 'review' }), false, 'the strict way: closed');
});

test('the author still cannot write REVIEW.md in the loose way; the main agent neither', () => {
  const d = flowAt('review', true);
  const write = (who, type, rel, text) => { const r = hook('flow-guard.js', d, { hook_event_name: 'PreToolUse', agent_id: who, agent_type: type, tool_name: 'Write', tool_input: { file_path: d + '/' + rel, content: text } }); if (r.code === 0) fs.writeFileSync(d + '/' + rel, text); return r; };
  assert.equal(write('b1', 'builder', 'src/login.js', 'v2').code, 0); assert.equal(cli(d, 'verify').code, 0);
  assert.equal(write('b1', 'codebase-owner', '.flow/REVIEW.md', head(d) + PASS).code, 0);
  assert.match(cli(d, 'next').err, /wrote both the code and \.flow\/REVIEW\.md/); assert.equal(state(d).phase, 'review');
  assert.equal(hook('flow-guard.js', d, { hook_event_name: 'PreToolUse', tool_name: 'Write', tool_input: { file_path: d + '/.flow/REVIEW.md', content: head(d) + PASS } }).code, 0); fs.writeFileSync(d + '/.flow/REVIEW.md', head(d) + PASS);
  assert.match(cli(d, 'next').err, /last written by the main agent/);
  assert.equal(write('r2', 'codebase-owner', '.flow/REVIEW.md', head(d) + PASS).code, 0); assert.equal(cli(d, 'next').code, 0, 'a fresh reviewer'); unset();
});

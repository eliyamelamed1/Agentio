'use strict';
const TMP = require('../../../../../test/tmp.js');
// T2: a plan must say what else the change can break (spec.canBreak). Why: a plan that only lists what it adds hides the damage it can do.
const test = require('node:test'); const assert = require('node:assert');
const os = require('os'); const cp = require('child_process');
const { ROOT, B, plan, BREAK, fs, path } = require('./plan-fixture');
const problems = (d, type) => B.validate('plan', d, type ? { type } : undefined).join('|');

test('Blast radius: when a plan has no note on what else the change can break, should refuse the plan', () => {
  for (const type of [undefined, 'feature', 'bug', 'refactor']) {
    const d = plan(); delete d.spec.canBreak;
    assert.match(problems(d, type), /spec: canBreak is missing/, 'type ' + type);
    assert.match(problems(d, type), /what else the change can break/, 'the message says what to write');
    assert.equal(problems(plan(), type), '', 'accepted when the field is there: ' + type);
  }
  // The type can also come from the plan itself, which is how the CLI passes it on.
  for (const type of ['feature', 'bug', 'refactor']) { const d = plan(); d.type = type; delete d.spec.canBreak; assert.match(problems(d), /canBreak is missing/, type); }
});

test('Blast radius: a research plan is accepted without the field, and still checked when it is there', () => {
  let d = plan(); delete d.spec.canBreak; assert.equal(problems(d, 'research'), '');
  d = plan(); d.type = 'research'; delete d.spec.canBreak; assert.equal(problems(d), '');
  d = plan(); d.spec.canBreak = ['no arrow here']; assert.match(problems(d, 'research'), /canBreak/);
});

test('Blast radius: each item reads "what could break → how we will notice", 1 to 5 items', () => {
  const bad = (items, re, why) => { const d = plan(); d.spec.canBreak = items; assert.match(problems(d), re, why); };
  bad([], /canBreak is empty/, 'empty');
  bad('not a list', /canBreak/, 'a string');
  bad(BREAK.concat(BREAK.slice(0, 3)), /canBreak has 6 items, limit 5/, 'six items');
  bad(['It breaks and nobody knows'], /canBreak item 1.*→/, 'no arrow');
  bad(['→ the test fails'], /canBreak item 1/, 'nothing before the arrow');
  bad(['The login breaks →  '], /canBreak item 1/, 'nothing after the arrow');
  bad(['a → b'.padEnd(200, 'x')], /canBreak item 1 is too long/, 'too long');
  bad([BREAK[0], 7], /canBreak item 2/, 'not text');
  const ok = plan(); ok.spec.canBreak = ['The login breaks -> the login test fails']; assert.equal(problems(ok), '', 'a plain -> is accepted');
});

test('Blast radius: "nothing: <reason>" is allowed alone, and the reason is required', () => {
  const set = (items) => { const d = plan(); d.spec.canBreak = items; return d; };
  assert.equal(problems(set(['nothing: only adds a new file, no caller yet'])), '');
  assert.equal(problems(set(['Nothing: docs only'])), '', 'case does not matter');
  for (const x of ['nothing:', 'nothing:   ', 'nothing', 'Nothing: ']) assert.match(problems(set([x])), /canBreak.*nothing: <reason>/i, JSON.stringify(x));
  assert.match(problems(set(['nothing: no callers', BREAK[0]])), /nothing: .* alone/, 'not mixed with real items');
});

test('Blast radius: the command line refuses a plan without it and names the field; research type comes from the flow state', () => {
  const dir = TMP.make('t2plan-'); fs.mkdirSync(dir + '/.flow');
  const run = () => cp.spawnSync(process.execPath, [path.join(ROOT, 'src/workflow/skills/flow/build-page.js'), 'plan', '--dir', dir], { encoding: 'utf8' });
  const d = plan(); delete d.spec.canBreak; fs.writeFileSync(dir + '/.flow/plan.json', JSON.stringify(d));
  let r = run(); assert.equal(r.status, 1); assert.match(r.stderr, /spec: canBreak is missing/); assert.equal(fs.existsSync(dir + '/.flow/plan.html'), false);
  fs.writeFileSync(dir + '/.flow/state.json', JSON.stringify({ type: 'research' }));
  r = run(); assert.equal(r.status, 0, r.stderr); assert.ok(fs.existsSync(dir + '/.flow/plan.html'));
  fs.rmSync(dir + '/.flow/plan.html'); fs.writeFileSync(dir + '/.flow/state.json', JSON.stringify({ type: 'bug' }));
  assert.equal(run().status, 1, 'a bug plan needs it too');
  fs.writeFileSync(dir + '/.flow/plan.json', JSON.stringify(plan())); assert.equal(run().status, 0);
});

test('Blast radius: a research plan accepts an empty canBreak list; other types refuse it and say "empty"', () => {
  const d = plan(); d.spec.canBreak = []; assert.equal(problems(d, 'research'), '');
  for (const type of [undefined, 'feature', 'bug', 'refactor']) { assert.match(problems(d, type), /canBreak is empty/, 'type ' + type); assert.doesNotMatch(problems(d, type), /is missing/, 'type ' + type); }
});

// The flow's own state decides the type. A plan cannot pick a lighter one for itself.
function cliPlan(stateType, planType, mutate) {
  const dir = TMP.make('flowtype-'); fs.mkdirSync(dir + '/.flow');
  if (stateType) fs.writeFileSync(dir + '/.flow/state.json', JSON.stringify({ active: true, type: stateType }));
  const d = plan((x) => { delete x.spec.canBreak; if (planType) x.type = planType; if (mutate) mutate(x); });
  fs.writeFileSync(dir + '/.flow/plan.json', JSON.stringify(d));
  const r = cp.spawnSync(process.execPath, [path.join(ROOT, 'src', 'workflow', 'skills', 'flow', 'build-page.js'), 'plan', '--dir', dir], { encoding: 'utf8' });
  return { code: r.status, err: r.stderr, built: fs.existsSync(dir + '/.flow/plan.html') };
}
test('Plan type: a feature flow with plan.type research and no canBreak is refused, and the message names both types', () => {
  const r = cliPlan('feature', 'research'); assert.equal(r.code, 1); assert.equal(r.built, false);
  assert.match(r.err, /plan\.json says type "research"/); assert.match(r.err, /flow is "feature"/);
});
test('Plan type: with a state, a matching plan.type is fine; a missing one uses the state type', () => {
  assert.equal(cliPlan('research', 'research').code, 0);
  assert.equal(cliPlan('feature', 'feature', (x) => { x.spec.canBreak = BREAK.slice(); }).code, 0);
  assert.equal(cliPlan('research', undefined).code, 0, 'state research, plan silent: research rules');
  const r = cliPlan('feature', undefined); assert.equal(r.code, 1); assert.match(r.err, /canBreak is missing/);
});
test('Plan type: with no flow state, plan.type is used (stand-alone use)', () => {
  assert.equal(cliPlan(null, 'research').code, 0);
  const r = cliPlan(null, 'feature'); assert.equal(r.code, 1); assert.match(r.err, /canBreak is missing/);
  assert.equal(cliPlan(null, undefined).code, 1, 'no state, no type: strict default');
});

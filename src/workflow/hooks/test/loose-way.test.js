'use strict';
// T1, the loose way: nothing set means the loose way, and only the user's own typed "flow strict" / "flow trust" switches it; what the
// system lets through past a rule is recorded by the hooks and shown on the result page, and a page older than a record is refused.
// More cases (the agent cannot switch the way, the strict way as today, grouping, the safety list): loose-way-more.test.js.
const test = require('node:test'); const assert = require('node:assert');
const path = require('path'); const cp = require('child_process');
const { fs, project, cli, state, setState, say, at } = require('./helper');
const HOOKS = process.env.AGENTIO_TEST_HOOKS ? path.resolve(process.env.AGENTIO_TEST_HOOKS) : path.resolve(__dirname, '..');
const BUILD = path.join(HOOKS, '..', 'skills', 'flow', 'build-page.js');
const FX = path.join(__dirname, '..', '..', 'skills', 'flow', 'test', 'fixtures', 'explain.json');
const HEADING = 'What I did past a rule (written by the system)';
/** The way as a hook outside the tests reads it: the test-only default (strict) is gone without AGENTIO_TEST. */
function realWay() {
  const env = Object.assign({}, process.env); delete env.AGENTIO_TEST;
  const r = cp.spawnSync(process.execPath, ['-e', 'process.stdout.write(require(' + JSON.stringify(path.join(HOOKS, 'flow-loose.js')) + ').way())'], { encoding: 'utf8', env });
  return r.stdout;
}
/** The explain page built from the kit's fixture with the flow's parked points; its "past a rule" item read from the page's data. */
function explain(d) {
  const x = JSON.parse(fs.readFileSync(FX, 'utf8')); x.parked = (state(d).parked || []).map((p) => ({ what: p.what, why: p.why }));
  fs.writeFileSync(d + '/.flow/explain.json', JSON.stringify(x)); fs.rmSync(d + '/.flow/explain.html', { force: true });
  const r = cp.spawnSync(process.execPath, [BUILD, 'explain', '--dir', d], { encoding: 'utf8', env: Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: d }) });
  let html = ''; try { html = fs.readFileSync(d + '/.flow/explain.html', 'utf8'); } catch (e) { /* not built */ }
  return { code: r.status, err: r.stderr, html };
}

test('nothing set is the loose way; the user\'s own typed "flow strict" switches to the strict way, with a receipt', () => {
  const d = project();
  assert.equal(realWay(), 'loose', 'nothing set: the loose way');
  const r = say(d, 'flow strict');
  assert.match(r.out, /Approved by the user's message: the strict way/, r.out + r.err);
  assert.equal(realWay(), 'strict', 'the user switched to the strict way');
});

test('the loose way: a need waits for the end, the system records it, the page shows every record, and a later record voids the page', () => {
  const d = project(); assert.match(say(d, 'flow trust').out, /Approved by the user's message: the loose way/);
  at(d, 'build', { decision: { none: 'nothing decided' } });
  const NEED = 'the API token of the payment service';
  const r = cli(d, 'need', NEED); assert.equal(r.code, 0, r.err);
  const s = state(d);
  assert.ok(!s.needYou, 'nothing waits for the user mid-way');
  assert.ok((s.parked || []).some((p) => p.what === NEED), 'kept for the end');
  assert.ok((s.loosened || []).some((x) => x.what === NEED && x.kind && x.at), 'recorded by the system, with its kind and time');
  let p = explain(d); assert.equal(p.code, 0, p.err);
  assert.ok(p.html.includes(HEADING), 'the plain heading');
  const LATER = 'a command whose files the system could not read';
  const LO = require('../flow-loose'); const st = state(d); LO.loosened(d, st, { kind: 'unreadable', what: LATER, detail: 'it ran past the rule' }); setState(d, { loosened: st.loosened, phase: 'explain' });
  const no = say(d, 'ok'); assert.match(no.out, /Nothing was approved: the result page is older than what the flow recorded since/, no.out); assert.equal(state(d).approvals.explain, false);
  p = explain(d); assert.equal(p.code, 0, p.err); assert.ok(p.html.includes(LATER), 'the new record is on the rebuilt page');
  assert.match(say(d, 'ok').out, /The user approved the result/);
});

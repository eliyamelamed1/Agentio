'use strict';
// Fourth review, part 3: what a user's "yes" approves when several things wait, approval wording, and a damaged state file.
const test = require('node:test'); const assert = require('node:assert');
const { L, fs, at, state, homeRepo, hcli, hsay, hbash, project, say, edit, bash, cli } = require('./helper');

test('A3: a waits for plan approval, b asked a question: a bare yes approves nothing and lists both in one line', () => {
  const w = homeRepo(); at(w.a, 'plan'); at(w.b, 'build'); assert.equal(hcli(w.home, w.b, 'need', 'which color?').code, 0);
  for (const [cwd, msg] of [[w.home, 'yes'], [w.b, 'ok'], [w.a, '/flow ok']]) {
    const r = hsay(w.home, cwd, msg);
    assert.equal(state(w.a).approvals.plan, false, msg + ' must not approve a'); assert.equal(state(w.b).needYou, 'which color?', msg + ' is not b\'s answer either');
    assert.equal(r.out.trim().split('\n').length, 1, r.out); assert.match(r.out, /Nothing was approved/); assert.match(r.out, /\ba\b.*plan/); assert.match(r.out, /\bb\b.*which color/); assert.match(r.out, /ok a/);
  }
  let r = hsay(w.home, w.home, 'ok b'); assert.match(r.out, /You had asked the user: "which color\?"/); assert.equal(state(w.b).needYou, null); assert.equal(state(w.a).approvals.plan, false);
  hsay(w.home, w.home, 'yes'); assert.equal(state(w.a).approvals.plan, true, 'only a waits now');
});
test('A3: a bare yes while only a question waits is the answer, never a plan approval', () => {
  const w = homeRepo(); at(w.a, 'build'); at(w.b, 'plan'); assert.equal(hcli(w.home, w.a, 'need', 'ship it?').code, 0);
  const st = state(w.b); st.needYou = 'which name?'; L.writeState(w.b, st); // b waits for its plan AND asked: the stop comes first in b, so a yes with a waiting question in a is still ambiguous
  let r = hsay(w.home, w.home, 'yes'); assert.equal(state(w.b).approvals.plan, false); assert.match(r.out, /Nothing was approved/);
  const d = project(); at(d, 'plan'); cli(d, 'need', 'is red ok?');
  r = say(d, 'yes'); assert.equal(state(d).approvals.plan, true, 'same repo: a bare yes approves the STOP; the question waits beside it (deliberate change, item 5)'); assert.equal(state(d).needYou, 'is red ok?'); assert.match(r.out, /Still open for the user: "is red ok\?"/); assert.doesNotMatch(r.out, /This message is their answer/);
  const w2 = homeRepo(); at(w2.a, 'build'); hcli(w2.home, w2.a, 'need', 'ship it?');
  r = hsay(w2.home, w2.home, 'yes'); assert.match(r.out, /You had asked the user: "ship it\?"/); assert.equal(state(w2.a).needYou, null);
});

test('A9: approval wording: ok a, OK A, ok, a, ok a., lgtm a, approve a', () => {
  for (const msg of ['ok a', 'OK A', 'ok, a', 'ok a.', 'lgtm a', 'approve a', 'Approve A!']) {
    const w = homeRepo(); at(w.a, 'plan'); at(w.b, 'plan');
    hsay(w.home, w.home, msg); assert.equal(state(w.a).approvals.plan, true, msg); assert.equal(state(w.b).approvals.plan, false, msg);
  }
});
test('A9: an approval that matches nothing waiting says so in one line', () => {
  const w = homeRepo(); at(w.a, 'plan'); at(w.b, 'build');
  let r = hsay(w.home, w.home, 'ok c'); assert.equal(state(w.a).approvals.plan, false); assert.match(r.out, /Nothing was approved: no project "c"/); assert.match(r.out, /ok a/);
  r = hsay(w.home, w.home, 'ok b'); assert.match(r.out, /Nothing (is waiting|was approved)/);
  const d = project(); at(d, 'build'); r = say(d, 'ok'); assert.match(r.out, /Nothing was approved: nothing waits/);
});

test('A8: a damaged state names the real file and the one command the user types; only the user can clear it', () => {
  const d = project(); at(d, 'build'); fs.writeFileSync(L.statePath(d), '{ broken');
  const g = edit(d, 'src/login.js'); assert.equal(g.code, 2); assert.ok(g.err.includes(L.statePath(d)), g.err); assert.match(g.err, /\/flow reset/);
  const t = say(d, 'hi'); assert.ok(t.out.includes(L.statePath(d)), t.out); assert.match(t.out, /\/flow reset/);
  assert.equal(bash(d, 'rm ' + L.statePath(d)).code, 2, 'the agent cannot delete it'); assert.notEqual(cli(d, 'reset').code, 0, 'flow-state has no reset');
  say(d, '/flow reset'); assert.equal(fs.existsSync(L.statePath(d)), false); assert.equal(edit(d, 'src/login.js').code, 0);
});
test('A8: in a home, /flow reset <project> clears that project only', () => {
  const w = homeRepo(); at(w.a, 'build'); at(w.b, 'build'); fs.writeFileSync(L.statePath(w.a), '{ broken');
  const g = hbash(w.home, w.a, 'echo x > src/x.js'); assert.equal(g.code, 2); assert.ok(g.err.includes(L.statePath(w.a)), g.err); assert.match(g.err, /\/flow reset a/);
  hsay(w.home, w.home, '/flow reset a'); assert.equal(fs.existsSync(L.statePath(w.a)), false); assert.equal(state(w.b).active, true);
});

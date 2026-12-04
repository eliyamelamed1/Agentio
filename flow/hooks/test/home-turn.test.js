'use strict';
// Third review of the home: which project a user's "ok" approves, and a project folder named like the home alias.
const test = require('node:test'); const assert = require('node:assert');
const { L, fs, at, state, homeRepo, hcli, hsay, project, say } = require('./helper');
const H = require('../flow-home');

test('finding 4: two projects wait for approval: a bare ok approves nothing and asks which; "ok a" approves only a', () => {
  const w = homeRepo(); at(w.a, 'plan'); at(w.b, 'plan');
  assert.equal(hcli(w.home, w.home, 'use', 'b').code, 0);
  for (const [cwd, msg] of [[w.home, 'ok'], [w.home, '/flow ok'], [w.a, 'yes'], [w.b, 'אוקיי']]) {
    const r = hsay(w.home, cwd, msg);
    assert.equal(state(w.a).approvals.plan, false, msg); assert.equal(state(w.b).approvals.plan, false, msg);
    assert.equal(r.out.trim().split('\n').length, 1, r.out); assert.match(r.out, /ok a/); assert.match(r.out, /\bb\b/);
  }
  const r = hsay(w.home, w.home, 'ok a'); assert.match(r.out, /Project: a\b/);
  assert.equal(state(w.a).approvals.plan, true); assert.equal(state(w.b).approvals.plan, false);
  assert.equal(hcli(w.home, w.home, 'use', 'a').code, 0);
  hsay(w.home, w.home, 'ok'); assert.equal(state(w.b).approvals.plan, true, 'one waiting project: a bare ok approves it, whatever "use" points at');
});
test('finding 4: "ok <name>" names an open project or nothing; outside a home it is not an approval', () => {
  const w = homeRepo(); at(w.a, 'plan'); at(w.b, 'build');
  let r = hsay(w.home, w.home, 'ok b'); assert.match(r.out, /Nothing is waiting/); assert.equal(state(w.a).approvals.plan, false);
  r = hsay(w.home, w.home, 'ok nope'); assert.equal(state(w.a).approvals.plan, false);
  r = hsay(w.home, w.home, '/flow ok a'); assert.equal(state(w.a).approvals.plan, true);
  const d = project(); at(d, 'plan'); say(d, 'ok a'); assert.equal(state(d).approvals.plan, false);
});

test('finding 5: a folder projects/home is refused clearly, listed once, and "home" always means the home', () => {
  const w = homeRepo(); fs.mkdirSync(w.home + '/projects/home/src', { recursive: true }); fs.mkdirSync(w.home + '/projects/Home2', { recursive: true });
  assert.deepEqual(H.names(w.home), ['Home2', 'a', 'b']);
  assert.equal(H.projectOf(w.home, w.home + '/projects/home/src/x.js'), w.home, 'not a project: part of the home');
  let r = hcli(w.home, w.home, 'projects'); assert.equal(r.code, 0, r.err);
  assert.equal(r.out.split('\n').filter((l) => /^home\b/.test(l)).length, 1, r.out); assert.match(r.out + r.err, /projects\/home.*reserved/);
  r = hcli(w.home, w.home, 'use', 'home'); assert.equal(r.code, 0, r.err); assert.match(r.out, /Active project: home \(/); assert.match(r.err, /projects\/home.*reserved/);
  r = hcli(w.home, w.home, '--project', 'home', 'start', 'research', 'kit'); assert.equal(r.code, 0, r.err); assert.equal(state(w.home).task, 'kit');
  assert.equal(fs.existsSync(L.statePath(w.home + '/projects/home')), false);
  r = hcli(w.home, w.home + '/projects/home/src', 'status'); assert.notEqual(r.code, 0); assert.match(r.err, /reserved.*Rename/);
  for (const bad of ['.', 'home']) assert.equal(H.byName(w.home, bad), w.home);
});

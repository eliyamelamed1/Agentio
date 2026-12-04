'use strict';
// Final review of the seals: line endings, lockfiles, advice by case, chmod, a missing seal record, bare "seal ok" in a home.
const test = require('node:test'); const assert = require('node:assert');
const cp = require('child_process');
const { fs, L, project, at, state, setState, say, bash, cli, homeRepo, hsay, hcli } = require('./helper');
const S = require('../flow-seal');

const ANY = /SEAL BROKEN in ([^:]+): (.*)/;
const blocked = (r, why, c) => { assert.equal(r.code, 2, c + ': expected a block\n' + r.err); assert.match(r.err, why, c); };
const allowed = (r, c) => assert.equal(r.code, 0, c + ': expected allowed\n' + r.err);
const git = (d, c) => cp.execSync('git -c user.email=t@t -c user.name=t ' + c, { cwd: d, encoding: 'utf8', stdio: 'pipe' });
const TEST = 'src/_tests/login.test.js';
function lockedRepo() {
  const d = project(); fs.mkdirSync(d + '/src/_tests', { recursive: true }); fs.writeFileSync(d + '/src/login.js', '');
  fs.writeFileSync(d + '/.gitignore', '.flow/\n'); git(d, 'init -q'); git(d, 'add -A'); git(d, 'commit -qm base');
  fs.writeFileSync(d + '/' + TEST, 'line1\nline2\n'); git(d, 'add -A'); git(d, 'commit -qm test');
  at(d, 'build'); const r = cli(d, 'red'); assert.equal(r.code, 0, r.err); assert.equal(state(d).tasks[0].locked, true);
  return d;
}
const planProject = () => { const d = project(); fs.mkdirSync(d + '/src'); fs.writeFileSync(d + '/src/app.js', 'a\nb\n'); at(d, 'plan'); return d; };

test('1 line endings: LF sealed, CRLF rewrite is no alarm; a real change and a binary \\r\\n change still alarm', () => {
  const d = planProject(); fs.writeFileSync(d + '/bin.dat', Buffer.from([0, 1, 13, 10, 2]));
  S.sealTree(d, state(d)); assert.doesNotMatch(say(d, 'hi').out, ANY);
  fs.writeFileSync(d + '/src/app.js', 'a\r\nb\r\n'); assert.doesNotMatch(say(d, 'hi').out, ANY, 'CRLF of the same text');
  fs.writeFileSync(d + '/src/app.js', 'a\r\nc\r\n'); assert.match(say(d, 'hi').out, /SEAL BROKEN in [^:]+: src\/app\.js/, 'real change');
  fs.writeFileSync(d + '/src/app.js', 'a\nb\n'); assert.doesNotMatch(say(d, 'hi').out, ANY, 'back');
  fs.writeFileSync(d + '/bin.dat', Buffer.from([0, 1, 10, 2])); assert.match(say(d, 'hi').out, /SEAL BROKEN in [^:]+: bin\.dat/, 'binary hashed raw');
  const l = lockedRepo(); fs.writeFileSync(l + '/' + TEST, 'line1\r\nline2\r\n');
  assert.doesNotMatch(say(l, 'hi').out, ANY, 'a locked test restored as CRLF'); fs.writeFileSync(l + '/' + TEST, 'line1\r\nlineX\r\n');
  assert.match(say(l, 'hi').out, ANY);
});

test('2 plan phase: lockfiles are not sealed; advice by case: changed -> restore, new -> delete (and rm of exactly that file is allowed), deleted -> restore', () => {
  const d = planProject(); allowed(bash(d, 'npm install'), 'npm install');
  for (const f of ['package-lock.json', 'npm-shrinkwrap.json', 'pnpm-lock.yaml', 'yarn.lock', 'bun.lockb', 'bun.lock']) fs.writeFileSync(d + '/' + f, 'x');
  fs.mkdirSync(d + '/sub'); fs.writeFileSync(d + '/sub/yarn.lock', 'x'); assert.doesNotMatch(say(d, 'hi').out, ANY, 'lockfiles');
  fs.writeFileSync(d + '/src/app.js', 'changed'); let r = say(d, 'hi');
  assert.match(r.out, /SEAL BROKEN in [^:]+: src\/app\.js changed after it was locked\. Restore it \(git checkout\/restore\)/);
  fs.writeFileSync(d + '/src/app.js', 'a\nb\n'); fs.rmSync(d + '/check.js'); r = say(d, 'hi');
  assert.match(r.out, /SEAL BROKEN in [^:]+: check\.js.*[Rr]estore it \(git checkout\/restore\)/); fs.writeFileSync(d + '/check.js', "process.exit(require('fs').existsSync('green') ? 0 : 1)");
  fs.writeFileSync(d + '/brandnew.js', 'x'); r = say(d, 'hi');
  assert.match(r.out, /SEAL BROKEN in [^:]+: brandnew\.js.*is new.*[Dd]elete it/); assert.doesNotMatch(r.out.split('\n').find((l) => ANY.test(l)), /git checkout/);
  blocked(bash(d, 'rm src/app.js'), /plan is not approved/, 'existing file stays blocked');
  blocked(bash(d, 'rm brandnew.js src/app.js'), /plan is not approved/, 'only the new one is free');
  blocked(bash(d, 'rm -rf .'), /holds|plan is not approved|cannot name/, 'folder');
  blocked(bash(d, 'rm other-new.js'), /plan is not approved/, 'not reported as new');
  blocked(bash(d, 'mv brandnew.js x.js'), /plan is not approved/, 'only rm');
  allowed(bash(d, 'rm brandnew.js'), 'rm of the new file'); fs.rmSync(d + '/brandnew.js');
  assert.doesNotMatch(say(d, 'hi').out, ANY, 'clean again');
  const q = project(); at(q, 'questions'); fs.writeFileSync(q + '/n.js', 'x'); say(q, 'hi'); allowed(bash(q, 'rm n.js'), 'questions phase too');
  const b = project(); at(b, 'build'); setState(b, { tasks: state(b).tasks }); fs.writeFileSync(b + '/zzz.js', 'x'); blocked(bash(b, 'rm zzz.js'), /not in task T1/, 'build is not a tree phase');
});

test('3 chmod/chown/chgrp: the mode or owner is not a path', () => {
  const d = project(); at(d, 'build'); const s = state(d); s.tasks[0].redSeen = true; setState(d, { tasks: s.tasks });
  fs.mkdirSync(d + '/src'); fs.writeFileSync(d + '/src/login.js', ''); fs.writeFileSync(d + '/src/run.sh', ''); fs.writeFileSync(d + '/src/other.js', '');
  fs.writeFileSync(d + '/src/ref', ''); setState(d, { tasks: s.tasks.map((t) => (t.id === 'T1' ? Object.assign(t, { files: ['src/login.js', 'src/run.sh'] }) : t)) });
  for (const c of ['chmod +x src/run.sh', 'chmod u+x,g-w src/run.sh', 'chmod 755 src/run.sh', 'chmod -R +x src/run.sh', 'chmod -x src/run.sh', 'chmod --reference=src/ref src/run.sh', 'chmod --reference src/ref src/run.sh',
    'chown me src/run.sh', 'chown me:grp src/run.sh', 'chgrp staff src/run.sh', 'chmod -R 755 src/login.js src/run.sh']) allowed(bash(d, c), c);
  for (const c of ['chmod +x src/other.js', 'chmod 755 src/other.js', 'chown me src/other.js', 'chgrp staff src/other.js', 'chmod --reference=src/ref src/other.js', 'chmod -R +x src/run.sh src/other.js'])
    blocked(bash(d, c), /src\/other\.js is not in task T1/, c);
  blocked(bash(d, 'chmod +x src/ref'), /src\/ref is not in task T1/, 'reference file is a plain out-of-task file when it is the target');
});
test('3 chmod on a locked test is still blocked with the locked reason', () => {
  const d = lockedRepo(); blocked(bash(d, 'chmod +x ' + TEST), /is locked: it already ran red/, 'locked'); blocked(bash(d, 'chmod 644 ' + TEST), /is locked/, '644');
});

test('4 fail closed: a missing or corrupt seal file is SEAL BROKEN (seal record missing), cleared only by "seal ok"', () => {
  for (const how of ['missing', 'corrupt']) {
    const d = lockedRepo(); const f = S.sealPath(d);
    if (how === 'missing') fs.rmSync(f); else fs.writeFileSync(f, '{ broken');
    const r = say(d, 'hi'); const lines = r.out.split('\n').filter((l) => ANY.test(l));
    assert.equal(lines.length, 1, how + ': one loud line\n' + r.out); assert.match(lines[0], /seal record missing/, how); assert.match(lines[0], /seal ok/);
    const s = stop2(d); assert.equal(s.code, 2, how); assert.match(s.err, /seal record missing/);
    for (const v of ['next', 'verify', 'red']) { const c = cli(d, v); assert.notEqual(c.code, 0, v); assert.match(c.err, /seal record missing/, v); }
    assert.match(say(d, 'ok').out, /Nothing was approved|seal record missing/);
    assert.match(say(d, 'seal ok').out, /seal ok: /); assert.doesNotMatch(say(d, 'hi').out, ANY, how + ': healed');
    fs.writeFileSync(d + '/' + TEST, 'tampered'); assert.match(say(d, 'hi').out, /SEAL BROKEN in [^:]+: src\/_tests\/login\.test\.js/, how + ': the test is sealed again');
  }
});
const stop2 = (d) => require('./helper').hook('flow-proof.js', d, { hook_event_name: 'Stop' });
test('4 fail closed: tree phase, approved plan and an entry missing for one locked task; a flow from before the seals gets one clear line', () => {
  const d = planProject(); fs.rmSync(S.sealPath(d)); let r = say(d, 'hi');
  assert.equal(r.out.split('\n').filter((l) => ANY.test(l)).length, 1, r.out); assert.match(r.out, /seal record missing/);
  say(d, 'seal ok'); assert.doesNotMatch(say(d, 'hi').out, ANY); fs.writeFileSync(d + '/n.js', 'x'); assert.match(say(d, 'hi').out, ANY, 'sealed now');
  const l = lockedRepo(); const f = S.sealPath(l); const j = JSON.parse(fs.readFileSync(f, 'utf8')); delete j.tests.T1; fs.writeFileSync(f, JSON.stringify(j));
  assert.match(say(l, 'hi').out, /seal record missing/, 'no entry for the locked task');
  const j2 = JSON.parse(fs.readFileSync(f, 'utf8')); delete j2.plan; j2.tests = { T1: {} }; fs.writeFileSync(f, JSON.stringify(j2));
  r = say(l, 'hi'); assert.match(r.out, /seal record missing/, 'no plan entry');
  // old flow: approved plan, locked task, no seal file at all
  const o = project(); at(o, 'build'); const so = state(o); so.tasks[0].redSeen = true; so.tasks[0].locked = true; setState(o, { tasks: so.tasks }); fs.rmSync(S.sealPath(o), { force: true });
  r = say(o, 'hi'); assert.equal(r.out.split('\n').filter((x) => ANY.test(x)).length, 1); assert.match(r.out, /seal record missing/);
  say(o, 'seal ok'); assert.doesNotMatch(say(o, 'hi').out, ANY);
});

test('5 home: bare "seal ok" with two broken projects clears nothing and asks for a name; with one broken it clears it; named still works', () => {
  const w = homeRepo(); for (const p of [w.a, w.b]) fs.writeFileSync(p + '/src/x.js', 'x');
  at(w.a, 'plan'); at(w.b, 'plan');
  fs.writeFileSync(w.a + '/src/x.js', 'y'); fs.writeFileSync(w.b + '/src/x.js', 'y');
  let r = hsay(w.home, w.home, 'seal ok');
  assert.match(r.out, /SEAL BROKEN in a: src\/x\.js/); assert.match(r.out, /SEAL BROKEN in b: src\/x\.js/); assert.match(r.out, /Nothing was re-sealed.*"seal ok <name>"/);
  assert.equal(r.out.split('\n').filter((l) => /Nothing was re-sealed/.test(l)).length, 1);
  r = hsay(w.home, w.home, 'seal ok a'); assert.doesNotMatch(r.out, /SEAL BROKEN in a/); assert.match(r.out, /SEAL BROKEN in b/);
  r = hsay(w.home, w.home, 'seal ok'); assert.doesNotMatch(r.out, /SEAL BROKEN/); assert.match(r.out, /seal ok: b/);
});

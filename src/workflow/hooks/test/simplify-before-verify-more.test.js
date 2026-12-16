'use strict';
// Simplify before verify (T12), the cases the locked file leaves out: what runs in simplify, the full run and the screenshots in
// verify, an open flow with the earlier order, the bug and refactor orders, and the docs that state the order.
const test = require('node:test'); const assert = require('node:assert'); const path = require('path');
const { project, hook, cli, state, setState, at, signedReview, TASKS, L, fs } = require('./helper');
const { png } = require('../../../../test/fixtures/images.js');
const ROOT = path.resolve(__dirname, '..', '..', '..', '..');
const OLD = ['questions', 'plan', 'tests', 'build', 'verify', 'simplify', 'review', 'retro', 'explain'];
const stop = (d) => hook('flow-proof.js', d, { hook_event_name: 'Stop' });
const built = (tasks) => (tasks || TASKS).map((t) => Object.assign({}, t, { redSeen: true }));
const ran = (d, which) => fs.existsSync(d + '/.flow/' + which + '-ran');
const clear = (d) => { for (const w of ['full', 'quick']) fs.rmSync(d + '/.flow/' + w + '-ran', { force: true }); };
/** A flow at phase whose full suite (test) and changed-files tests (testChanged) each leave a mark; src/login.js "ok" is green. */
function marked(phase, patch, quickExit) {
  const d = project(); fs.mkdirSync(d + '/src', { recursive: true }); fs.writeFileSync(d + '/src/login.js', 'ok\n');
  const mark = (w, code) => "require('fs').writeFileSync('.flow/" + w + "-ran', ''); process.exit(" + code + ")";
  fs.writeFileSync(d + '/full.js', mark('full', "/ok/.test(require('fs').readFileSync('src/login.js', 'utf8')) ? 0 : 1"));
  fs.writeFileSync(d + '/quick.js', mark('quick', String(quickExit || 0)));
  fs.writeFileSync(d + '/agentio.config.json', JSON.stringify({ commands: { test: 'node full.js', testChanged: 'node quick.js' } }));
  at(d, phase, Object.assign({ tasks: built() }, patch || {})); clear(d); return d;
}

test('a turn that ends in simplify after an edit runs only the changed-files tests; verify and an old-order simplify run the full set', () => {
  const d = marked('simplify'); fs.writeFileSync(d + '/src/login.js', 'ok, tidied\n');
  assert.equal(stop(d).code, 0); assert.ok(ran(d, 'quick')); assert.ok(!ran(d, 'full'), 'no full suite in simplify'); assert.notEqual(state(d).verified, true);
  const v = marked('verify'); fs.writeFileSync(v + '/src/login.js', 'ok, fixed\n'); assert.equal(stop(v).code, 0); assert.ok(ran(v, 'full'));
  const o = marked('simplify', { phases: OLD }); fs.writeFileSync(o + '/src/login.js', 'ok, tidied\n'); assert.equal(stop(o).code, 0);
  assert.ok(ran(o, 'full'), 'a flow opened with the earlier order keeps the full run in simplify'); assert.ok(!ran(o, 'quick'));
});
test('leaving simplify runs only the changed-files checks: green goes to verify, red stays with the reason', () => {
  const d = marked('simplify'); fs.writeFileSync(d + '/src/login.js', 'ok, tidied\n');
  const r = cli(d, 'next'); assert.equal(r.code, 0, r.err); assert.equal(state(d).phase, 'verify'); assert.ok(ran(d, 'quick')); assert.ok(!ran(d, 'full'));
  const red = marked('simplify', {}, 1); fs.writeFileSync(red + '/src/login.js', 'ok, tidied\n');
  const n = cli(red, 'next'); assert.notEqual(n.code, 0); assert.match(n.err, /changed-files checks are red \(test\).*full run comes in verify/s);
  assert.equal(state(red).phase, 'simplify'); assert.match(fs.readFileSync(red + '/.flow/VERIFY.md', 'utf8'), /RESULT: RED/);
});
test('verify refuses a green run older than the simplify edits, and passes after a fresh one', () => {
  const d = marked('simplify'); assert.equal(cli(d, 'verify').code, 0); fs.writeFileSync(d + '/src/login.js', 'ok, tidied\n');
  assert.equal(cli(d, 'next').code, 0); assert.equal(state(d).phase, 'verify');
  assert.match(cli(d, 'next').err, /not verified/); assert.equal(state(d).phase, 'verify');
  assert.equal(cli(d, 'verify').code, 0); const r = cli(d, 'next'); assert.equal(r.code, 0, r.err); assert.equal(state(d).phase, 'review');
});
test('screenshots: a UI edit made in simplify after the screenshots is refused when leaving simplify and when leaving verify', () => {
  const UI = [{ id: 'T1', title: 'login screen', files: ['src/Login.tsx', 'src/login.js'], tests: ['src/_tests/login.test.js'] }];
  const d = project(); fs.writeFileSync(d + '/green', ''); fs.mkdirSync(d + '/src', { recursive: true }); fs.writeFileSync(d + '/src/Login.tsx', 'export const Login = () => null;\n');
  at(d, 'simplify', { tasks: built(UI) });
  fs.mkdirSync(d + '/.flow/screens', { recursive: true }); fs.writeFileSync(d + '/.flow/screens/desktop.png', png(1440, 900)); fs.writeFileSync(d + '/.flow/screens/phone.png', png(390, 844));
  fs.writeFileSync(d + '/.flow/screens.json', JSON.stringify({ desktop: '.flow/screens/desktop.png', phone: '.flow/screens/phone.png' }));
  const t = new Date(Date.now() - 30000); for (const f of ['desktop', 'phone']) fs.utimesSync(d + '/.flow/screens/' + f + '.png', t, t);
  fs.writeFileSync(d + '/src/Login.tsx', 'export const Login = () => 1;\n'); // the tidy-up touches the UI after the pictures
  assert.match(cli(d, 'next').err, /before the last UI edit \(src\/Login\.tsx\)/); assert.equal(state(d).phase, 'simplify');
  const before = new Date(Date.now() - 10000); fs.utimesSync(d + '/src/Login.tsx', before, before); // still after the pictures
  setState(d, { phase: 'verify' }); assert.equal(cli(d, 'verify').code, 0);
  assert.match(cli(d, 'next').err, /before the last UI edit/); assert.equal(state(d).phase, 'verify');
  for (const f of ['desktop', 'phone']) fs.writeFileSync(d + '/.flow/screens/' + f + '.png', png(f === 'desktop' ? 1440 : 390, f === 'desktop' ? 900 : 844));
  const r = cli(d, 'next'); assert.equal(r.code, 0, r.err); assert.equal(state(d).phase, 'review');
});
test('a flow opened with the earlier order keeps it and finishes: verify, then simplify with a full run, then review', () => {
  const d = marked('verify', { phases: OLD }); assert.equal(cli(d, 'verify').code, 0);
  assert.equal(cli(d, 'next').code, 0); assert.equal(state(d).phase, 'simplify'); assert.deepEqual(state(d).phases, OLD);
  fs.writeFileSync(d + '/src/login.js', 'ok, tidied\n'); assert.match(cli(d, 'next').err, /simplify pass changed files/);
  assert.equal(cli(d, 'verify').code, 0); assert.equal(cli(d, 'next').code, 0); assert.equal(state(d).phase, 'review');
  signedReview(d, 'RESULT: PASS\n'); const r = cli(d, 'next'); assert.equal(r.code, 0, r.err); assert.equal(state(d).phase, 'retro');
});
test('bug and refactor flows keep their order: build, verify, review, no simplify', () => {
  assert.deepEqual(L.TYPES.bug, ['questions', 'reproduce', 'tests', 'build', 'verify', 'review', 'retro', 'explain']);
  assert.deepEqual(L.TYPES.refactor, ['questions', 'plan', 'tests', 'build', 'verify', 'review', 'retro', 'explain']);
  for (const type of ['bug', 'refactor']) { const d = project(); assert.equal(cli(d, 'start', type, 'x').code, 0); assert.deepEqual(state(d).phases, L.TYPES[type]); }
});
test('the docs state the new order, and simplify no longer says to verify again', () => {
  const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
  const NEW = 'questions → plan → tests → build → simplify → verify → review → retro → explain';
  for (const f of ['src/workflow/skills/flow/SKILL.md', 'src/workflow/skills/flow-chat/SKILL.md', 'src/workflow/README.md', 'docs/guide.html']) {
    assert.ok(read(f).includes(NEW), f); assert.ok(!read(f).includes('build → verify → simplify'), f);
  }
  assert.match(read('README.md'), /B\[Build\] --> S\[Simplify\] --> V\[Verify\] --> R\[Review/);
  const skill = read('src/workflow/skills/flow/SKILL.md'); const simplify = /^\*\*simplify\*\*.*$/m.exec(skill)[0];
  assert.doesNotMatch(simplify, /verify` again/); assert.match(simplify, /changed/);
  assert.ok(skill.indexOf('**simplify**') < skill.indexOf('**verify.**'), 'the skill lists simplify before verify');
  assert.match(read('src/workflow/INSTALL.md'), /run while building and simplifying/);
});

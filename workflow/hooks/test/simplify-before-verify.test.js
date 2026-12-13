'use strict';
// Simplify comes before verify (T12): a new feature flow goes build → simplify → verify → review. Leaving simplify runs only the
// changed-files checks; the full run happens in verify, on the tidied code, and review still refuses without it.
const test = require('node:test'); const assert = require('node:assert');
const { project, cli, state, setState, at, signedReview, TASKS, fs } = require('./helper');
const built = () => TASKS.map((t) => Object.assign({}, t, { redSeen: true }));

test('a new feature flow leaving build lands in simplify, and leaving simplify lands in verify', () => {
  const d = project(); fs.writeFileSync(d + '/green', ''); at(d, 'build', { tasks: built() });
  assert.deepEqual(state(d).phases, ['questions', 'plan', 'tests', 'build', 'simplify', 'verify', 'review', 'retro', 'explain']);
  let r = cli(d, 'next'); assert.equal(r.code, 0, r.err); assert.equal(state(d).phase, 'simplify');
  r = cli(d, 'next'); assert.equal(r.code, 0, r.err); assert.equal(state(d).phase, 'verify', 'leaving simplify needs no full run');
});
test('review refuses without a green full run after the simplify edits; a fresh verify lets it pass', () => {
  const d = project(); fs.mkdirSync(d + '/src', { recursive: true });
  fs.writeFileSync(d + '/check.js', "process.exit(/ok/.test(require('fs').readFileSync('src/login.js', 'utf8')) ? 0 : 1)");
  fs.writeFileSync(d + '/src/login.js', 'ok\n'); at(d, 'simplify', { tasks: built() });
  assert.equal(cli(d, 'verify').code, 0, 'a green full run before the tidy-up');
  fs.writeFileSync(d + '/src/login.js', 'ok, tidied\n'); // the simplify edit
  let r = cli(d, 'next'); assert.equal(r.code, 0, r.err); assert.equal(state(d).phase, 'verify');
  r = cli(d, 'next'); assert.notEqual(r.code, 0, 'the green run is older than the simplify edit'); assert.match(r.err, /not verified/);
  setState(d, { phase: 'review' }); signedReview(d, 'RESULT: PASS\n'); // as if verify were skipped
  r = cli(d, 'next'); assert.notEqual(r.code, 0); assert.match(r.err, /verify/); assert.equal(state(d).phase, 'review');
  assert.equal(cli(d, 'verify').code, 0); r = cli(d, 'next'); assert.equal(r.code, 0, r.err); assert.equal(state(d).phase, 'retro');
});

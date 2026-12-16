'use strict';
// Shared by the T2 tests: the engine's own plan fixture plus the T2 fields, so each test starts from a valid plan.
const fs = require('fs'); const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..', '..', '..', '..');
const B = require(path.join(ROOT, 'src', 'workflow', 'skills', 'flow', 'build-page.js'));
const BREAK = ['Old logins from a stale session → the login test in CI fails', 'A slow query on the users table → the 200 ms timing test turns red', 'The reset email link → the email snapshot test changes'];
const MODELS = ['Sonnet · high', 'Opus · high', 'Sonnet · medium'];
/** A fresh, valid plan (feature type unless `type` is set). */
function plan(patch) {
  const d = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'workflow', 'skills', 'flow', 'test', 'fixtures', 'plan.json'), 'utf8'));
  d.spec.canBreak = BREAK.slice();
  d.tasks.forEach((t, i) => { t.model = MODELS[i]; t.does = 'Does the thing for ' + t.id + '.'; });
  return patch ? patch(d) || d : d;
}
module.exports = { ROOT, B, plan, BREAK, fs, path };

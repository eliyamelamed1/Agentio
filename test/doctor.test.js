'use strict';
// node install.js --doctor: one line per check, ✓ / ✗ / ? with its fix on the same line.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const ROOT = path.resolve(__dirname, '..');
require('./tmp-record.js');
const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p)).replace(/\\/g, '/');
const HOME = tmp('doctorhome-'); const env = Object.assign({}, process.env, { HOME, USERPROFILE: HOME }); delete env.CLAUDE_PROJECT_DIR;
const node = (...a) => cp.spawnSync(process.execPath, [path.join(ROOT, 'install.js'), ...a], { encoding: 'utf8', env });
const KIT = tmp('doctorkit-'); assert.equal(node('--home', KIT).status, 0);
const doctor = (dir) => { const r = node('--doctor', dir); return { code: r.status, out: r.stdout + r.stderr }; };
const line = (out, what) => out.split('\n').find((l) => l.slice(2).startsWith(what)) || '';

test('--doctor on a fresh home: every check passes and it fits one screen', () => {
  const r = doctor(KIT); assert.equal(r.code, 0, r.out);
  for (const w of ['Node', 'installed', 'hooks wired', 'hooks on', 'matches sources', 'runs here', 'git', 'projects/ ignored']) assert.match(line(r.out, w), /^✓ /, w + ': ' + r.out);
  assert.ok(r.out.trim().split('\n').length <= 20, 'one screen');
  for (const l of r.out.trim().split('\n')) assert.match(l, /^[✓✗?] /, l);
});
test('disableAllHooks in settings.local.json is ✗ with the fix on the same line, and the exit code is 1', () => {
  const f = KIT + '/.claude/settings.local.json'; fs.writeFileSync(f, JSON.stringify({ disableAllHooks: true }));
  try { const r = doctor(KIT); assert.equal(r.code, 1); assert.match(line(r.out, 'hooks on'), /^✗ hooks on +disableAllHooks is true in \.claude\/settings\.local\.json — fix: delete that line by hand/); } finally { fs.rmSync(f); }
});
test('a missing installed file is ✗ "matches sources" with the install command as the fix', () => {
  const f = KIT + '/.claude/core/safety.js'; const keep = fs.readFileSync(f); fs.rmSync(f);
  try { const r = doctor(KIT); assert.equal(r.code, 1); assert.match(line(r.out, 'matches sources'), /^✗ matches sources +1 file differ \(missing \.claude\/core\/safety\.js\) — fix: node install\.js --home /); } finally { fs.writeFileSync(f, keep); }
});
test('--doctor on a folder with no kit says how to install', () => {
  const empty = tmp('nokit-'); const r = doctor(empty);
  assert.equal(r.code, 1); assert.match(r.out, /^✗ installed +no kit in .* — fix: node install\.js --home /m);
});
test.after(() => { for (const d of [KIT, HOME]) fs.rmSync(d, { recursive: true, force: true }); });

'use strict';
// T2: the engine lives in workflow/. The installed layout (.claude/hooks/flow-*.js, .claude/skills/flow/) and the /flow command
// do not change, so these tests pin both sides: sources under workflow/, names in a target as users already know them.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const ROOT = path.resolve(__dirname, '..', '..');
const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p)).replace(/\\/g, '/');
const read = (f) => fs.readFileSync(f);
function world() {
  const home = tmp('t2home-'); const env = Object.assign({}, process.env, { HOME: home, USERPROFILE: home }); delete env.FLOW_HOOK; delete env.CLAUDE_PROJECT_DIR;
  return { dir: tmp('t2repo-'), run: (script, ...a) => cp.spawnSync(process.execPath, [script, ...a], { encoding: 'utf8', env }) };
}

test('All existing tests pass from workflow/: the engine sources are under workflow/ and flow/ is gone', () => {
  for (const f of ['workflow/hooks/flow-guard.js', 'workflow/hooks/flow-state.js', 'workflow/hooks/test/helper.js', 'workflow/skills/flow/SKILL.md', 'workflow/skills/flow/build-page.js',
    'workflow/skills/flow/test/build-page.test.js', 'workflow/vendor/mattpocock/LICENSE', 'workflow/INSTALL.md']) assert.ok(fs.existsSync(path.join(ROOT, f)), f + ' is missing');
  assert.equal(fs.existsSync(path.join(ROOT, 'flow')), false, 'the old flow/ folder must be removed');
});

test('the test runner looks in workflow/ and nowhere else for the engine tests', () => {
  const src = read(path.join(ROOT, 'run-tests.js')).toString();
  assert.match(src, /\['test', 'workflow'\]/);
});

test('install --home on a temp dir copies from workflow/ and keeps the installed names', () => {
  const w = world(); const r = w.run(path.join(ROOT, 'install.js'), '--home', w.dir); assert.equal(r.status, 0, r.stderr + r.stdout);
  const pairs = [['.claude/hooks/flow-guard.js', 'workflow/hooks/flow-guard.js'], ['.claude/hooks/flow-turn.js', 'workflow/hooks/flow-turn.js'], ['.claude/skills/flow/SKILL.md', 'workflow/skills/flow/SKILL.md'],
    ['.claude/skills/flow/build-page.js', 'workflow/skills/flow/build-page.js'], ['.claude/skills/flow/vendor/mattpocock/LICENSE', 'workflow/vendor/mattpocock/LICENSE']];
  for (const [to, from] of pairs) assert.ok(read(path.join(w.dir, to)).equals(read(path.join(ROOT, from))), to + ' must be the copy of ' + from);
  assert.equal(fs.existsSync(w.dir + '/.claude/workflow'), false, 'no workflow/ folder inside a target');
  assert.equal(fs.existsSync(w.dir + '/.claude/hooks/test'), false);
});

test('install --home --check: this repo passes, and a changed source in workflow/ is reported', () => {
  const w = world(); assert.equal(w.run(path.join(ROOT, 'install.js'), '--home', '--check').status, 0);
  // A throwaway kit: sources copied, installed, then one source changed.
  const kit = tmp('t2kit-'); fs.copyFileSync(path.join(ROOT, 'install.js'), kit + '/install.js'); fs.copyFileSync(path.join(ROOT, 'agentio.config.example.json'), kit + '/agentio.config.example.json');
  fs.cpSync(path.join(ROOT, 'workflow'), kit + '/workflow', { recursive: true });
  fs.cpSync(path.join(ROOT, 'guides'), kit + '/guides', { recursive: true }); // install.js loads guides/lib.js
  for (const d of ['team', 'guards', 'scripts']) fs.cpSync(path.join(ROOT, d), kit + '/' + d, { recursive: true }); // and installs the roles and the guards (scripts/install: the installer's parts)
  assert.equal(w.run(kit + '/install.js', '--home', kit).status, 0);
  assert.equal(w.run(kit + '/install.js', '--home', '--check', kit).status, 0);
  fs.appendFileSync(kit + '/workflow/skills/flow/SKILL.md', '\nchanged\n');
  const r = w.run(kit + '/install.js', '--home', '--check', kit);
  assert.equal(r.status, 1); assert.match(r.stderr, /differs\s+\.claude\/skills\/flow\/SKILL\.md/);
});

test('no source path flow/hooks, flow/skills or flow/vendor remains in install.js, run-tests.js or the README', () => {
  for (const f of ['install.js', 'run-tests.js', 'README.md', 'workflow/INSTALL.md', 'workflow/README.md']) {
    const bad = read(path.join(ROOT, f)).toString().split('\n').map((l, i) => [i + 1, l]).filter(([, l]) => /(?<![A-Za-z])flow\/(hooks|skills|vendor|INSTALL|run-tests)/.test(l));
    assert.deepEqual(bad.map(([n, l]) => f + ':' + n + ' ' + l.trim().slice(0, 80)), []);
  }
});

test('no old source path flow/hooks, flow/skills, flow/vendor, flow/INSTALL or flow/run-tests is left in LICENSE, the root files, workflow/ or .claude/', () => {
  // Scanned: every text file at the repo root, and under workflow/ and .claude/. Skipped: vendor/ folders (third-party text, copied as is),
  // binary files, and .claude/skills/flow/... (that is the installed layout, which did not change). docs/ is not scanned: a decision record may name an old layout.
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (['vendor', 'node_modules', '.git'].includes(e.name) ? [] : walk(path.join(d, e.name))) : [path.join(d, e.name)]));
  const top = fs.readdirSync(ROOT, { withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.join(ROOT, e.name));
  const files = top.concat(walk(path.join(ROOT, 'workflow')), walk(path.join(ROOT, '.claude')));
  assert.ok(files.some((f) => f.endsWith('LICENSE')) && files.length > 30);
  const bad = [];
  for (const f of files) {
    const buf = read(f); if (buf.includes(0)) continue;
    buf.toString().split('\n').forEach((l, i) => { if (/(?<![A-Za-z])(?<!skills\/)flow\/(hooks|skills|vendor|INSTALL|run-tests)/.test(l)) bad.push(path.relative(ROOT, f) + ':' + (i + 1) + ' ' + l.trim().slice(0, 80)); });
  }
  assert.deepEqual(bad, []);
});

test('Guard: with a flow open in a project of a home, workflow/hooks/flow-guard.js is blocked and workflow/skills/flow/SKILL.md is editable', () => {
  const { homeRepo, hcli, hedit } = require('../../workflow/hooks/test/helper');
  const w = homeRepo(); const h = w.home;
  for (const f of ['workflow/hooks/flow-guard.js', 'workflow/hooks/agentio-user-hooks.js', 'workflow/skills/flow/build-page.js', 'workflow/skills/flow/SKILL.md', 'workflow/skills/flow/LESSONS.md', 'workflow/vendor/x/LICENSE', 'install.js']) {
    fs.mkdirSync(path.dirname(h + '/' + f), { recursive: true }); fs.writeFileSync(h + '/' + f, '');
  }
  assert.equal(hcli(h, w.a, 'start', 'bug', 'fix a').code, 0);
  for (const f of ['workflow/hooks/flow-guard.js', 'workflow/hooks/new.js', 'workflow/skills/flow/build-page.js', 'workflow/vendor/x/LICENSE', 'install.js'])
    assert.equal(hedit(h, h, h + '/' + f, 'Write').code, 2, 'blocked: ' + f);
  for (const f of ['workflow/skills/flow/SKILL.md', 'workflow/skills/flow/LESSONS.md']) assert.equal(hedit(h, h, h + '/' + f).code, 0, 'editable: ' + f);
});

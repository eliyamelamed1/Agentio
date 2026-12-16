'use strict';
const test = require('node:test'); const assert = require('node:assert'); const path = require('path'); const cp = require('child_process');
const { project, cli, at, fs } = require('./helper');
const HOOKS = process.env.AGENTIO_TEST_HOOKS ? path.resolve(process.env.AGENTIO_TEST_HOOKS) : path.resolve(__dirname, '..');

function line(dir, extra) {
  const env = Object.assign({}, process.env); delete env.CLAUDE_PROJECT_DIR;
  const r = cp.spawnSync(process.execPath, [path.join(HOOKS, 'flow-statusline.js')].concat(extra || []), { input: JSON.stringify({ workspace: { current_dir: dir } }), encoding: 'utf8', env });
  return r.stdout.trim();
}

test('status line: no flow says so', () => {
  assert.equal(line(project()), 'Flow: none');
});
test('status line: the phases numbered from 1, done ticked, the current one in brackets', () => {
  const dir = project(); cli(dir, 'start', 'feature', 'add login');
  assert.equal(line(dir), 'Flow feature: [1 Interview] · 2 Plan · 3 Tests first · 4 Build · 5 Simplify · 6 Verify · 7 Review · 8 Retro · 9 Explain');
  at(dir, 'plan'); assert.match(line(dir), /^Flow feature: 1 Interview ✅ · \[2 Plan\] · 3 Tests first/);
});
test('status line: every type starts with the interview', () => {
  for (const type of ['bug', 'refactor', 'research']) { const dir = project(); cli(dir, 'start', type, 'x'); assert.match(line(dir), /: \[1 Interview\] · 2 /, type); }
});
test('status line: --then passes the same input on and keeps its own line', () => {
  const dir = project(); const got = dir + '/got.json';
  const out = line(dir, ['--then', '"' + process.execPath + '" -e "require(\'fs\').writeFileSync(process.argv[1], require(\'fs\').readFileSync(0))" "' + got + '"']);
  assert.equal(out, 'Flow: none'); assert.equal(JSON.parse(fs.readFileSync(got, 'utf8')).workspace.current_dir, dir);
});
test('status line: a good moment to /compact right after the plan approval and in retro (after review passed), gone one phase later', () => {
  const dir = project(); at(dir, 'tests'); assert.match(line(dir), / · good moment to \/compact: plan saved$/);
  at(dir, 'build'); assert.doesNotMatch(line(dir), /compact/);
  at(dir, 'retro'); assert.match(line(dir), / · good moment to \/compact: review saved$/);
  at(dir, 'explain'); assert.doesNotMatch(line(dir), /compact/);
});

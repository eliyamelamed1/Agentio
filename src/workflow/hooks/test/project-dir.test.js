'use strict';
const TMP = require('../../../../test/tmp.js');
// projectDir: which folder the hooks treat as the project. Cloud sessions set CLAUDE_PROJECT_DIR to the home folder
// (/home/user), not the repo the agent works in (/home/user/<repo>), so a flow opened in the repo was never seen.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..', '..', '..');
const L = require(path.join(ROOT, 'src', 'workflow', 'hooks', 'flow-lib.js'));

function withEnv(dir, fn) {
  const old = process.env.CLAUDE_PROJECT_DIR;
  if (dir === undefined) delete process.env.CLAUDE_PROJECT_DIR; else process.env.CLAUDE_PROJECT_DIR = dir;
  try { return fn(); } finally { if (old === undefined) delete process.env.CLAUDE_PROJECT_DIR; else process.env.CLAUDE_PROJECT_DIR = old; }
}
function home() {
  const h = L.norm(fs.realpathSync(TMP.make('pdir-')));
  fs.mkdirSync(h + '/repo/.git', { recursive: true }); fs.mkdirSync(h + '/repo/app/src', { recursive: true });
  fs.mkdirSync(h + '/other', { recursive: true });
  return h;
}

test('projectDir: CLAUDE_PROJECT_DIR is a plain home folder and cwd is inside a repo under it -> that repo', () => {
  const h = home();
  assert.equal(withEnv(h, () => L.projectDir({ cwd: h + '/repo/app/src' })), h + '/repo');
  assert.equal(withEnv(h, () => L.projectDir({ cwd: h + '/repo' })), h + '/repo');
});

test('projectDir: a folder under home with an open flow (.flow/state.json) counts like a repo', () => {
  const h = home(); fs.mkdirSync(h + '/other/.flow', { recursive: true }); fs.writeFileSync(h + '/other/.flow/state.json', '{}');
  assert.equal(withEnv(h, () => L.projectDir({ cwd: h + '/other' })), h + '/other');
});

test('projectDir: must-pass - CLAUDE_PROJECT_DIR wins when it is itself a repo, when cwd is outside it, or no repo is found', () => {
  const h = home();
  assert.equal(withEnv(h + '/repo', () => L.projectDir({ cwd: h + '/repo/app/src' })), h + '/repo');
  fs.mkdirSync(h + '/.git'); // the home folder is itself a repo: never narrowed to a nested one
  assert.equal(withEnv(h, () => L.projectDir({ cwd: h + '/repo/app' })), h);
  const h3 = home(); fs.writeFileSync(h3 + '/agentio.config.json', '{"home":true}'); // a home repo: its projects live under it
  assert.equal(withEnv(h3, () => L.projectDir({ cwd: h3 + '/repo/app' })), h3);
  const h2 = home();
  assert.equal(withEnv(h2, () => L.projectDir({ cwd: h2 })), h2);
  assert.equal(withEnv(h2, () => L.projectDir({ cwd: h2 + '/other' })), h2);
  assert.equal(withEnv(h2, () => L.projectDir({ cwd: L.norm(fs.realpathSync(TMP.make('out-'))) })), h2);
  assert.equal(withEnv(h2, () => L.projectDir({})), h2);
});

test('projectDir: an open flow under the home folder holds the root, so a cd cannot step out of it', () => {
  const h = home(); const fake = L.norm(fs.realpathSync(TMP.make('fhome-'))); const oldHome = process.env.HOME; const oldProfile = process.env.USERPROFILE;
  fs.mkdirSync(h + '/sib/.git', { recursive: true });
  process.env.HOME = fake; process.env.USERPROFILE = fake; // os.homedir(): HOME on Linux and macOS, USERPROFILE on Windows
  try {
    fs.mkdirSync(fake + '/.claude/flow-state', { recursive: true });
    fs.writeFileSync(fake + '/.claude/flow-state/a.json', JSON.stringify({ active: true, project: h + '/repo', phases: [] }));
    fs.writeFileSync(fake + '/.claude/flow-state/b.json', JSON.stringify({ active: false, project: h + '/sib', phases: [] }));
    fs.writeFileSync(fake + '/.claude/flow-state/c.json', JSON.stringify({ active: true, project: '/elsewhere/x', phases: [] }));
    for (const cwd of [h, h + '/sib', h + '/other', h + '/repo/app', '/tmp']) assert.equal(withEnv(h, () => L.projectDir({ cwd })), h + '/repo', cwd);
  } finally {
    if (oldHome === undefined) delete process.env.HOME; else process.env.HOME = oldHome;
    if (oldProfile === undefined) delete process.env.USERPROFILE; else process.env.USERPROFILE = oldProfile;
  }
  assert.equal(withEnv(h, () => L.projectDir({ cwd: h + '/sib' })), h + '/sib', 'no open flow: the nearest repo');
});

test('projectDir: without CLAUDE_PROJECT_DIR, unchanged (nearest .flow/state.json, else .git, else cwd)', () => {
  const h = home();
  assert.equal(withEnv(undefined, () => L.projectDir({ cwd: h + '/repo/app/src' })), h + '/repo');
});

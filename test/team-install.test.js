'use strict';
// install.js and team/: roles become Claude Code sub-agents at <target>/.claude/agents/<name>.md, the guard and the model table
// go with the hooks. Same manifest rule as the guides: a repo's own agent with our name is never overwritten.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const T = require(path.join(ROOT, 'team', 'lib.js')); const G = require(path.join(ROOT, 'guides', 'lib.js'));
const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p)).replace(/\\/g, '/');
function world() {
  const home = tmp('agentiohome-'), dir = tmp('agentioteam-');
  const env = Object.assign({}, process.env, { HOME: home, USERPROFILE: home }); delete env.FLOW_HOOK; delete env.CLAUDE_PROJECT_DIR;
  return { dir, run: (...a) => cp.spawnSync(process.execPath, [path.join(ROOT, 'install.js'), ...a], { encoding: 'utf8', env }) };
}
const read = (f) => fs.readFileSync(f, 'utf8');
function snapshot(dir, rel, acc) {
  for (const e of fs.readdirSync(path.join(dir, rel || ''), { withFileTypes: true })) { const r = rel ? rel + '/' + e.name : e.name; if (e.isDirectory()) snapshot(dir, r, acc); else acc[r] = read(path.join(dir, r)); }
  return acc;
}
const roles = T.listRoles(); const withBlock = roles.filter((r) => G.tokens(r.text).length);

test('Repo mode: every role lands in .claude/agents/ with its project block filled from the repo config; guard and table land too', () => {
  const w = world(); fs.writeFileSync(w.dir + '/agentio.config.json', JSON.stringify({ commands: { test: 'make check' }, paths: { source: 'lib', docs: 'notes' }, urls: { testSite: 'https://test.example' } }));
  const r = w.run(w.dir); assert.equal(r.status, 0, r.stderr + r.stdout);
  for (const role of roles) { const t = read(w.dir + '/.claude/agents/' + role.name + '.md'); assert.ok(t.startsWith('---\nname: ' + role.name + '\n'), role.name); assert.doesNotMatch(t, /\{\{config\./, role.name); }
  assert.ok(withBlock.length >= 3, 'some roles have a project block');
  assert.ok(roles.some((x) => read(w.dir + '/.claude/agents/' + x.name + '.md').includes('https://test.example')));
  for (const f of ['hooks/independence.js', 'team/lib.js', 'team/models.json']) assert.ok(fs.existsSync(w.dir + '/.claude/' + f), f);
  assert.deepEqual(JSON.parse(read(w.dir + '/.claude/agentio-installed.json')).agents, roles.map((x) => x.name).sort());
  assert.match(r.stdout, /22 roles as agents/);
});
test('Home mode: tokens stay with the header line; --home twice is byte-identical; --check fails when an installed role is edited', () => {
  const w = world(); assert.equal(w.run('--home', w.dir).status, 0);
  for (const role of withBlock) { const t = read(w.dir + '/.claude/agents/' + role.name + '.md'); assert.match(t, /\{\{config\./); assert.equal(t.split('\n---\n')[1].split('\n')[0], G.HOME_HEADER.replace('guide', 'role'), role.name); }
  const before = snapshot(w.dir, '', {}); assert.equal(w.run('--home', w.dir).status, 0); assert.deepEqual(snapshot(w.dir, '', {}), before);
  assert.equal(w.run('--home', '--check', w.dir).status, 0);
  const f = w.dir + '/.claude/agents/tester.md'; fs.appendFileSync(f, '\nmy line\n');
  let r = w.run('--home', '--check', w.dir); assert.equal(r.status, 1); assert.match(r.stdout + r.stderr, /differs\s+\.claude\/agents\/tester\.md/);
  assert.equal(w.run('--home', w.dir).status, 0); fs.rmSync(f);
  r = w.run('--home', '--check', w.dir); assert.equal(r.status, 1); assert.match(r.stdout + r.stderr, /missing\s+\.claude\/agents\/tester\.md/);
  assert.equal(w.run('--home', w.dir).status, 0); fs.appendFileSync(w.dir + '/.claude/hooks/independence.js', '//x');
  r = w.run('--home', '--check', w.dir); assert.equal(r.status, 1); assert.match(r.stdout + r.stderr, /differs\s+\.claude\/hooks\/independence\.js/);
  assert.equal(w.run('--home', w.dir).status, 0); fs.writeFileSync(w.dir + '/.claude/team/extra.js', 'x');
  r = w.run('--home', '--check', w.dir); assert.equal(r.status, 1); assert.match(r.stdout + r.stderr, /extra\s+\.claude\/team\/extra\.js/);
});
test('A repo\'s own agent with the same name is kept, one line says so, the others install and the manifest leaves it out', () => {
  for (const mode of [[], ['--home']]) {
    const w = world(); fs.mkdirSync(w.dir + '/.claude/agents', { recursive: true }); fs.writeFileSync(w.dir + '/.claude/agents/tester.md', 'MY tester\n');
    const r = w.run(...mode, w.dir); assert.equal(r.status, 0, r.stderr);
    assert.equal(read(w.dir + '/.claude/agents/tester.md'), 'MY tester\n');
    assert.equal(r.stdout.split('\n').filter((l) => l === 'kept your own agent `tester`; our role was not installed').length, 1, r.stdout);
    assert.ok(fs.existsSync(w.dir + '/.claude/agents/cto.md'));
    assert.equal(JSON.parse(read(w.dir + '/.claude/agentio-installed.json')).agents.includes('tester'), false);
    if (mode.length) assert.equal(w.run('--home', '--check', w.dir).status, 0, 'a kept agent is not drift');
    assert.equal(read(w.dir + '/.claude/agents/tester.md'), 'MY tester\n', 'still kept');
  }
});
test('This repo\'s committed .claude/ holds the roles as agents (--home --check passes)', () => {
  const w = world(); const r = w.run('--home', '--check', ROOT); assert.equal(r.status, 0, r.stdout + r.stderr);
  for (const role of roles) assert.ok(fs.existsSync(ROOT + '/.claude/agents/' + role.name + '.md'), role.name);
});
test('The chat pack carries the model table, so a chat plan page falls back to it too', () => {
  const out = tmp('agentiochat-'); const w = world(); assert.equal(w.run('--chat', out).status, 0);
  const z = read(out + '/flow-chat.skill'); for (const n of ['flow-chat/team/lib.js', 'flow-chat/team/models.json']) assert.ok(z.includes(n), n);
});
test('Item 4: a repo\'s own file under another file name with one of our names (frontmatter name:) is kept, ours is not installed', () => {
  const guide = G.listGuides()[0].name;
  for (const mode of [[], ['--home']]) {
    const w = world(); fs.mkdirSync(w.dir + '/.claude/agents', { recursive: true }); fs.mkdirSync(w.dir + '/.claude/skills/my-guide', { recursive: true });
    fs.writeFileSync(w.dir + '/.claude/agents/my-tester.md', '---\nname: tester\ndescription: mine\n---\nMY tester\n');
    fs.writeFileSync(w.dir + '/.claude/skills/my-guide/SKILL.md', '---\nname: ' + guide + '\ndescription: mine\n---\nMY guide\n');
    const r = w.run(...mode, w.dir); assert.equal(r.status, 0, r.stderr);
    assert.equal(fs.existsSync(w.dir + '/.claude/agents/tester.md'), false, 'our tester is not installed beside theirs');
    assert.equal(fs.existsSync(w.dir + '/.claude/skills/' + guide), false, 'our guide is not installed beside theirs');
    assert.ok(r.stdout.split('\n').includes('kept your own agent `tester` (.claude/agents/my-tester.md has that name); our role was not installed'), r.stdout);
    assert.ok(r.stdout.split('\n').includes('kept your own skill `' + guide + '` (.claude/skills/my-guide/SKILL.md has that name); our guide was not installed'), r.stdout);
    const m = JSON.parse(read(w.dir + '/.claude/agentio-installed.json')); assert.equal(m.agents.includes('tester'), false); assert.equal(m.guides.includes(guide), false);
    if (mode.length) assert.equal(w.run('--home', '--check', w.dir).status, 0, 'a kept name is not drift');
  }
  // Installed first, then the user adds their own file with that name: our copy goes on the next install, theirs stays.
  const w = world(); assert.equal(w.run(w.dir).status, 0); assert.ok(fs.existsSync(w.dir + '/.claude/agents/tester.md'));
  fs.writeFileSync(w.dir + '/.claude/agents/my-tester.md', '---\nname: tester\n---\n'); assert.equal(w.run(w.dir).status, 0);
  assert.equal(fs.existsSync(w.dir + '/.claude/agents/tester.md'), false); assert.ok(fs.existsSync(w.dir + '/.claude/agents/my-tester.md'));
});

'use strict';
// install.js and team/: roles become Claude Code sub-agents at <target>/.claude/agents/<name>.md, the guard and the model table
// go with the hooks. Same manifest rule as the guides: a repo's own agent with our name is never overwritten.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const T = require(path.join(ROOT, 'team', 'lib.js')); const G = require(path.join(ROOT, 'guides', 'lib.js'));
// Every temp folder this file makes (kit copies) is removed when it ends, also when run directly with node --test.
const madeTmp = []; const mkTmp = fs.mkdtempSync; fs.mkdtempSync = (...a) => { const d = mkTmp.apply(fs, a); madeTmp.push(d); return d; };
test.after(() => { for (const d of madeTmp) ((d) => { try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (e) { process.stderr.write('# temp folder left (' + e.code + ', still in use on Windows): ' + d + '\n'); } })(d); });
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
  assert.match(r.stdout, /6 roles as agents/);
});
test('Home mode: tokens stay with the header line; --home twice is byte-identical; --check fails when an installed role is edited', () => {
  const w = world(); assert.equal(w.run('--home', w.dir).status, 0);
  for (const role of withBlock) { const t = read(w.dir + '/.claude/agents/' + role.name + '.md'); assert.match(t, /\{\{config\./); assert.equal(t.split('\n---\n')[1].split('\n')[0], G.HOME_HEADER.replace('guide', 'role'), role.name); }
  const before = snapshot(w.dir, '', {}); assert.equal(w.run('--home', w.dir).status, 0); assert.deepEqual(snapshot(w.dir, '', {}), before);
  assert.equal(w.run('--home', '--check', w.dir).status, 0);
  const f = w.dir + '/.claude/agents/builder.md'; fs.appendFileSync(f, '\nmy line\n');
  let r = w.run('--home', '--check', w.dir); assert.equal(r.status, 1); assert.match(r.stdout + r.stderr, /differs\s+\.claude\/agents\/builder\.md/);
  assert.equal(w.run('--home', w.dir).status, 0); fs.rmSync(f);
  r = w.run('--home', '--check', w.dir); assert.equal(r.status, 1); assert.match(r.stdout + r.stderr, /missing\s+\.claude\/agents\/builder\.md/);
  assert.equal(w.run('--home', w.dir).status, 0); fs.appendFileSync(w.dir + '/.claude/hooks/independence.js', '//x');
  r = w.run('--home', '--check', w.dir); assert.equal(r.status, 1); assert.match(r.stdout + r.stderr, /differs\s+\.claude\/hooks\/independence\.js/);
  assert.equal(w.run('--home', w.dir).status, 0); fs.writeFileSync(w.dir + '/.claude/team/extra.js', 'x');
  r = w.run('--home', '--check', w.dir); assert.equal(r.status, 1); assert.match(r.stdout + r.stderr, /extra\s+\.claude\/team\/extra\.js/);
});
test('A repo\'s own agent with the same name is kept, one line says so, the others install and the manifest leaves it out', () => {
  for (const mode of [[], ['--home']]) {
    const w = world(); fs.mkdirSync(w.dir + '/.claude/agents', { recursive: true }); fs.writeFileSync(w.dir + '/.claude/agents/builder.md', 'MY builder\n');
    const r = w.run(...mode, w.dir); assert.equal(r.status, 0, r.stderr);
    assert.equal(read(w.dir + '/.claude/agents/builder.md'), 'MY builder\n');
    assert.equal(r.stdout.split('\n').filter((l) => l === 'kept your own agent `builder`; our role was not installed').length, 1, r.stdout);
    assert.ok(fs.existsSync(w.dir + '/.claude/agents/researcher.md'));
    assert.equal(JSON.parse(read(w.dir + '/.claude/agentio-installed.json')).agents.includes('builder'), false);
    if (mode.length) assert.equal(w.run('--home', '--check', w.dir).status, 0, 'a kept agent is not drift');
    assert.equal(read(w.dir + '/.claude/agents/builder.md'), 'MY builder\n', 'still kept');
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
    fs.writeFileSync(w.dir + '/.claude/agents/my-builder.md', '---\nname: builder\ndescription: mine\n---\nMY builder\n');
    fs.writeFileSync(w.dir + '/.claude/skills/my-guide/SKILL.md', '---\nname: ' + guide + '\ndescription: mine\n---\nMY guide\n');
    const r = w.run(...mode, w.dir); assert.equal(r.status, 0, r.stderr);
    assert.equal(fs.existsSync(w.dir + '/.claude/agents/builder.md'), false, 'our builder is not installed beside theirs');
    assert.equal(fs.existsSync(w.dir + '/.claude/skills/' + guide), false, 'our guide is not installed beside theirs');
    assert.ok(r.stdout.split('\n').includes('kept your own agent `builder` (.claude/agents/my-builder.md has that name); our role was not installed'), r.stdout);
    assert.ok(r.stdout.split('\n').includes('kept your own skill `' + guide + '` (.claude/skills/my-guide/SKILL.md has that name); our guide was not installed'), r.stdout);
    const m = JSON.parse(read(w.dir + '/.claude/agentio-installed.json')); assert.equal(m.agents.includes('builder'), false); assert.equal(m.guides.includes(guide), false);
    if (mode.length) assert.equal(w.run('--home', '--check', w.dir).status, 0, 'a kept name is not drift');
  }
  // Installed first, then the user adds their own file with that name: our copy goes on the next install, theirs stays.
  const w = world(); assert.equal(w.run(w.dir).status, 0); assert.ok(fs.existsSync(w.dir + '/.claude/agents/builder.md'));
  fs.writeFileSync(w.dir + '/.claude/agents/my-builder.md', '---\nname: builder\n---\n'); assert.equal(w.run(w.dir).status, 0);
  assert.equal(fs.existsSync(w.dir + '/.claude/agents/builder.md'), false); assert.ok(fs.existsSync(w.dir + '/.claude/agents/my-builder.md'));
});

const OLD = ['backend-engineer', 'ceo', 'codebase-owner', 'cto', 'definition-checker', 'frontend-engineer', 'kit-keeper', 'knowledge-lead', 'miss-investigator',
  'orchestrator', 'product', 'project-manager', 'qa-explorer', 'quality-lead', 'research-auditor', 'researcher', 'staging-patrol', 'tester', 'token-keeper',
  'ui-ux-designer', 'user-advocate', 'ux-researcher'];
const sha = (s) => require('crypto').createHash('sha256').update(s).digest('hex');
/** A target as an older install left it: the 22 roles as our agents, in the manifest with the hash of each file as it was installed. */
function oldInstall(w, mode) {
  assert.equal(w.run(...mode, w.dir).status, 0); const mf = w.dir + '/.claude/agentio-installed.json'; const m = JSON.parse(read(mf));
  m.hashes = m.hashes || {};
  for (const n of OLD) if (!fs.existsSync(w.dir + '/.claude/agents/' + n + '.md')) { const body = '---\nname: ' + n + '\ndescription: old\n---\nold role\n'; fs.writeFileSync(w.dir + '/.claude/agents/' + n + '.md', body); m.hashes['agents/' + n + '.md'] = sha(body); }
  m.agents = OLD.slice(); fs.writeFileSync(mf, JSON.stringify(m, null, 2) + '\n');
}
test('Upgrade: the roles the kit no longer has are removed when the manifest says they are ours; the user\'s own agents stay; one line says so', () => {
  for (const mode of [[], ['--home']]) {
    const w = world(); oldInstall(w, mode);
    // The user's own: a file the manifest never listed, and one with an old role's name that the manifest does not list.
    fs.writeFileSync(w.dir + '/.claude/agents/my-helper.md', '---\nname: my-helper\n---\nmine\n');
    const m = JSON.parse(read(w.dir + '/.claude/agentio-installed.json')); m.agents = m.agents.filter((n) => n !== 'orchestrator');
    fs.writeFileSync(w.dir + '/.claude/agentio-installed.json', JSON.stringify(m)); fs.writeFileSync(w.dir + '/.claude/agents/orchestrator.md', '---\nname: orchestrator\n---\nMY orchestrator\n');
    const r = w.run(...mode, w.dir); assert.equal(r.status, 0, r.stderr);
    const gone = OLD.filter((n) => !roles.some((x) => x.name === n) && n !== 'orchestrator');
    assert.equal(gone.length, 16);
    for (const n of gone) assert.equal(fs.existsSync(w.dir + '/.claude/agents/' + n + '.md'), false, n + ' removed');
    assert.equal(read(w.dir + '/.claude/agents/orchestrator.md'), '---\nname: orchestrator\n---\nMY orchestrator\n', 'not in our manifest: the user\'s, kept');
    assert.ok(fs.existsSync(w.dir + '/.claude/agents/my-helper.md'));
    for (const x of roles) assert.ok(fs.existsSync(w.dir + '/.claude/agents/' + x.name + '.md'), x.name);
    const lines = r.stdout.split('\n').filter((l) => /^Removed \d+ of our roles the kit no longer has/.test(l));
    assert.deepEqual(lines, ['Removed 16 of our roles the kit no longer has: ' + gone.join(', ') + '.'], r.stdout);
    assert.deepEqual(JSON.parse(read(w.dir + '/.claude/agentio-installed.json')).agents, roles.map((x) => x.name).sort());
    const again = w.run(...mode, w.dir); assert.doesNotMatch(again.stdout, /^Removed/m, 'nothing left to remove');
    if (mode.length) assert.equal(w.run('--home', '--check', w.dir).status, 0, r.stdout);
  }
});
test('Upgrade: an obsolete guide of ours goes the same way; --check names an obsolete agent of ours that is still there', () => {
  const w = world(); assert.equal(w.run('--home', w.dir).status, 0); const mf = w.dir + '/.claude/agentio-installed.json';
  let m = JSON.parse(read(mf)); m.guides.push('old-guide'); m.agents.push('cto'); m.hashes['skills/old-guide/SKILL.md'] = sha('---\nname: old-guide\n---\n'); m.hashes['agents/cto.md'] = sha('---\nname: cto\n---\nold\n'); fs.writeFileSync(mf, JSON.stringify(m));
  fs.mkdirSync(w.dir + '/.claude/skills/old-guide', { recursive: true }); fs.writeFileSync(w.dir + '/.claude/skills/old-guide/SKILL.md', '---\nname: old-guide\n---\n');
  fs.writeFileSync(w.dir + '/.claude/agents/cto.md', '---\nname: cto\n---\nold\n');
  const c = w.run('--home', '--check', w.dir); assert.equal(c.status, 1);
  assert.match(c.stderr, /extra\s+\.claude\/agents\/cto\.md \(a role the kit no longer has\)/); assert.match(c.stderr, /extra\s+\.claude\/skills\/old-guide \(a guide the kit no longer has\)/);
  const r = w.run('--home', w.dir); assert.equal(r.status, 0);
  assert.equal(fs.existsSync(w.dir + '/.claude/skills/old-guide'), false); assert.equal(fs.existsSync(w.dir + '/.claude/agents/cto.md'), false);
  assert.match(r.stdout, /^Removed 1 of our guides the kit no longer has: old-guide\.$/m); assert.match(r.stdout, /^Removed 1 of our roles the kit no longer has: cto\.$/m);
  assert.equal(w.run('--home', '--check', w.dir).status, 0);
});

// ---- an obsolete file of ours that the user edited is kept, never deleted ----
/** A home install, then the manifest says we installed the old role `name` (with the hash of `body` when given) and the file holds `now`. */
function withOldRole(w, name, installed, now) {
  assert.equal(w.run('--home', w.dir).status, 0); const mf = w.dir + '/.claude/agentio-installed.json'; const m = JSON.parse(read(mf));
  m.agents.push(name); if (installed !== null) m.hashes['agents/' + name + '.md'] = sha(installed); fs.writeFileSync(mf, JSON.stringify(m, null, 2) + '\n');
  fs.writeFileSync(w.dir + '/.claude/agents/' + name + '.md', now);
}
const ORIGINAL = '---\nname: ux-researcher\ndescription: old\n---\nold role\n';
test('Upgrade: an obsolete role of ours the user edited moves to .claude/agentio-retired/ with its content intact; one line names it and why; --check passes and mentions it once', () => {
  const w = world(); const edited = ORIGINAL + '\n## Lessons\n\n- my own lesson\n'; withOldRole(w, 'ux-researcher', ORIGINAL, edited);
  const r = w.run('--home', w.dir); assert.equal(r.status, 0, r.stderr);
  assert.equal(fs.existsSync(w.dir + '/.claude/agents/ux-researcher.md'), false, 'Claude Code no longer loads it as an agent');
  assert.equal(read(w.dir + '/.claude/agentio-retired/ux-researcher.md'), edited, 'content intact');
  const lines = r.stdout.split('\n').filter((l) => /agentio-retired/.test(l)); assert.equal(lines.length, 1, r.stdout);
  assert.match(lines[0], /ux-researcher/); assert.match(lines[0], /changed since the kit installed it/); assert.doesNotMatch(r.stdout, /^Removed \d+ of our roles/m);
  assert.ok(!JSON.parse(read(w.dir + '/.claude/agentio-installed.json')).agents.includes('ux-researcher'));
  const c = w.run('--home', '--check', w.dir); assert.equal(c.status, 0, c.stderr + c.stdout);
  assert.equal((c.stdout.match(/agentio-retired/g) || []).length, 1, 'mentioned once'); assert.match(c.stdout, /ux-researcher\.md/);
});
test('Upgrade: an unedited obsolete role is removed; one with no recorded hash (installed before hashes) is kept as possibly edited', () => {
  let w = world(); withOldRole(w, 'ux-researcher', ORIGINAL, ORIGINAL);
  let r = w.run('--home', w.dir); assert.equal(r.status, 0, r.stderr);
  assert.equal(fs.existsSync(w.dir + '/.claude/agents/ux-researcher.md'), false); assert.equal(fs.existsSync(w.dir + '/.claude/agentio-retired'), false, 'nothing retired');
  assert.match(r.stdout, /^Removed 1 of our roles the kit no longer has: ux-researcher\.$/m);
  w = world(); withOldRole(w, 'ux-researcher', null, ORIGINAL);
  r = w.run('--home', w.dir); assert.equal(r.status, 0, r.stderr);
  assert.equal(read(w.dir + '/.claude/agentio-retired/ux-researcher.md'), ORIGINAL); assert.match(r.stdout, /no record of what the kit installed/);
});
test('Upgrade: the user\'s own file stays where it is (not in the manifest); an obsolete guide of ours is retired when any file of it changed or was added', () => {
  const w = world(); withOldRole(w, 'ux-researcher', ORIGINAL, ORIGINAL + 'edit\n');
  fs.writeFileSync(w.dir + '/.claude/agents/my-helper.md', '---\nname: my-helper\n---\nmine\n');
  const mf = w.dir + '/.claude/agentio-installed.json'; const m = JSON.parse(read(mf)); m.guides.push('old-guide'); m.hashes['skills/old-guide/SKILL.md'] = sha('---\nname: old-guide\n---\n'); fs.writeFileSync(mf, JSON.stringify(m));
  fs.mkdirSync(w.dir + '/.claude/skills/old-guide', { recursive: true }); fs.writeFileSync(w.dir + '/.claude/skills/old-guide/SKILL.md', '---\nname: old-guide\n---\n'); fs.writeFileSync(w.dir + '/.claude/skills/old-guide/notes.md', 'my notes\n');
  const r = w.run('--home', w.dir); assert.equal(r.status, 0, r.stderr);
  assert.equal(read(w.dir + '/.claude/agents/my-helper.md'), '---\nname: my-helper\n---\nmine\n');
  assert.equal(fs.existsSync(w.dir + '/.claude/skills/old-guide'), false); assert.equal(read(w.dir + '/.claude/agentio-retired/old-guide/notes.md'), 'my notes\n');
  assert.match(r.stdout, /old guide `old-guide`/); assert.equal(w.run('--home', '--check', w.dir).status, 0);
});
test('Upgrade: a second run after a retirement is byte-identical and prints no retirement line', () => {
  const w = world(); withOldRole(w, 'ux-researcher', ORIGINAL, ORIGINAL + 'edit\n'); assert.equal(w.run('--home', w.dir).status, 0);
  const before = snapshot(w.dir, '', {}); const again = w.run('--home', w.dir); assert.equal(again.status, 0);
  assert.deepEqual(snapshot(w.dir, '', {}), before); assert.doesNotMatch(again.stdout, /agentio-retired|^Removed/m);
  const m = JSON.parse(read(w.dir + '/.claude/agentio-installed.json')); assert.ok(m.hashes['agents/builder.md'], 'the manifest holds a hash per installed file');
});

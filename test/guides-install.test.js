'use strict';
// install.js and guides: guides become skills at <target>/.claude/skills/<guide>/. A repo gets them rendered with its own config;
// a home gets them with the {{config.…}} tokens left in (projects differ) plus one line saying where the values come from.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const G = require(path.join(ROOT, 'guides', 'lib.js'));
// Every temp folder this file makes (kit copies) is removed when it ends, also when run directly with node --test.
const madeTmp = []; const mkTmp = fs.mkdtempSync; fs.mkdtempSync = (...a) => { const d = mkTmp.apply(fs, a); madeTmp.push(d); return d; };
test.after(() => { for (const d of madeTmp) ((d) => { try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (e) { process.stderr.write('# temp folder left (' + e.code + ', still in use on Windows): ' + d + '\n'); } })(d); });
const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p)).replace(/\\/g, '/');
function world() {
  const home = tmp('agentiohome-'), dir = tmp('agentioguides-');
  const env = Object.assign({}, process.env, { HOME: home, USERPROFILE: home }); delete env.FLOW_HOOK; delete env.CLAUDE_PROJECT_DIR;
  return { home, dir, run: (...a) => cp.spawnSync(process.execPath, [path.join(ROOT, 'install.js'), ...a], { encoding: 'utf8', env }) };
}
const read = (f) => fs.readFileSync(f, 'utf8');
function snapshot(dir, rel, acc) {
  for (const e of fs.readdirSync(path.join(dir, rel || ''), { withFileTypes: true })) {
    const r = rel ? rel + '/' + e.name : e.name;
    if (e.isDirectory()) snapshot(dir, r, acc); else acc[r] = read(path.join(dir, r));
  }
  return acc;
}
const CONFIG = { commands: { test: 'make check', typecheck: null, lint: 'eslint .', testFile: null }, paths: { source: 'lib', tests: 'spec' }, branches: { main: 'trunk', develop: 'next' }, language: 'French', tracker: null, contextBudget: { alwaysLoadedChars: 5000 } };
const guides = G.listGuides();

test('Repo mode: every guide is installed as a skill and its tokens are rendered with that repo\'s config', () => {
  const w = world(); fs.writeFileSync(w.dir + '/agentio.config.json', JSON.stringify(CONFIG));
  const r = w.run(w.dir); assert.equal(r.status, 0, r.stderr + r.stdout);
  for (const g of guides) assert.ok(fs.existsSync(w.dir + '/.claude/skills/' + g.name + '/SKILL.md'), g.name);
  const testing = read(w.dir + '/.claude/skills/testing/SKILL.md'); const git = read(w.dir + '/.claude/skills/git/SKILL.md');
  assert.ok(testing.includes('make check')); assert.ok(git.includes('trunk') && git.includes('next'));
  assert.ok(testing.includes('(not set in agentio.config.json: commands.typecheck)'), 'a null value says so');
  for (const g of guides) { const t = read(w.dir + '/.claude/skills/' + g.name + '/SKILL.md'); assert.doesNotMatch(t, /\{\{config\./, g.name); assert.ok(t.startsWith('---\nname: ' + g.name + '\n'), g.name + ': frontmatter stays first'); assert.doesNotMatch(t, /current project's `agentio\.config\.json`/, 'no home header in a repo'); }
  const budget = read(w.dir + '/.claude/skills/claude-md/SKILL.md'); assert.ok(budget.includes('5000'));
});
test('Repo mode: a config that lacks a known key renders "not set" for it; a repo without a config gets the example created first', () => {
  const w = world(); const c = JSON.parse(JSON.stringify(CONFIG)); delete c.paths; fs.writeFileSync(w.dir + '/agentio.config.json', JSON.stringify(c));
  assert.equal(w.run(w.dir).status, 0);
  assert.ok(read(w.dir + '/.claude/skills/structure/SKILL.md').includes('(not set in agentio.config.json: paths.source)'));
  const v = world(); assert.equal(v.run(v.dir).status, 0);
  assert.ok(read(v.dir + '/.claude/skills/testing/SKILL.md').includes(JSON.parse(read(v.dir + '/agentio.config.json')).commands.test));
});
test('Repo mode with a config that is not valid JSON stops with nothing changed, guides included', () => {
  const w = world(); fs.writeFileSync(w.dir + '/agentio.config.json', '{ broken');
  const r = w.run(w.dir); assert.equal(r.status, 1, r.stdout); assert.match(r.stderr, /not valid JSON/);
  assert.equal(fs.existsSync(w.dir + '/.claude'), false, 'nothing copied');
});
test('Home mode: tokens stay, one header line sits right after the frontmatter, support files are copied; --home twice is byte-identical', () => {
  const w = world(); let r = w.run('--home', w.dir); assert.equal(r.status, 0, r.stderr + r.stdout);
  for (const g of guides) {
    const t = read(w.dir + '/.claude/skills/' + g.name + '/SKILL.md'); const src = read(g.file);
    assert.ok(t.startsWith('---\nname: ' + g.name + '\n'), g.name + ': frontmatter first');
    const body = t.split('\n---\n')[1]; assert.ok(body.startsWith(G.HOME_HEADER + '\n'), g.name + ': header after the frontmatter');
    assert.equal(t, G.homeCopy(src), g.name); assert.equal(t.split(G.HOME_HEADER).length, 2, 'once');
    for (const f of G.guideFiles(g)) if (f !== 'SKILL.md') assert.equal(read(w.dir + '/.claude/skills/' + g.name + '/' + f), read(path.join(g.dir, f)), g.name + '/' + f);
  }
  assert.match(read(w.dir + '/.claude/skills/git/SKILL.md'), /\{\{config\.branches\.develop\}\}/);
  assert.ok(G.HOME_HEADER.includes('{{config.') && G.HOME_HEADER.includes('agentio.config.json'));
  const before = snapshot(w.dir, '', {}); r = w.run('--home', w.dir); assert.equal(r.status, 0); assert.deepEqual(snapshot(w.dir, '', {}), before);
  assert.equal(w.run('--home', '--cloud', w.dir).status, 0, 'a cloud home gets them too'); assert.ok(read(w.dir + '/.claude/skills/git/SKILL.md').includes(G.HOME_HEADER));
});
test('--home --check covers the guides: it passes, then fails with the file named when a guide copy is edited, deleted or added to', () => {
  const w = world(); assert.equal(w.run('--home', w.dir).status, 0);
  assert.equal(w.run('--home', '--check', w.dir).status, 0);
  const f = w.dir + '/.claude/skills/testing/SKILL.md'; const orig = read(f);
  fs.appendFileSync(f, '\nmy own line\n');
  let r = w.run('--home', '--check', w.dir); assert.equal(r.status, 1); assert.match(r.stdout + r.stderr, /differs\s+\.claude\/skills\/testing\/SKILL\.md/);
  assert.equal(w.run('--home', w.dir).status, 0); assert.equal(read(f), orig, 'reinstall restores it');
  fs.rmSync(w.dir + '/.claude/skills/git', { recursive: true });
  r = w.run('--home', '--check', w.dir); assert.equal(r.status, 1); assert.match(r.stdout + r.stderr, /missing\s+\.claude\/skills\/git\/SKILL\.md/);
  assert.equal(w.run('--home', w.dir).status, 0);
  fs.writeFileSync(w.dir + '/.claude/skills/testing/extra.md', 'x');
  r = w.run('--home', '--check', w.dir); assert.equal(r.status, 1); assert.match(r.stdout + r.stderr, /extra\s+\.claude\/skills\/testing\/extra\.md/);
  assert.equal(w.run('--home', '--check', w.dir.replace(/.$/, 'x')).status, 1, 'a folder that is not there is refused');
});
test('--remove keeps the installed guide files (its meaning is unchanged); the user\'s own skills beside the guides are left alone', () => {
  const w = world(); fs.mkdirSync(w.dir + '/.claude/skills/mine', { recursive: true }); fs.writeFileSync(w.dir + '/.claude/skills/mine/SKILL.md', 'mine');
  assert.equal(w.run(w.dir).status, 0); assert.equal(w.run('--remove', w.dir).status, 0);
  assert.ok(fs.existsSync(w.dir + '/.claude/skills/testing/SKILL.md')); assert.equal(read(w.dir + '/.claude/skills/mine/SKILL.md'), 'mine');
  const h = world(); fs.mkdirSync(h.dir + '/.claude/skills/mine', { recursive: true }); fs.writeFileSync(h.dir + '/.claude/skills/mine/SKILL.md', 'mine');
  assert.equal(h.run('--home', h.dir).status, 0); assert.equal(h.run('--home', '--check', h.dir).status, 0, 'a skill that is not a guide is not "extra"');
});
test('This repo\'s committed .claude/ holds the guides (--home --check passes)', () => {
  const w = world(); const r = w.run('--home', '--check', ROOT); assert.equal(r.status, 0, r.stdout + r.stderr);
  for (const g of guides) assert.ok(fs.existsSync(ROOT + '/.claude/skills/' + g.name + '/SKILL.md'), g.name);
});
test('Guide .md files are not protected kit files; guides/lib.js is, like install.js', () => {
  const guard = read(path.join(ROOT, 'workflow', 'hooks', 'flow-guard.js'));
  const m = /const KIT_SOURCE = (\/.*\/);/.exec(guard); assert.ok(m, 'KIT_SOURCE found'); const re = eval(m[1]);
  assert.ok(re.test('guides/lib.js')); assert.ok(re.test('install.js'));
  for (const f of ['guides/testing/SKILL.md', 'guides/INDEX.md', 'guides/README.md', 'guides/research/SKILL.md']) assert.equal(re.test(f), false, f);
});

const MARK = '.claude/agentio-installed.json';
test('A repo\'s own skill with the same name is kept (not overwritten), one line says so, and our guides still install', () => {
  for (const mode of [[], ['--home']]) {
    const w = world(); fs.mkdirSync(w.dir + '/.claude/skills/testing', { recursive: true }); fs.writeFileSync(w.dir + '/.claude/skills/testing/SKILL.md', 'MY OWN testing skill\n');
    fs.writeFileSync(w.dir + '/.claude/skills/testing/notes.md', 'mine too');
    const r = w.run(...mode, w.dir); assert.equal(r.status, 0, r.stderr + r.stdout);
    assert.equal(read(w.dir + '/.claude/skills/testing/SKILL.md'), 'MY OWN testing skill\n', 'untouched');
    assert.equal(read(w.dir + '/.claude/skills/testing/notes.md'), 'mine too');
    assert.ok(r.stdout.split('\n').includes('kept your own skill `testing`; our guide was not installed'), r.stdout);
    assert.equal(r.stdout.split('\n').filter((l) => /^kept your own skill/.test(l)).length, 1, 'one line, only for that guide');
    assert.ok(fs.existsSync(w.dir + '/.claude/skills/git/SKILL.md'), 'the others are installed');
    assert.equal(r.stdout.includes('kept your own skill `git`'), false);
    assert.equal(JSON.parse(read(w.dir + '/' + MARK)).guides.includes('testing'), false, 'not recorded as ours');
    const again = w.run(...mode, w.dir); assert.equal(again.status, 0); assert.equal(read(w.dir + '/.claude/skills/testing/SKILL.md'), 'MY OWN testing skill\n', 'still kept the second time');
  }
});
test('Our own earlier copy is updated as before, and a copy that matches what we would write is adopted', () => {
  const w = world(); assert.equal(w.run('--home', w.dir).status, 0);
  assert.ok(JSON.parse(read(w.dir + '/' + MARK)).guides.includes('testing'), 'recorded as ours');
  const f = w.dir + '/.claude/skills/testing/SKILL.md'; const orig = read(f);
  fs.writeFileSync(f, 'an older version of our guide'); const r = w.run('--home', w.dir); assert.equal(r.status, 0);
  assert.equal(read(f), orig, 'ours is updated'); assert.doesNotMatch(r.stdout, /kept your own/);
  // no manifest yet (installed by an older installer) but identical content: adopted, not kept
  fs.rmSync(w.dir + '/' + MARK); const r2 = w.run('--home', w.dir); assert.equal(r2.status, 0); assert.doesNotMatch(r2.stdout, /kept your own/);
  assert.ok(JSON.parse(read(w.dir + '/' + MARK)).guides.includes('testing'));
});
test('--home twice stays byte-identical with the manifest, also when a guide was skipped', () => {
  const w = world(); fs.mkdirSync(w.dir + '/.claude/skills/git', { recursive: true }); fs.writeFileSync(w.dir + '/.claude/skills/git/SKILL.md', 'mine');
  assert.equal(w.run('--home', w.dir).status, 0); const before = snapshot(w.dir, '', {});
  assert.equal(w.run('--home', w.dir).status, 0); assert.deepEqual(snapshot(w.dir, '', {}), before);
});
test('--home --check passes when a guide was skipped because the repo has its own skill, says so, and still catches real drift', () => {
  const w = world(); fs.mkdirSync(w.dir + '/.claude/skills/testing', { recursive: true }); fs.writeFileSync(w.dir + '/.claude/skills/testing/SKILL.md', 'mine');
  assert.equal(w.run('--home', w.dir).status, 0);
  let r = w.run('--home', '--check', w.dir); assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /kept your own skill `testing`/);
  fs.appendFileSync(w.dir + '/.claude/skills/git/SKILL.md', 'x');
  r = w.run('--home', '--check', w.dir); assert.equal(r.status, 1); assert.match(r.stdout + r.stderr, /differs\s+\.claude\/skills\/git\/SKILL\.md/);
  assert.doesNotMatch(r.stdout + r.stderr, /skills\/testing/, 'the foreign skill is not reported as drift');
});
test('A guide may not use a name the kit already uses: flow, flow-chat, or any folder under workflow/skills; lib --check and the installer refuse', () => {
  const kit = (name) => { const k = tmp('agentiokit-'); for (const f of ['install.js', 'agentio.config.example.json']) fs.copyFileSync(path.join(ROOT, f), path.join(k, f)); fs.cpSync(path.join(ROOT, 'workflow'), path.join(k, 'workflow'), { recursive: true }); fs.cpSync(path.join(ROOT, 'guides'), path.join(k, 'guides'), { recursive: true }); for (const d of ['team', 'guards', 'scripts']) fs.cpSync(path.join(ROOT, d), path.join(k, d), { recursive: true });
    fs.mkdirSync(k + '/guides/' + name); fs.writeFileSync(k + '/guides/' + name + '/SKILL.md', '---\nname: ' + name + '\ndescription: Use when testing that a reserved name is refused by the checks.\napplies: any task\n---\n# x\n'); return k; };
  fs.mkdirSync(path.join(ROOT, 'workflow', 'skills'), { recursive: true });
  const reserved = ['flow', 'flow-chat'].concat(fs.readdirSync(path.join(ROOT, 'workflow', 'skills')));
  for (const n of new Set(reserved)) {
    const k = kit(n); const c = cp.spawnSync(process.execPath, [k + '/guides/lib.js', '--check'], { encoding: 'utf8' });
    assert.equal(c.status, 1, n + ' ' + c.stdout); assert.match(c.stdout + c.stderr, new RegExp(n + '.*kit'));
    const target = tmp('agentiotarget-'); const env = Object.assign({}, process.env, { HOME: target, USERPROFILE: target });
    const i = cp.spawnSync(process.execPath, [k + '/install.js', '--home', target], { encoding: 'utf8', env });
    assert.equal(i.status, 1, n + ' ' + i.stdout); assert.match(i.stderr, /kit/); assert.equal(fs.existsSync(target + '/.claude'), false, 'nothing copied');
  }
  assert.equal(G.checkIndex().ok, true);
});

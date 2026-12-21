'use strict';
const TMP = require('./tmp.js');
// T7: what node install.js does with vendor/. Default: only the skills the flow calls, inside the flow skill's folder (the layout
// the flow's text relies on). Everything else is opt-in through "vendor": [...] in agentio.config.json, installed as a skill in
// .claude/skills/<name>/ because each one adds an always-loaded description. A skill of the user's with the same name is kept.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const V = require(path.join(ROOT, 'src', 'scripts', 'vendor.js'));
const tmp = (p) => TMP.make(p).replace(/\\/g, '/');
function world() {
  const home = tmp('agentiohome-'), repo = tmp('agentiorepo-');
  const env = Object.assign({}, process.env, { HOME: home, USERPROFILE: home }); delete env.FLOW_HOOK; delete env.CLAUDE_PROJECT_DIR;
  const node = (script, ...a) => cp.spawnSync(process.execPath, [path.join(ROOT, script), ...a], { encoding: 'utf8', env });
  return { home, repo, env, run: (...a) => node('install.js', ...a) };
}
const read = (f) => fs.readFileSync(f, 'utf8'); const json = (f) => JSON.parse(read(f));
const config = (w, c) => fs.writeFileSync(w.repo + '/agentio.config.json', JSON.stringify(Object.assign(json(path.join(ROOT, 'agentio.config.example.json')), c), null, 2));
const skillsOf = (repo) => fs.readdirSync(repo + '/.claude/skills').sort();
const all = V.loadSources(ROOT).skills; const vendored = all.filter((s) => s.status === 'vendored');
const files = (d, rel, acc) => { acc = acc || []; for (const e of fs.readdirSync(path.join(d, rel || ''), { withFileTypes: true })) { const r = rel ? rel + '/' + e.name : e.name; if (e.isDirectory()) files(d, r, acc); else acc.push(r); } return acc; };

test('Default install: no vendored skill is installed (the flow skill calls none), and the example config says how to opt in', () => {
  const w = world(); const r = w.run(w.repo); assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.equal(fs.existsSync(w.repo + '/.claude/skills/flow/vendor'), false, 'the flow skill carries no vendored skills');
  for (const s of vendored) assert.equal(fs.existsSync(w.repo + '/.claude/skills/' + s.name), false, s.name);
  assert.match(read(w.repo + '/agentio.config.json'), /"vendor": \[\]/, 'the example config says how to opt in');
  assert.deepEqual(json(w.repo + '/.claude/agentio-installed.json').vendor, []);
});
test('Default install: the always-loaded text stays inside the example config\'s budget, and the kit\'s own skills are the only non-guide folders', () => {
  const w = world(); assert.equal(w.run(w.repo).status, 0);
  const m = require(path.join(ROOT, 'src', 'scripts', 'install', 'check.js')).measure(w.repo);
  assert.ok(m.total <= JSON.parse(read(path.join(ROOT, 'agentio.config.example.json'))).contextBudget.alwaysLoadedTotalChars, 'default total ' + m.total);
  const a = skillsOf(w.repo); const guides = fs.readdirSync(path.join(ROOT, 'src', 'guides'), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
  assert.deepEqual(a.filter((n) => !guides.includes(n)).sort(), ['evals', 'factory', 'flow', 'weekly-check'], 'no other skill folder than the kit\'s own');
});

test('Opt-in: "vendor": [...] installs each named skill as .claude/skills/<name>/ exactly as vendored, with its license; a second run changes nothing', () => {
  const w = world(); config(w, { vendor: ['apple-design', 'task-observer', 'neon'] });
  const r = w.run(w.repo); assert.equal(r.status, 0, r.stderr + r.stdout);
  for (const n of ['apple-design', 'task-observer', 'neon']) {
    const s = vendored.find((x) => x.name === n); const src = path.join(ROOT, 'src', 'vendor', s.owner, n); const dst = w.repo + '/.claude/skills/' + n;
    for (const f of files(src)) assert.ok(read(path.join(src, f)) === read(path.join(dst, f)), n + '/' + f);
    assert.ok(fs.existsSync(dst + '/LICENSE'), n + ' ships its license'); assert.equal(read(dst + '/SKILL.md'), read(src + '/SKILL.md'));
    assert.equal(read(dst + '/SOURCE.md'), read(path.join(ROOT, 'src', 'vendor', s.owner, 'SOURCE.md')), n + ': its SOURCE.md (commit, license, copyright) travels with it');
    assert.match(read(dst + '/SOURCE.md'), new RegExp('commit: [0-9a-f]{40}[\\s\\S]*license: ' + s.license + '[\\s\\S]*copyright: '));
  }
  assert.deepEqual(json(w.repo + '/.claude/agentio-installed.json').vendor, ['apple-design', 'neon', 'task-observer']);
  const before = JSON.stringify(files(w.repo + '/.claude').map((f) => [f, read(w.repo + '/.claude/' + f)]));
  assert.equal(w.run(w.repo).status, 0); assert.equal(JSON.stringify(files(w.repo + '/.claude').map((f) => [f, read(w.repo + '/.claude/' + f)])), before);
  assert.match(w.run(w.repo).stdout, /vendored skills?/i);
});
test('Messages: an unknown name lists the valid ones, a link-only one shows upstream and the clone command, a name taken out says it is no longer in the list', () => {
  const w = world(); config(w, { vendor: ['nope'] }); let r = w.run(w.repo); assert.equal(r.status, 1);
  assert.ok(r.stderr.includes('"vendor" names `nope`, which is not in vendor/sources.json. Valid names: ' + vendored.map((s) => s.name).sort().join(', ')), r.stderr);
  assert.ok(!r.stderr.includes('impeccable, '), 'a link-only skill is not a valid name');
  const l = world(); config(l, { vendor: ['impeccable'] }); r = l.run(l.repo); assert.equal(r.status, 1);
  const s = all.find((x) => x.name === 'impeccable'); assert.ok(r.stderr.includes('which is link-only') && r.stderr.includes(s.upstream) && r.stderr.includes(V.installCommand(s)) && r.stderr.includes('Apache-2.0') && r.stderr.includes(s.reason), r.stderr);
  const g = world(); config(g, { vendor: ['task-observer', 'neon'] }); assert.equal(g.run(g.repo).status, 0); config(g, { vendor: ['task-observer'] }); r = g.run(g.repo); assert.equal(r.status, 0);
  assert.ok(r.stdout.split('\n').includes('removed neon: no longer in this project\'s vendor list'), r.stdout); assert.doesNotMatch(r.stdout, /the kit no longer has/);
  assert.equal(fs.existsSync(g.repo + '/.claude/skills/neon'), false);
});
test('Installing: a target over its always-loaded budget gets the one-line warning at the end of a normal install; under budget there is none', () => {
  const w = world(); assert.equal(w.run(w.repo).status, 0);
  const small = Object.assign({}, json(path.join(ROOT, 'agentio.config.example.json')).contextBudget, { alwaysLoadedTotalChars: 100 }); config(w, { contextBudget: small });
  const r = w.run(w.repo); assert.equal(r.status, 0, r.stderr); const lines = r.stdout.trim().split('\n');
  assert.match(lines[lines.length - 1], /^Warning: always-loaded text is over its budget: \d+ of 100 characters/); assert.equal(lines.filter((l) => /^Warning/.test(l)).length, 1);
  const ok = world(); const o = ok.run(ok.repo); assert.equal(o.status, 0); assert.doesNotMatch(o.stdout, /Warning/);
});
test('Opt-in names are checked before anything is written: an unknown name, a link-only one, a non-list or a clash stops the install with nothing changed', () => {
  const link = all.find((s) => s.name === 'impeccable' && s.status === 'link-only');
  const cases = [[['no-such-skill'], /no-such-skill.*vendor\/sources\.json/s], [[link.name], /link-only.*https:\/\/github\.com\/pbakaus\/impeccable\/tree\/.*git clone https:\/\/github\.com\/pbakaus\/impeccable\.git.*vendor\/LINKS\.md/s], ['grill-me', /"vendor" must be a list/], [['grill-me', 'grill-me'], /twice/], [[7], /"vendor" must be a list/]];
  for (const [v, re] of cases) {
    const w = world(); config(w, { vendor: v }); const r = w.run(w.repo); assert.equal(r.status, 1, JSON.stringify(v) + r.stdout); assert.match(r.stderr, re, JSON.stringify(v)); assert.match(r.stderr, /Nothing was changed/);
    assert.equal(fs.existsSync(w.repo + '/.claude'), false, JSON.stringify(v) + ': nothing was written');
  }
});
test('Never overwritten: a skill of the user\'s own with a vendored name is kept as it is, with a notice, in a folder of that name or under another folder name', () => {
  const w = world(); fs.mkdirSync(w.repo + '/.claude/skills/task-observer', { recursive: true }); fs.writeFileSync(w.repo + '/.claude/skills/task-observer/SKILL.md', '---\nname: task-observer\ndescription: mine\n---\nmy own text\n');
  fs.mkdirSync(w.repo + '/.claude/skills/my-neon', { recursive: true }); fs.writeFileSync(w.repo + '/.claude/skills/my-neon/SKILL.md', '---\nname: neon\ndescription: also mine\n---\nmine too\n');
  config(w, { vendor: ['task-observer', 'neon', 'tdd'] }); const r = w.run(w.repo); assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /kept your own skill `task-observer`.*our vendored skill was not installed/); assert.match(r.stdout, /kept your own skill `neon`.*my-neon/);
  assert.equal(read(w.repo + '/.claude/skills/task-observer/SKILL.md').includes('my own text'), true); assert.equal(fs.existsSync(w.repo + '/.claude/skills/task-observer/LICENSE'), false, 'nothing of ours was written into their folder');
  assert.equal(fs.existsSync(w.repo + '/.claude/skills/neon'), false); assert.ok(fs.existsSync(w.repo + '/.claude/skills/tdd/SKILL.md'), 'the rest still install');
  assert.deepEqual(json(w.repo + '/.claude/agentio-installed.json').vendor, ['tdd']);
  assert.equal(w.run(w.repo).status, 0); assert.equal(read(w.repo + '/.claude/skills/task-observer/SKILL.md').includes('my own text'), true, 'a second run keeps it too');
});
test('Taking a name out of "vendor" removes our unedited copy; one the user edited moves to .claude/agentio-retired/ instead of being deleted', () => {
  const w = world(); config(w, { vendor: ['task-observer', 'apple-design'] }); assert.equal(w.run(w.repo).status, 0);
  fs.appendFileSync(w.repo + '/.claude/skills/apple-design/SKILL.md', '\nmy note\n');
  config(w, { vendor: [] }); const r = w.run(w.repo); assert.equal(r.status, 0, r.stderr);
  assert.equal(fs.existsSync(w.repo + '/.claude/skills/task-observer'), false); assert.equal(fs.existsSync(w.repo + '/.claude/skills/apple-design'), false);
  assert.ok(read(w.repo + '/.claude/agentio-retired/apple-design/SKILL.md').includes('my note')); assert.match(r.stdout, /apple-design/);
});
test('A user\'s own skill that never was ours is not touched when the "vendor" list changes', () => {
  const w = world(); fs.mkdirSync(w.repo + '/.claude/skills/mine', { recursive: true }); fs.writeFileSync(w.repo + '/.claude/skills/mine/SKILL.md', '---\nname: mine\ndescription: m\n---\n');
  config(w, { vendor: ['grill-me'] }); assert.equal(w.run(w.repo).status, 0); config(w, { vendor: [] }); assert.equal(w.run(w.repo).status, 0);
  assert.ok(fs.existsSync(w.repo + '/.claude/skills/mine/SKILL.md'));
});

test('--check is aware of vendored skills: clean after install, then missing, differs, extra and "not installed" are named', () => {
  const w = world(); config(w, { vendor: ['grill-me', 'emil-design-eng'] }); assert.equal(w.run(w.repo).status, 0);
  let r = w.run('--check', w.repo); assert.equal(r.status, 0, r.stderr + r.stdout);
  fs.appendFileSync(w.repo + '/.claude/skills/grill-me/SKILL.md', 'x'); r = w.run('--check', w.repo); assert.equal(r.status, 1); assert.match(r.stderr, /differs\s+\.claude\/skills\/grill-me\/SKILL\.md/);
  assert.equal(w.run(w.repo).status, 0); fs.rmSync(w.repo + '/.claude/skills/emil-design-eng/LICENSE'); r = w.run('--check', w.repo); assert.match(r.stderr, /missing\s+\.claude\/skills\/emil-design-eng\/LICENSE/);
  assert.equal(w.run(w.repo).status, 0); fs.writeFileSync(w.repo + '/.claude/skills/emil-design-eng/stray.md', 'x'); r = w.run('--check', w.repo); assert.match(r.stderr, /extra\s+\.claude\/skills\/emil-design-eng\/stray\.md/);
  assert.equal(w.run(w.repo).status, 0); config(w, { vendor: ['grill-me', 'emil-design-eng', 'tdd'] }); r = w.run('--check', w.repo); assert.equal(r.status, 1); assert.match(r.stderr, /missing\s+\.claude\/skills\/tdd\/SKILL\.md/, 'opted in but not installed');
  config(w, { vendor: ['grill-me'] }); r = w.run('--check', w.repo); assert.equal(r.status, 1); assert.match(r.stderr, /extra\s+\.claude\/skills\/emil-design-eng/, 'installed but no longer opted in');
});
test('--check covers the LICENSE and SOURCE.md installed next to the skills, in an opt-in skill', () => {
  const w = world(); config(w, { vendor: ['task-observer'] }); assert.equal(w.run(w.repo).status, 0); assert.equal(w.run('--check', w.repo).status, 0);
  for (const f of ['skills/task-observer/SOURCE.md', 'skills/task-observer/LICENSE']) {
    const p = w.repo + '/.claude/' + f; const was = read(p); fs.rmSync(p); assert.match(w.run('--check', w.repo).stderr, new RegExp('missing\\s+\\.claude/' + f.replace(/\./g, '\\.')), f);
    fs.writeFileSync(p, was + 'x'); assert.match(w.run('--check', w.repo).stderr, new RegExp('differs\\s+\\.claude/' + f.replace(/\./g, '\\.')), f); assert.equal(w.run(w.repo).status, 0); assert.equal(read(p), was, 'a reinstall repairs it');
  }
});
test('A home installs opted-in vendored skills the same way', () => {
  const w = world(); config(w, { vendor: ['prototype'] }); const r = w.run('--home', w.repo); assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.ok(fs.existsSync(w.repo + '/.claude/skills/prototype/SKILL.md')); assert.equal(w.run('--home', '--check', w.repo).status, 0);
});

test('The kit\'s own config opts into update-design-log only (owner, 21 Dec: design logs land in this repo until another is added)', () => {
  const cfg = json(path.join(ROOT, 'agentio.config.json')); assert.deepEqual(cfg.vendor, ['update-design-log']);
});

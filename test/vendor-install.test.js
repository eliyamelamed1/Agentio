'use strict';
const TMP = require('./tmp.js');
// T7: what node install.js does with vendor/. Default: only the skills the flow calls, inside the flow skill's folder (the layout
// the flow's text relies on). Everything else is opt-in through "vendor": [...] in agentio.config.json, installed as a skill in
// .claude/skills/<name>/ because each one adds an always-loaded description. A skill of the user's with the same name is kept.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const V = require(path.join(ROOT, 'scripts', 'vendor.js'));
const tmp = (p) => TMP.make(p).replace(/\\/g, '/');
function world() {
  const home = tmp('agentiohome-'), repo = tmp('agentiorepo-');
  const env = Object.assign({}, process.env, { HOME: home, USERPROFILE: home }); delete env.FLOW_HOOK; delete env.CLAUDE_PROJECT_DIR;
  const node = (script, ...a) => cp.spawnSync(process.execPath, [path.join(ROOT, script), ...a], { encoding: 'utf8', env });
  return { home, repo, env, run: (...a) => node('install.js', ...a), context: (d) => node(path.join('guards', 'context.js'), d || repo) };
}
const read = (f) => fs.readFileSync(f, 'utf8'); const json = (f) => JSON.parse(read(f));
const config = (w, c) => fs.writeFileSync(w.repo + '/agentio.config.json', JSON.stringify(Object.assign(json(path.join(ROOT, 'agentio.config.example.json')), c), null, 2));
const skillsOf = (repo) => fs.readdirSync(repo + '/.claude/skills').sort();
const all = V.loadSources(ROOT).skills; const vendored = all.filter((s) => s.status === 'vendored');
const FLOW = vendored.filter((s) => s.flow).map((s) => s.owner + '/' + s.name).sort();
const files = (d, rel, acc) => { acc = acc || []; for (const e of fs.readdirSync(path.join(d, rel || ''), { withFileTypes: true })) { const r = rel ? rel + '/' + e.name : e.name; if (e.isDirectory()) files(d, r, acc); else acc.push(r); } return acc; };

test('Default install: only the skills the flow itself calls are installed, inside the flow skill folder, and no vendored skill is a skill of its own', () => {
  const w = world(); const r = w.run(w.repo); assert.equal(r.status, 0, r.stderr + r.stdout);
  const flowVendor = w.repo + '/.claude/skills/flow/vendor';
  const installed = fs.readdirSync(flowVendor).flatMap((o) => (fs.statSync(flowVendor + '/' + o).isDirectory() ? fs.readdirSync(flowVendor + '/' + o).filter((n) => fs.statSync(flowVendor + '/' + o + '/' + n).isDirectory()).map((n) => o + '/' + n) : [])).sort();
  assert.deepEqual(installed, FLOW);
  for (const o of ['mattpocock', 'ayghri']) assert.ok(fs.existsSync(flowVendor + '/' + o + '/LICENSE'), o + ' LICENSE travels with its skills');
  for (const s of vendored.filter((x) => !x.flow)) { assert.equal(fs.existsSync(w.repo + '/.claude/skills/' + s.name), false, s.name); assert.equal(fs.existsSync(flowVendor + '/' + s.owner + '/' + s.name), false, s.name + ' is opt-in'); }
  assert.equal(fs.existsSync(flowVendor + '/emilkowalski'), false, 'an owner none of whose skills the flow calls is not installed by default');
  assert.ok(fs.existsSync(flowVendor + '/mattpocock/writing-for-agents/SKILL.md'), 'retro tells the agent to call writing-for-agents: a default-installed skill\'s dependency installs by default');
  const retro = read(flowVendor + '/mattpocock/retro/SKILL.md'); for (const n of vendored.map((s) => s.name).filter((n) => retro.includes('`' + n + '`'))) assert.ok(fs.existsSync(flowVendor + '/' + vendored.find((s) => s.name === n).owner + '/' + n + '/SKILL.md'), 'retro names ' + n + ': it must be installed');
  for (const o of ['mattpocock', 'ayghri']) { const src = read(path.join(ROOT, 'vendor', o, 'SOURCE.md')); assert.equal(read(flowVendor + '/' + o + '/SOURCE.md'), src, o + ' SOURCE.md is installed next to its skills'); assert.match(src, /commit: [0-9a-f]{40}/); }  assert.deepEqual(json(w.repo + '/.claude/agentio-installed.json').vendor, []);
  assert.match(read(w.repo + '/agentio.config.json'), /"vendor": \[\]/, 'the example config says how to opt in');
});
test('The skills the flow calls are exactly the vendored skills its text names, and each is installed where the text says (relative to the flow skill)', () => {
  const text = fs.readdirSync(path.join(ROOT, 'workflow', 'skills', 'flow')).filter((f) => f.endsWith('.md')).map((f) => read(path.join(ROOT, 'workflow', 'skills', 'flow', f))).join('\n');
  const named = Array.from(new Set(Array.from(text.matchAll(/vendor\/([a-z0-9-]+)\/([a-z0-9-]+)\//g)).map((m) => m[1] + '/' + m[2]))).filter((n) => vendored.some((s) => s.owner + '/' + s.name === n)).sort();
  assert.deepEqual(named, FLOW);
  const w = world(); assert.equal(w.run(w.repo).status, 0);
  for (const n of FLOW) assert.ok(fs.existsSync(w.repo + '/.claude/skills/flow/vendor/' + n + '/SKILL.md'), n);
});
test('Default install: the always-loaded text does not grow, and a repo that opts in is told what they cost', () => {
  const w = world(); assert.equal(w.run(w.repo).status, 0);
  // Measured with the test's own home: the user's own skills and CLAUDE.md are not the kit's default.
  const X = require(path.join(ROOT, 'guards', 'context.js')); const was = [process.env.HOME, process.env.USERPROFILE];
  process.env.HOME = w.home; process.env.USERPROFILE = w.home; let m; try { m = X.measure(w.repo); } finally { process.env.HOME = was[0]; process.env.USERPROFILE = was[1]; }
  assert.ok(m.totals.total <= JSON.parse(read(path.join(ROOT, 'agentio.config.example.json'))).contextBudget.alwaysLoadedTotalChars, 'default total ' + m.totals.total);
  assert.equal(m.vendored.names.length, 0); assert.equal(m.vendored.chars, 0);
  const a = skillsOf(w.repo); const guides = fs.readdirSync(path.join(ROOT, 'guides'), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
  assert.deepEqual(a.filter((n) => !guides.includes(n)).sort(), ['evals', 'factory', 'flow', 'weekly-check'], 'no other skill folder than the kit\'s own');
});

test('Opt-in: "vendor": [...] installs each named skill as .claude/skills/<name>/ exactly as vendored, with its license; a second run changes nothing', () => {
  const w = world(); config(w, { vendor: ['apple-design', 'task-observer', 'neon'] });
  const r = w.run(w.repo); assert.equal(r.status, 0, r.stderr + r.stdout);
  for (const n of ['apple-design', 'task-observer', 'neon']) {
    const s = vendored.find((x) => x.name === n); const src = path.join(ROOT, 'vendor', s.owner, n); const dst = w.repo + '/.claude/skills/' + n;
    for (const f of files(src)) assert.ok(read(path.join(src, f)) === read(path.join(dst, f)), n + '/' + f);
    assert.ok(fs.existsSync(dst + '/LICENSE'), n + ' ships its license'); assert.equal(read(dst + '/SKILL.md'), read(src + '/SKILL.md'));
    assert.equal(read(dst + '/SOURCE.md'), read(path.join(ROOT, 'vendor', s.owner, 'SOURCE.md')), n + ': its SOURCE.md (commit, license, copyright) travels with it');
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
test('--check covers the LICENSE and SOURCE.md installed next to the skills, in the flow folder and in an opt-in skill', () => {
  const w = world(); config(w, { vendor: ['task-observer'] }); assert.equal(w.run(w.repo).status, 0); assert.equal(w.run('--check', w.repo).status, 0);
  for (const f of ['skills/flow/vendor/mattpocock/SOURCE.md', 'skills/flow/vendor/ayghri/LICENSE', 'skills/task-observer/SOURCE.md']) {
    const p = w.repo + '/.claude/' + f; const was = read(p); fs.rmSync(p); assert.match(w.run('--check', w.repo).stderr, new RegExp('missing\\s+\\.claude/' + f.replace(/\./g, '\\.')), f);
    fs.writeFileSync(p, was + 'x'); assert.match(w.run('--check', w.repo).stderr, new RegExp('differs\\s+\\.claude/' + f.replace(/\./g, '\\.')), f); assert.equal(w.run(w.repo).status, 0); assert.equal(read(p), was, 'a reinstall repairs it');
  }
});
test('--check counts a changed flow-vendor file and a stray one inside .claude/skills/flow/vendor/', () => {
  const w = world(); assert.equal(w.run(w.repo).status, 0); assert.equal(w.run('--check', w.repo).status, 0);
  const f = w.repo + '/.claude/skills/flow/vendor/mattpocock/tdd/SKILL.md'; fs.appendFileSync(f, 'x'); assert.match(w.run('--check', w.repo).stderr, /differs\s+\.claude\/skills\/flow\/vendor\/mattpocock\/tdd\/SKILL\.md/);
  assert.equal(w.run(w.repo).status, 0); fs.writeFileSync(w.repo + '/.claude/skills/flow/vendor/mattpocock/old.md', 'x'); assert.match(w.run('--check', w.repo).stderr, /extra\s+\.claude\/skills\/flow\/vendor\/mattpocock\/old\.md/);
  assert.equal(w.run(w.repo).status, 0, 'a reinstall mirrors the folder: what the kit no longer ships goes'); assert.equal(fs.existsSync(w.repo + '/.claude/skills/flow/vendor/mattpocock/old.md'), false);
});
test('A home installs opted-in vendored skills the same way', () => {
  const w = world(); config(w, { vendor: ['prototype'] }); const r = w.run('--home', w.repo); assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.ok(fs.existsSync(w.repo + '/.claude/skills/prototype/SKILL.md')); assert.equal(w.run('--home', '--check', w.repo).status, 0);
});

test('Budget: guards/context.js lists the vendored skills the project opted into and warns when they push it over budget', () => {
  const w = world(); config(w, { vendor: ['apple-design', 'neon'] }); assert.equal(w.run(w.repo).status, 0);
  const X = require(path.join(ROOT, 'guards', 'context.js')); const m = X.measure(w.repo);
  assert.deepEqual(m.vendored.names.sort(), ['apple-design', 'neon']); assert.ok(m.vendored.chars > 200, String(m.vendored.chars));
  assert.ok(m.totals.skills >= m.vendored.chars, 'they are part of the skills total');
  assert.match(X.table(m), /vendored skills.*apple-design.*neon/is);
  config(w, { vendor: ['apple-design', 'neon'], contextBudget: Object.assign({}, json(path.join(ROOT, 'agentio.config.example.json')).contextBudget, { skillDescriptionChars: 5000 }) });
  const r = w.context(); assert.equal(r.status, 1, r.stdout); assert.match(r.stderr, /Over budget/); assert.match(r.stderr, /vendored skills/i); assert.match(r.stderr, /apple-design/);
  const k = w.run('--check', w.repo); assert.match(k.stdout + k.stderr, /Warning: over the context budget/);
  config(w, { vendor: [] }); assert.equal(w.run(w.repo).status, 0); assert.equal(w.context().status, 0, 'without the opt-in the same budget holds');
});
test('The kit\'s own checked-in .claude/ copy matches vendor/ (the home check), and the kit\'s own config opts into nothing', () => {
  const w = world(); const r = w.run('--home', '--check', ROOT); assert.equal(r.status, 0, r.stderr + r.stdout);
  const cfg = json(path.join(ROOT, 'agentio.config.json')); assert.ok(!cfg.vendor || cfg.vendor.length === 0);
});

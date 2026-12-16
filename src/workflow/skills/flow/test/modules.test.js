'use strict';
const TMP = require('../../../../../test/tmp.js');
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path'); const cp = require('child_process');
const B = require('../build-page.js'); const M = require('../modules-svg.js');
const SK = path.join(__dirname, '..');
const fx = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', n + '.json'), 'utf8'));
const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const info = (what) => ({ what, when: 'When ' + what.toLowerCase(), inside: [['part', 'what the part does']] });
/** A small modules.json: two folder boxes, one outside box, one edge, a 3-step happy path. */
const MODS = () => ({
  frame: 'Toy repo',
  boxes: [
    Object.assign({ id: 'you', name: 'You', sub: 'the owner', x: 20, y: 30, outside: true }, info('You give the task.')),
    Object.assign({ id: 'src', name: 'src/', sub: 'the app', x: 220, y: 40 }, info('The app & its <code>.')),
    Object.assign({ id: 'docs', name: 'docs/', sub: 'notes', x: 400, y: 40 }, info('Why it is built so.'))],
  edges: [{ from: 'you', to: 'src', label: 'a task' }, { from: 'src', to: 'docs', label: 'reads', path: 'M370,68H396' }],
  path: { steps: [Object.assign({ id: 's1', name: 'Task', sub: 'you say it' }, info('You say what you want.')),
    Object.assign({ id: 's2', name: 'Plan', sub: 'small steps', next: 'you approve' }, info('The work in small steps.')),
    Object.assign({ id: 's3', name: 'Result', sub: 'what was proven', next: 'you approve' }, info('A page with the result.'))] },
});
/** A project folder (not a git repo: its folders on disk count) with src/, docs/, a dot-folder and node_modules. */
function project(files, mods) {
  const dir = TMP.make('mods-');
  const all = Object.assign({ 'src/a.js': 'x', 'docs/a.md': 'x', '.hidden/x': 'x', 'node_modules/p/index.js': 'x' }, files || {});
  for (const [f, v] of Object.entries(all)) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), typeof v === 'string' ? v : JSON.stringify(v)); }
  if (mods !== null) fs.writeFileSync(path.join(dir, 'modules.json'), JSON.stringify(mods || MODS()));
  return dir;
}
const run = (kind, dir) => { const r = cp.spawnSync(process.execPath, [path.join(SK, 'build-page.js'), kind, '--dir', dir], { encoding: 'utf8' }); return { code: r.status, out: r.stdout, err: r.stderr }; };
const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch (e) { return null; } };
const hasGit = cp.spawnSync('git', ['--version']).status === 0;

test('modules.json that matches the repo has no problem; dot-folders and node_modules need no box', () => {
  assert.deepEqual(M.modulesProblems(project()), []);
});
test('a new top folder without a box fails the check and is named; so does a box whose folder is gone', () => {
  let p = M.modulesProblems(project({ 'tools/gen.js': 'x' }));
  assert.equal(p.length, 1); assert.match(p[0], /the folder "tools\/" has no box/);
  const m = MODS(); m.boxes.push(Object.assign({ id: 'lib', name: 'lib/', sub: 'gone', x: 580, y: 40 }, info('Old code.')));
  p = M.modulesProblems(project({}, m)); assert.equal(p.length, 1); assert.match(p[0], /box lib names "lib", which does not exist/);
  m.boxes[3].outside = true; assert.deepEqual(M.modulesProblems(project({}, m)), [], 'an outside box names no folder');
});
test('a missing modules.json or a missing section fails the check', () => {
  assert.match(M.modulesProblems(project({}, null)).join('|'), /modules\.json is missing/);
  for (const [k, re] of [['path', /path is missing/], ['boxes', /boxes is missing/], ['frame', /frame is missing/]]) { const m = MODS(); delete m[k]; assert.match(M.modulesProblems(project({}, m)).join('|'), re, k); }
  let m = MODS(); delete m.boxes[1].what; assert.match(M.modulesProblems(project({}, m)).join('|'), /box src: what is missing/);
  m = MODS(); delete m.path.steps[1].inside; assert.match(M.modulesProblems(project({}, m)).join('|'), /step s2: inside must be/);
  m = MODS(); m.edges[0].to = 'nowhere'; assert.match(M.modulesProblems(project({}, m)).join('|'), /edge 1: from and to must be ids of boxes/);
  m = MODS(); m.edges[1].path = 'M0,0" onload="x'; assert.match(M.modulesProblems(project({}, m)).join('|'), /edge 2: path must be/);
  m = MODS(); m.path.steps[0].id = 'src'; assert.match(M.modulesProblems(project({}, m)).join('|'), /id "src" is used twice/);
});
test('paths.modules in agentio.config.json moves the file', () => {
  const dir = project({ 'docs/modules.json': MODS(), 'agentio.config.json': { paths: { modules: 'docs/modules.json' } } }, null);
  assert.equal(M.modulesFile(dir), path.resolve(dir, 'docs/modules.json')); assert.deepEqual(M.modulesProblems(dir), []);
});
test('in a git repo: a new folder counts before it is committed, an ignored one does not', { skip: !hasGit && 'git is not installed' }, () => {
  const dir = project({ '.gitignore': 'build/\n', 'build/out.js': 'x' });
  const git = (a) => cp.spawnSync('git', ['-c', 'user.email=a@b', '-c', 'user.name=t'].concat(a), { cwd: dir, encoding: 'utf8' });
  git(['init', '-q']); git(['add', '-A']); git(['commit', '-qm', 'init']);
  assert.deepEqual(M.topFolders(dir), ['docs', 'src']); assert.deepEqual(M.modulesProblems(dir), []);
  fs.mkdirSync(dir + '/lib'); fs.writeFileSync(dir + '/lib/b.js', 'x');
  assert.match(M.modulesProblems(dir).join('|'), /the folder "lib\/" has no box/);
});
test('a project inside a bigger repo uses that repo\'s ignore rules; with no git, build output needs no box', { skip: !hasGit && 'git is not installed' }, () => {
  const outer = TMP.make('mods-outer-'); fs.writeFileSync(outer + '/.gitignore', 'dist/\n');
  const pkg = project({ 'dist/b.js': 'x' }); fs.renameSync(pkg, outer + '/pkg');
  cp.spawnSync('git', ['init', '-q'], { cwd: outer });
  assert.deepEqual(M.topFolders(outer + '/pkg'), ['docs', 'src'], 'the ignored dist/ of a package needs no box');
  assert.deepEqual(M.topFolders(project({ 'dist/b.js': 'x', 'build/c.js': 'x' })), ['docs', 'src'], 'no git: build output aside');
});

test('overview: both pictures, every box and step is a button with its own popover (What it does, When, What is inside)', () => {
  const dir = project(); const r = run('overview', dir); assert.equal(r.code, 0, r.err);
  const html = read(dir + '/.flow/overview.html'); const m = MODS();
  assert.match(html, /How it is built/); assert.match(html, /Solving a task: the happy path/); assert.match(html, /Toy repo/);
  for (const b of m.boxes.concat(m.path.steps)) {
    assert.ok(html.includes('data-box="' + b.id + '"'), 'button ' + b.id);
    const i = html.indexOf('data-pop="' + b.id + '"'); assert.ok(i > 0, 'popover ' + b.id);
    const pop = html.slice(i, html.indexOf('</div></div>', i));
    assert.ok(pop.includes(esc(b.what)) && pop.includes(esc(b.when)) && pop.includes(esc(b.inside[0][1])), 'popover data of ' + b.id);
    assert.match(pop, /What it does[\s\S]*When[\s\S]*What is inside/);
  }
  assert.ok(html.includes('&lt;code&gt;') && !html.includes('<code>.'), 'text is escaped');
  assert.match(html, /class="mx-close"/); assert.match(html, /'Escape'/); assert.match(html, /position:fixed/, 'a bottom sheet on phones');
  assert.match(html, /prefers-color-scheme:dark/); assert.doesNotMatch(html, /https?:\/\//, 'offline'); assert.doesNotMatch(html, /OV_(TITLE|CSS|BODY)/);
});
test('overview command line: a new folder without a box, or no modules.json, fails and writes nothing', () => {
  let dir = project({ 'tools/gen.js': 'x' }); let r = run('overview', dir);
  assert.equal(r.code, 1); assert.match(r.err, /tools\/" has no box/); assert.equal(read(dir + '/.flow/overview.html'), null);
  dir = project({}, null); r = run('overview', dir); assert.equal(r.code, 1); assert.match(r.err, /modules\.json is missing/);
});

test('plan page: "What we change" marks the touched boxes ~ (exists) or + (new folder), the rest stay plain', () => {
  const dir = project(); const d = fx('plan'); d.tasks[0].files.push('tools/gen.js', 'README.md');
  const html = B.render('plan', d, { modules: { m: MODS(), dir } });
  const i = html.indexOf('id="change"'); assert.ok(i > html.indexOf('id="fix"') && i < html.indexOf('id="tickets"'), 'after the fix, before the tickets');
  assert.match(html, /role="tab"[^>]*>Plan<\/button><button[^>]*role="tab"[^>]*aria-controls="rv">Repo overview</, 'a Repo overview tab beside the plan');
  assert.match(html, /<main id="rv"[^>]*hidden><iframe src="overview\.html"/, 'it shows the overview written with the plan');
  const listed = fx('plan'); listed.spec.page = { change: [{ area: 'Auth', items: [{ name: 'Login', kind: '~', what: 'refuses while locked' }] }] };
  const own = B.render('plan', listed, { modules: { m: MODS(), dir } }); assert.match(own, /<mark>~ Login<\/mark>/); assert.doesNotMatch(own, /data-what-we-change/, 'the planner\'s own list wins over the module picture');
  const fig = html.slice(i, html.indexOf('</section>', i));
  assert.match(fig, /What we change/);
  assert.match(fig, /data-mx="src" data-mark="~"/, 'src/ exists: changed');
  assert.match(fig, /data-mark="\+"[^>]*>[\s\S]*?\+ tools\//, 'tools/ is new: added');
  assert.match(fig, /data-mx="docs"(?! data-mark)/, 'docs is not touched: no mark');
  assert.match(fig, /Also at the root: README\.md/);
  assert.doesNotMatch(B.render('plan', fx('plan')), /id="change"/, 'no modules: the page is unchanged');
});
test('plan page: no modules.json says so in one line and still builds; the overview is written with the plan', () => {
  const plan = { '.flow/plan.json': fx('plan') };
  let dir = project(plan, null); let r = run('plan', dir); assert.equal(r.code, 0, r.err);
  assert.equal((read(dir + '/.flow/plan.html').match(/data-no-modules/g) || []).length, 1); assert.equal(read(dir + '/.flow/overview.html'), null);
  dir = project(plan); r = run('plan', dir); assert.equal(r.code, 0, r.err);
  assert.match(read(dir + '/.flow/plan.html'), /data-mark="~"/); assert.match(read(dir + '/.flow/overview.html'), /data-pop="src"/);
  dir = project(Object.assign({ 'tools/gen.js': 'x' }, plan)); r = run('plan', dir);
  assert.equal(r.code, 1); assert.match(r.err, /tools\/" has no box/);
});
test('explain page: the same picture, from the changes\' files, and the overview again', () => {
  const dir = project({ '.flow/explain.json': fx('explain') }); const r = run('explain', dir); assert.equal(r.code, 0, r.err);
  const html = read(dir + '/.flow/explain.html'); const wc = html.slice(html.indexOf('<div id="wc">'), html.indexOf('<div class="tmap">'));
  assert.match(wc, /What we changed/); assert.match(wc, /data-mark="~"/); assert.doesNotMatch(html, /FLOW_WC/);
  assert.ok(read(dir + '/.flow/overview.html'));
  assert.match(B.render('explain', fx('explain')), /<div id="wc"><\/div>/, 'no modules: an empty slot');
});
test('this repo\'s modules.json draws: every box and step has its popover texts', () => {
  const m = JSON.parse(fs.readFileSync(path.join(SK, '..', '..', '..', '..', 'modules.json'), 'utf8'));
  assert.deepEqual(M.shapeProblems(m), []);
  const html = B.render('overview', m);
  for (const b of m.boxes.concat(m.path.steps)) assert.ok(html.includes('data-pop="' + b.id + '"') && html.includes(esc(b.what)), b.id);
});

// ---- DESIGN.md: every colour a page uses is one of its tokens ----
test('every colour in the page templates and the module pictures comes from DESIGN.md', () => {
  const design = fs.readFileSync(path.join(SK, 'DESIGN.md'), 'utf8');
  const block = /\ncolors:\r?\n((?: {2}[a-z-]+: "#[0-9a-fA-F]{6}"\r?\n)+)/.exec(design); assert.ok(block, 'DESIGN.md lists its colours');
  const long = (h) => (h.length === 4 ? '#' + h[1] + h[1] + h[2] + h[2] + h[3] + h[3] : h).toLowerCase();
  const tokens = new Set([...block[1].matchAll(/"(#[0-9a-fA-F]{6})"/g)].map((x) => long(x[1])));
  assert.ok(tokens.size >= 20, 'light and dark tokens: ' + tokens.size);
  for (const f of ['page-template.html', 'plan-template.html', 'overview-template.html', 'modules-svg.js']) {
    const t = fs.readFileSync(path.join(SK, f), 'utf8');
    const hex = [...t.matchAll(/#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g)].map((x) => long(x[0]));
    assert.ok(hex.length || f === 'modules-svg.js', f + ' has its colours');
    assert.deepEqual([...new Set(hex.filter((h) => !tokens.has(h)))], [], f + ': colours that are not DESIGN.md tokens');
    assert.doesNotMatch(t, /\b(?:rgba?|hsla?)\(/, f + ': a literal colour function');
    assert.doesNotMatch(t, /(?:color|background|fill|stroke|border(?:-[a-z]+)?)\s*:[^;}"']*\b(?:white|black|red|green|blue|orange|gray|grey|yellow)\b/i, f + ': a named colour');
  }
});

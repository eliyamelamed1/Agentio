'use strict';
// The chat pack (flow-chat.skill) ships the SAME page builder as the flow skill, taken at pack time, so the two can never drift.
// These tests build the pack, unzip it into a temp dir and run the builder from there, the way flow-chat/SKILL.md tells the chat agent to.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const ROOT = path.resolve(__dirname, '..', '..', '..');
const FLOW = path.join(ROOT, 'src', 'workflow', 'skills', 'flow'); const CHAT = path.join(ROOT, 'src', 'workflow', 'skills', 'flow-chat');
const { plan } = require('../../workflow/skills/flow/test/plan-fixture');
// Every temp folder this file makes (kit copies) is removed when it ends, also when run directly with node --test.
require('../../../test/tmp-record.js'); // and under run-tests.js the file fails if anything is left in its own temp dir
const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p)).replace(/\\/g, '/');
const { readZip } = require('../../../test/zip-reader');
const SHARED = ['build-page.js']; // T7: plan-page.js and both templates are gone; the pages come from parts/ (every file of it is checked below)
const filesUnder = (d, p) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? filesUnder(path.join(d, e.name), p + e.name + '/') : [p + e.name]));
const fx = (n) => JSON.parse(fs.readFileSync(path.join(FLOW, 'test', 'fixtures', n + '.json'), 'utf8'));

let packed; // built once: { out, skill }
function pack() {
  if (packed) return packed;
  const home = tmp('chatpack-home-'); const out = tmp('chatpack-out-'); const dir = tmp('chatpack-unzip-');
  const env = Object.assign({}, process.env, { HOME: home, USERPROFILE: home }); delete env.FLOW_HOOK; delete env.CLAUDE_PROJECT_DIR;
  const r = cp.spawnSync(process.execPath, [path.join(ROOT, 'install.js'), '--chat', out], { encoding: 'utf8', env }); assert.equal(r.status, 0, r.stderr);
  const z = readZip(fs.readFileSync(out + '/flow-chat.skill')); // read in node: Windows has no `unzip`
  for (const [name, data] of Object.entries(z)) { const f = path.join(dir, name); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); }
  return (packed = { out, dir, skill: dir + '/flow-chat' });
}
/** The command SKILL.md tells the chat agent to run: the first backticked `node build-page.js <kind> --dir <workdir> ...` pattern. */
function skillCommand() {
  const m = /`(node build-page\.js <kind> --dir <workdir>[^`]*)`/.exec(fs.readFileSync(path.join(CHAT, 'SKILL.md'), 'utf8')); assert.ok(m, 'SKILL.md has the build command pattern');
  return m[1];
}
/** Runs that command from the unzipped pack for a page kind and a work dir holding .flow/<kind>.json. */
function run(kind, workdir, data) {
  fs.mkdirSync(workdir + '/.flow', { recursive: true }); fs.writeFileSync(workdir + '/.flow/' + kind + '.json', JSON.stringify(data));
  const parts = skillCommand().replace('<kind>', kind).replace('<workdir>', workdir).split(/\s+/); assert.equal(parts[0], 'node');
  const r = cp.spawnSync(process.execPath, parts.slice(1), { cwd: pack().skill, encoding: 'utf8' });
  return { status: r.status, out: r.stdout, err: r.stderr, html: fs.existsSync(workdir + '/.flow/' + kind + '.html') ? fs.readFileSync(workdir + '/.flow/' + kind + '.html', 'utf8') : '' };
}
const chatPlan = (type) => plan((d) => { d.type = type; if (type === 'research') { delete d.spec.canBreak; d.tasks.forEach((t) => { delete t.files; }); } });

test('flow-chat.skill holds the builder, every file of parts/ (code, look, font) and the chat texts; the builder files are byte-identical to the flow skill', () => {
  const { skill } = pack();
  const parts = filesUnder(path.join(FLOW, 'parts'), 'parts/'); assert.ok(parts.includes('parts/fonts/Geist-Variable.woff2') && parts.includes('parts/look.css'), 'the font and the look are in the folder');
  assert.deepEqual(filesUnder(skill + '/parts', 'parts/'), parts, 'the pack holds exactly the files of parts/');
  for (const f of SHARED.concat(parts)) { assert.ok(fs.existsSync(skill + '/' + f), f); assert.deepEqual(fs.readFileSync(skill + '/' + f), fs.readFileSync(path.join(FLOW, f)), f + ' differs from workflow/skills/flow'); }
  for (const f of ['SKILL.md', 'checklists.md', 'pages.md', 'PROJECT-RULES.template.md']) assert.ok(fs.existsSync(skill + '/' + f), f);
});

test('no builder or template file in workflow/skills/flow-chat duplicates one of workflow/skills/flow (the texts SKILL.md and pages.md are the chat\'s own)', () => {
  const flow = new Set(fs.readdirSync(FLOW)); const dup = fs.readdirSync(CHAT).filter((f) => flow.has(f) && !f.endsWith('.md'));
  assert.deepEqual(dup, [], 'duplicated by name: ' + dup.join(', '));
});

test('SKILL.md names the build command, and the pack runs it', () => { assert.match(skillCommand(), /^node build-page\.js <kind> --dir <workdir> --reply ok$/); });

for (const type of ['build', 'code', 'research']) {
  test('unzipped pack: a ' + type + ' plan builds in the new short format with the chat reply wording', () => {
    const wd = tmp('chatwork-'); const r = run('plan', wd, chatPlan(type)); assert.equal(r.status, 0, r.err); const s = r.html;
    for (const label of ['Task', 'Today', 'After', 'Waves', 'Spec', 'Tickets']) assert.ok(s.includes('>' + label), label); // the new look's sections (the old ids today/problem/fix are gone)
    const d = chatPlan(type);
    assert.deepEqual([...s.matchAll(/<tr data-ticket="([^"]+)">/g)].map((m) => m[1]), d.tasks.map((t) => t.id));
    for (const t of d.tasks) assert.match(s, new RegExp('data-ticket="' + t.id + '"[\\s\\S]*?<span class="chip">' + t.model.split(' ')[0]));
    assert.match(s, /id="ok"[^>]*>Auto/); assert.match(s, /id="impl"[^>]*>Implement/); assert.doesNotMatch(require('../../workflow/skills/flow/test/live-page.js').withoutLook(s), /data-stop|<textarea/, 'no stop line, no notes box (the live look\'s chat is its own)');
    const risk = s.indexOf('<h3>What can break</h3>'); const rows = risk < 0 ? '' : s.slice(risk, s.indexOf('</ul>', risk));
    assert.equal((rows.match(/<li>/g) || []).length, type === 'research' ? 0 : 3, 'can-break rows');
    assert.match(s, /var reply="ok",/); assert.doesNotMatch(s, /\/flow ok/, 'no Claude Code command in a chat page');
    assert.ok(fs.existsSync(wd + '/.flow/plan.html'));
  });
}

test('unzipped pack: build and code plans without canBreak are refused, research is not', () => {
  for (const type of ['build', 'code']) {
    const d = chatPlan(type); delete d.spec.canBreak; const wd = tmp('chatwork-'); const r = run('plan', wd, d);
    assert.equal(r.status, 1, type); assert.match(r.err, /canBreak/); assert.equal(r.html, '', 'nothing built');
  }
  const d = chatPlan('research'); assert.equal(run('plan', tmp('chatwork-'), d).status, 0);
});

test('unzipped pack: questions and explain pages build, and the explain page asks for the chat reply', () => {
  const q = run('questions', tmp('chatwork-'), fx('questions')); assert.equal(q.status, 0, q.err); assert.match(q.html, /<title>[^<]*Lock an account/);
  const x = run('explain', tmp('chatwork-'), fx('explain')); assert.equal(x.status, 0, x.err); assert.match(x.html, /var reply="ok";/, 'Approve copies the chat reply'); assert.doesNotMatch(x.html, /\/flow ok/);
});

test('the builder keeps /flow ok as the default reply, and --reply works before the page kind too', () => {
  const wd = tmp('chatwork-'); fs.mkdirSync(wd + '/.flow'); fs.writeFileSync(wd + '/.flow/plan.json', JSON.stringify(plan()));
  const b = path.join(FLOW, 'build-page.js');
  let r = cp.spawnSync(process.execPath, [b, 'plan', '--dir', wd], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr);
  const dflt = fs.readFileSync(wd + '/.flow/plan.html', 'utf8'); assert.match(dflt, /var reply="\/flow ok",/);  r = cp.spawnSync(process.execPath, [b, '--reply', 'ok "yes"', '--dir', wd, 'plan'], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr);
  const s = fs.readFileSync(wd + '/.flow/plan.html', 'utf8'); assert.match(s, /var reply="ok \\"yes\\"",/, 'the script keeps the reply, escaped');
});

test('pages.md: its plan.json example builds, and every field it shows is one the builder reads', () => {
  const doc = fs.readFileSync(path.join(CHAT, 'pages.md'), 'utf8'); const blocks = [...doc.matchAll(/```json\n([\s\S]*?)```/g)].map((m) => JSON.parse(m[1]));
  const ex = blocks.find((b) => b.tasks); assert.ok(ex, 'a plan.json example');
  const B = require(path.join(FLOW, 'build-page.js')); assert.deepEqual(B.validate('plan', ex), []); assert.ok(B.render('plan', ex).includes('data-ticket="'));
  const src = SHARED.concat(filesUnder(path.join(FLOW, 'parts'), 'parts/')).filter((f) => f.endsWith('.js')).map((f) => fs.readFileSync(path.join(FLOW, f), 'utf8')).join('\n'); // the checks and the parts that read the fields
  const keys = new Set(); const walk = (o) => { if (Array.isArray(o)) o.forEach(walk); else if (o && typeof o === 'object') for (const k of Object.keys(o)) { keys.add(k); walk(o[k]); } }; walk(ex);
  for (const k of keys) assert.match(src, new RegExp('\\b' + k + '\\b'), 'builder does not read "' + k + '"');
  for (const k of ['page', 'change', 'fixPics', 'short', 'canBreak','delivers', 'covers', 'model', 'tests', 'does']) assert.ok(keys.has(k), 'pages.md example shows ' + k);
});

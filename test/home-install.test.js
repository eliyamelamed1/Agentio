'use strict';
// install.js --home: the kit installed into a home repo (Agentio itself), and --check, which keeps the committed copy equal to the sources.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const ROOT = path.resolve(__dirname, '..');
// Every temp folder this file makes (kit copies) is removed when it ends, also when run directly with node --test.
const madeTmp = []; const mkTmp = fs.mkdtempSync; fs.mkdtempSync = (...a) => { const d = mkTmp.apply(fs, a); madeTmp.push(d); return d; };
test.after(() => { for (const d of madeTmp) ((d) => { try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (e) { process.stderr.write('# temp folder left (' + e.code + ', still in use on Windows): ' + d + '\n'); } })(d); });
const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p)).replace(/\\/g, '/');
function world() {
  const home = tmp('agentiohome-'), dir = tmp('agentiohomerepo-');
  const env = Object.assign({}, process.env, { HOME: home, USERPROFILE: home }); delete env.FLOW_HOOK; delete env.CLAUDE_PROJECT_DIR;
  const run = (script, ...a) => cp.spawnSync(process.execPath, [script, ...a], { encoding: 'utf8', env });
  return { home, dir, env, run: (...a) => run(path.join(ROOT, 'install.js'), ...a), runAt: run };
}
const read = (f) => fs.readFileSync(f, 'utf8');
const json = (f) => JSON.parse(read(f));
/** Every file under dir with its bytes, for "twice = byte-identical". */
function snapshot(dir, rel, acc) {
  for (const e of fs.readdirSync(path.join(dir, rel || ''), { withFileTypes: true })) {
    const r = rel ? rel + '/' + e.name : e.name;
    if (e.isDirectory()) snapshot(dir, r, acc); else acc[r] = read(path.join(dir, r));
  }
  return acc;
}
/** A throwaway copy of the kit sources, so a test can change a source hook. */
function kitCopy() {
  const k = tmp('agentiokit-');
  for (const f of ['install.js', 'agentio.config.example.json']) fs.copyFileSync(path.join(ROOT, f), path.join(k, f));
  fs.cpSync(path.join(ROOT, 'workflow'), path.join(k, 'workflow'), { recursive: true });
  fs.cpSync(path.join(ROOT, 'vendor'), path.join(k, 'vendor'), { recursive: true }); // the third-party skills the flow calls are installed from here
  fs.cpSync(path.join(ROOT, 'guides'), path.join(k, 'guides'), { recursive: true }); // install.js loads guides/lib.js and installs the guides
  for (const d of ['team', 'guards', 'scripts']) fs.cpSync(path.join(ROOT, d), path.join(k, d), { recursive: true }); // and the roles, the model table, the guards, the installer's parts
  return k;
}

test('--home creates the kit, the settings hooks, the marker and projects/.gitkeep; twice is byte-identical', () => {
  const w = world(); let r = w.run('--home', w.dir); assert.equal(r.status, 0, r.stderr + r.stdout);
  for (const f of ['.claude/hooks/flow-guard.js', '.claude/hooks/flow-home.js', '.claude/hooks/agentio-user-hooks.js', '.claude/skills/flow/SKILL.md', '.claude/skills/flow/build-page.js',
    '.claude/skills/flow/vendor/mattpocock/LICENSE', 'projects/.gitkeep']) assert.ok(fs.existsSync(w.dir + '/' + f), f);
  assert.equal(fs.existsSync(w.dir + '/.claude/hooks/test'), false);
  assert.equal(json(w.dir + '/agentio.config.json').home, true);
  assert.ok('commands' in json(w.dir + '/agentio.config.json'), 'created from the example');
  const s = json(w.dir + '/.claude/settings.json');
  assert.equal(s.hooks.UserPromptSubmit[0].hooks[0].command, 'node "${CLAUDE_PROJECT_DIR}/.claude/guards/launch.js" UserPromptSubmit');
  const before = snapshot(w.dir, '', {});
  r = w.run('--home', w.dir); assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(snapshot(w.dir, '', {}), before);
});
test('--home keeps an existing config and only adds the marker', () => {
  const w = world(); fs.writeFileSync(w.dir + '/agentio.config.json', '{\n  "mine": 1\n}\n');
  assert.equal(w.run('--home', w.dir).status, 0);
  assert.deepEqual(json(w.dir + '/agentio.config.json'), { home: true, mine: 1 });
  const bytes = read(w.dir + '/agentio.config.json'); assert.equal(w.run('--home', w.dir).status, 0); assert.equal(read(w.dir + '/agentio.config.json'), bytes);
});
test('--home with no folder installs into the kit\'s own root; --check passes, then fails when a source hook changes', () => {
  const w = world(); const k = kitCopy();
  let r = w.runAt(k + '/install.js', '--home'); assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.ok(fs.existsSync(k + '/.claude/hooks/flow-turn.js')); assert.equal(json(k + '/agentio.config.json').home, true);
  r = w.runAt(k + '/install.js', '--home', '--check'); assert.equal(r.status, 0, r.stderr + r.stdout);
  fs.appendFileSync(k + '/.claude/skills/flow/LESSONS.md', '- a lesson written in place\n');
  assert.equal(w.runAt(k + '/install.js', '--home', '--check').status, 0, 'LESSONS.md is edited in place: exempt');
  fs.appendFileSync(k + '/workflow/hooks/flow-turn.js', '\n// changed\n');
  r = w.runAt(k + '/install.js', '--home', '--check'); assert.equal(r.status, 1);
  assert.match(r.stdout + r.stderr, /\.claude\/hooks\/flow-turn\.js/);
  assert.equal(w.runAt(k + '/install.js', '--home').status, 0);
  assert.equal(w.runAt(k + '/install.js', '--home', '--check').status, 0, 'reinstall fixes the drift');
  fs.writeFileSync(k + '/vendor/mattpocock/tdd/NEW.md', 'x'); fs.writeFileSync(k + '/.claude/skills/flow/extra.md', 'x');
  r = w.runAt(k + '/install.js', '--home', '--check'); assert.equal(r.status, 1);
  assert.match(r.stdout + r.stderr, /vendor\/mattpocock\/tdd\/NEW\.md/); assert.match(r.stdout + r.stderr, /skills\/flow\/extra\.md/);
});
test('this repo\'s committed .claude/ matches the sources (--home --check)', () => {
  const w = world(); const r = w.run('--home', '--check', ROOT);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(json(ROOT + '/agentio.config.json').home, true);
  assert.ok(fs.existsSync(ROOT + '/projects/.gitkeep'));
  const gi = read(ROOT + '/.gitignore').split(/\r?\n/); assert.ok(gi.includes('projects/*')); assert.ok(gi.includes('!projects/.gitkeep'));
});
test('--home --cloud: setup script at the home .claude/, the marker, no hooks in the settings', () => {
  const w = world(); const r = w.run('--home', '--cloud', w.dir); assert.equal(r.status, 0, r.stderr);
  assert.ok(fs.existsSync(w.dir + '/.claude/agentio-cloud-setup.sh')); assert.ok(fs.existsSync(w.dir + '/projects/.gitkeep'));
  assert.equal(json(w.dir + '/agentio.config.json').home, true);
  assert.equal(fs.existsSync(w.dir + '/.claude/settings.json'), false);
});
test('--check on a repo with nothing installed fails (it lists the missing kit)', () => {
  const w = world(); assert.equal(w.run('--check', w.dir).status, 1);
});

test('finding 7: --home on a folder whose agentio.config.json is not valid JSON changes nothing', () => {
  const w = world(); fs.writeFileSync(w.dir + '/agentio.config.json', '{ broken');
  for (const extra of [[], ['--cloud']]) {
    const r = w.run('--home', ...extra, w.dir); assert.equal(r.status, 1, r.stdout); assert.match(r.stderr, /not valid JSON/);
    assert.equal(fs.existsSync(w.dir + '/.claude'), false, 'nothing copied'); assert.equal(fs.existsSync(w.dir + '/projects'), false); assert.equal(fs.existsSync(w.dir + '/.gitignore'), false);
  }
  fs.writeFileSync(w.dir + '/agentio.config.json', '[1]'); assert.equal(w.run('--home', w.dir).status, 1); assert.equal(fs.existsSync(w.dir + '/.claude'), false);
  fs.writeFileSync(w.dir + '/agentio.config.json', '{}'); fs.mkdirSync(w.dir + '/.claude'); fs.writeFileSync(w.dir + '/.claude/settings.json', '{ broken');
  assert.equal(w.run('--home', w.dir).status, 1); assert.equal(fs.existsSync(w.dir + '/.claude/hooks'), false); assert.equal(read(w.dir + '/agentio.config.json'), '{}');
});
test('finding 8: --check fails after --remove, when the home marker is gone, or when a hook is missing from settings.json', () => {
  const w = world(); assert.equal(w.run('--home', w.dir).status, 0); assert.equal(w.run('--home', '--check', w.dir).status, 0);
  const cfg = read(w.dir + '/agentio.config.json'); const settings = read(w.dir + '/.claude/settings.json');
  assert.equal(w.run('--remove', w.dir).status, 0);
  let r = w.run('--home', '--check', w.dir); assert.equal(r.status, 1); assert.match(r.stderr, /no UserPromptSubmit hook .*launch\.js/); assert.match(r.stderr, /settings\.json/);
  fs.writeFileSync(w.dir + '/.claude/settings.json', settings); assert.equal(w.run('--home', '--check', w.dir).status, 0);
  fs.writeFileSync(w.dir + '/agentio.config.json', '{}');
  r = w.run('--home', '--check', w.dir); assert.equal(r.status, 1); assert.match(r.stderr, /"home": true/);
  fs.writeFileSync(w.dir + '/agentio.config.json', cfg);
  const s = JSON.parse(settings); delete s.hooks.Stop; fs.writeFileSync(w.dir + '/.claude/settings.json', JSON.stringify(s));
  r = w.run('--home', '--check', w.dir); assert.equal(r.status, 1); assert.match(r.stderr, /no Stop hook .*launch\.js" Stop/);
  const c = world(); assert.equal(c.run('--home', '--cloud', c.dir).status, 0);
  assert.equal(c.run('--home', '--check', c.dir).status, 0, 'a cloud home has its setup script instead of settings hooks');
});
test('finding 9: --home adds projects/* and !projects/.gitkeep to .gitignore, keeps its lines, and only once', () => {
  const w = world(); assert.equal(w.run('--home', w.dir).status, 0);
  assert.deepEqual(read(w.dir + '/.gitignore').split(/\r?\n/).filter(Boolean), ['projects/*', '!projects/.gitkeep']);
  const v = world(); fs.writeFileSync(v.dir + '/.gitignore', 'node_modules/\nprojects/*');
  assert.equal(v.run('--home', v.dir).status, 0); assert.equal(v.run('--home', v.dir).status, 0);
  assert.deepEqual(read(v.dir + '/.gitignore').split(/\r?\n/).filter(Boolean), ['node_modules/', 'projects/*', '!projects/.gitkeep']);
});

test('--home --check fails when the home\'s .gitignore lost projects/* or !projects/.gitkeep (the guide page cites this check for decision 0001)', () => {
  const w = world(); assert.equal(w.run('--home', w.dir).status, 0); assert.equal(w.run('--home', '--check', w.dir).status, 0);
  const gi = read(w.dir + '/.gitignore');
  fs.writeFileSync(w.dir + '/.gitignore', gi.replace('projects/*\n', ''));
  let r = w.run('--home', '--check', w.dir); assert.equal(r.status, 1); assert.match(r.stderr, /\.gitignore has no line "projects\/\*"/);
  fs.writeFileSync(w.dir + '/.gitignore', gi.replace('!projects/.gitkeep\n', ''));
  r = w.run('--home', '--check', w.dir); assert.equal(r.status, 1); assert.match(r.stderr, /\.gitignore has no line "!projects\/\.gitkeep"/);
  fs.rmSync(w.dir + '/.gitignore'); r = w.run('--home', '--check', w.dir); assert.equal(r.status, 1); assert.match(r.stderr, /\.gitignore has no line "projects\/\*"/);
  fs.writeFileSync(w.dir + '/.gitignore', gi); assert.equal(w.run('--home', '--check', w.dir).status, 0);
  const rp = world(); assert.equal(rp.run(rp.dir).status, 0); assert.equal(rp.run('--check', rp.dir).status, 0, 'a plain repo install has no such lines to keep');
});

test('A7: --check fails on a narrower PreToolUse matcher, disableAllHooks (settings.json or .local), or a timeout below the kit\'s', () => {
  const edits = [
    [(s) => { s.hooks.PreToolUse[0].matcher = 'Edit|Write'; }, /matcher/],
    [(s) => { s.disableAllHooks = true; }, /disableAllHooks/],
    [(s) => { s.hooks.Stop[0].hooks[0].timeout = 30; }, /timeout/],
    [(s) => { delete s.hooks.Stop[0].hooks[0].timeout; }, /timeout/],
  ];
  for (const [change, why] of edits) {
    const w = world(); assert.equal(w.run('--home', w.dir).status, 0);
    const s = json(w.dir + '/.claude/settings.json'); change(s); fs.writeFileSync(w.dir + '/.claude/settings.json', JSON.stringify(s));
    const r = w.run('--home', '--check', w.dir); assert.equal(r.status, 1, String(why)); assert.match(r.stderr, why);
  }
  const w = world(); assert.equal(w.run('--home', w.dir).status, 0);
  fs.writeFileSync(w.dir + '/.claude/settings.local.json', JSON.stringify({ disableAllHooks: true }));
  const r = w.run('--home', '--check', w.dir); assert.equal(r.status, 1); assert.match(r.stderr, /disableAllHooks.*settings\.local\.json|settings\.local\.json.*disableAllHooks/);
  const ok = world(); assert.equal(ok.run('--home', ok.dir).status, 0);
  const s = json(ok.dir + '/.claude/settings.json'); s.hooks.PreToolUse[0].matcher = '*'; fs.writeFileSync(ok.dir + '/.claude/settings.json', JSON.stringify(s));
  assert.equal(ok.run('--home', '--check', ok.dir).status, 0, 'a wider matcher is fine');
});
test('A2: install.js refuses mixed mode flags', () => {
  const w = world();
  for (const a of [['--check', '--remove', w.dir], ['--home', '--check', '--cloud', w.dir], ['--remove', '--home', w.dir], ['--print', '--home'], ['--chat', w.dir, '--remove']]) {
    const r = w.run(...a); assert.equal(r.status, 1, a.join(' ')); assert.match(r.stderr, /cannot be combined/, a.join(' '));
  }
  assert.equal(fs.existsSync(w.dir + '/.claude'), false, 'nothing was installed');
});

test('--check: a repo-mode check of a HOME install says so in one line (no diff noise), and the reverse; the matching mode still passes', () => {
  const h = world(); assert.equal(h.run('--home', h.dir).status, 0);
  let r = h.run('--check', h.dir); assert.equal(r.status, 1);
  assert.match(r.stderr, /this folder is an Agentio home: run `node install\.js --home --check .+`/); assert.doesNotMatch(r.stderr + r.stdout, /differs/);
  assert.equal(r.stderr.trim().split('\n').length, 1, r.stderr);
  const p = world(); fs.mkdirSync(p.dir + '/.git'); assert.equal(p.run(p.dir).status, 0);
  r = p.run('--home', '--check', p.dir); assert.equal(r.status, 1);
  assert.match(r.stderr, /this folder is a repo install, not an Agentio home: run `node install\.js --check .+`/); assert.doesNotMatch(r.stderr + r.stdout, /differs/);
  assert.equal(r.stderr.trim().split('\n').length, 1, r.stderr);
  assert.equal(h.run('--home', '--check', h.dir).status, 0); assert.equal(p.run('--check', p.dir).status, 0, p.run('--check', p.dir).stderr);
});

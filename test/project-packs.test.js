'use strict';
const TMP = require('./tmp.js');
// Project packs (docs/decisions/0017-project-packs.md): install.js --home copies each projects/<name>/.claude/skills and agents into the
// home's .claude/ under a "<name>-" prefix, merges the project's settings.json hooks into .claude/settings.local.json, and --check,
// --remove and --cloud know about them. A throwaway HOME for every run; the project folders are never written.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const ROOT = path.resolve(__dirname, '..');
// The shell Claude Code runs a hook command with: sh here, Git Bash on Windows (it has no /bin/sh).
const SH = process.platform === 'win32' ? 'bash' : '/bin/sh';
const P = require(path.join(ROOT, 'src', 'workflow', 'hooks', 'agentio-packs.js'));
const made = []; // every temp folder (they hold installed kit copies): removed when the file is done
const tmp = (p) => { const d = TMP.make(p).replace(/\\/g, '/'); made.push(d); return d; };
test.after(() => { for (const d of made) ((d) => { try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (e) { process.stderr.write('# temp folder left (' + e.code + ', still in use on Windows): ' + d + '\n'); } })(d); });
const read = (f) => fs.readFileSync(f, 'utf8'); const json = (f) => JSON.parse(read(f));
const put = (f, t) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };
function snapshot(dir, rel, acc) {
  for (const e of fs.readdirSync(path.join(dir, rel || ''), { withFileTypes: true })) {
    if (e.name === '.git') continue; const r = rel ? rel + '/' + e.name : e.name;
    if (e.isDirectory()) snapshot(dir, r, acc); else acc[r] = read(path.join(dir, r));
  }
  return acc;
}
const USER_HOOK = { matcher: 'Bash', hooks: [{ type: 'command', command: 'echo mine' }] };
const LAUNCH = 'node "${CLAUDE_PROJECT_DIR}/.claude/guards/launch.js" PreToolUse';
/** A home (git repo) with projects a and b: same-named skill x in both, a's `testing` is named like a kit guide, agents, hooks. */
function world() {
  const home = tmp('agentiopk-home-'); const dir = tmp('agentiopk-repo-');
  const env = Object.assign({}, process.env, { HOME: home, USERPROFILE: home }); delete env.FLOW_HOOK; delete env.CLAUDE_PROJECT_DIR; delete env.CLAUDE_CONFIG_DIR;
  cp.spawnSync('git', ['init', '-q', dir]);
  const sk = (p, n, desc, extra) => put(dir + '/projects/' + p + '/.claude/skills/' + n + '/SKILL.md', '---\nname: ' + n + '\ndescription: ' + desc + '\n---\n\n# ' + n + '\n' + (extra || ''));
  sk('a', 'x', 'Does x for a.'); put(dir + '/projects/a/.claude/skills/x/ref/notes.md', 'ref');
  sk('a', 'testing', 'Our test rules: fixtures in unit tests.');
  sk('b', 'x', '"Does x for b: quoted."');
  put(dir + '/projects/a/.claude/agents/rev.md', '---\nname: rev\ndescription: Reviews a.\ntools: Read\n---\nBody\n');
  put(dir + '/projects/b/.claude/agents/rev.md', '---\nname: rev\ndescription: >\n  Reviews b,\n  folded.\n---\nBody\n');
  put(dir + '/projects/a/.claude/settings.json', JSON.stringify({ hooks: { PreToolUse: [{ matcher: 'Edit|Write', hooks: [{ type: 'command', command: 'node .claude/hooks/rule.js', timeout: 20 }, { type: 'command', command: LAUNCH }] }] } }));
  put(dir + '/projects/a/.claude/hooks/rule.js', "let s='';process.stdin.on('data',(d)=>{s+=d});process.stdin.on('end',()=>{process.stderr.write('rule-a '+JSON.parse(s).tool_name+' '+process.cwd().split(String.fromCharCode(92)).join('/')+' '+process.env.CLAUDE_PROJECT_DIR.split(String.fromCharCode(92)).join('/'));process.exit(2)});");
  put(dir + '/projects/b/.claude/settings.json', JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: 'command', command: 'sh "$CLAUDE_PROJECT_DIR/stop.sh"' }] }] } }));
  put(dir + '/.claude/settings.local.json', JSON.stringify({ permissions: { allow: ['Bash(ls)'] }, hooks: { PreToolUse: [USER_HOOK] } }, null, 2) + '\n');
  const run = (...a) => cp.spawnSync(process.execPath, [path.join(ROOT, 'install.js'), ...a], { encoding: 'utf8', env });
  return { home, dir, env, run };
}
const projectsSnap = (w) => { const s = snapshot(w.dir + '/projects', '', {}); delete s['.gitkeep']; return s; }; // .gitkeep is the home's own
const tagged = (s) => Object.entries(s.hooks || {}).flatMap(([ev, gs]) => gs.flatMap((g) => g.hooks.filter((h) => P.TAGGED.test(h.command)).map((h) => Object.assign({ ev, matcher: g.matcher }, h))));

test('--home installs each project pack as prefixed copies, merges its hooks, keeps the user\'s settings, never writes into a project', () => {
  const w = world(); const before = projectsSnap(w);
  const r = w.run('--home', w.dir); assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.match(r.stdout, /Project pack a: 2 skill\(s\), 1 agent\(s\), 1 hook\(s\)/); assert.match(r.stdout, /Project pack b: 1 skill\(s\), 1 agent\(s\), 1 hook\(s\)/);
  const c = w.dir + '/.claude/';
  const ax = read(c + 'skills/a-x/SKILL.md'); assert.match(ax, /^---\nname: a-x\ndescription: "\[a\] Does x for a\."\n---\n/); assert.equal(read(c + 'skills/a-x/ref/notes.md'), 'ref');
  assert.match(read(c + 'skills/b-x/SKILL.md'), /name: b-x\ndescription: "\[b\] Does x for b: quoted\."/, 'same skill name in two projects: a-x and b-x');
  assert.match(read(c + 'skills/a-testing/SKILL.md'), /description: "\[a\] Read with testing when working in projects\/a\. Our test rules: fixtures in unit tests\."/);
  assert.ok(fs.existsSync(c + 'skills/testing/SKILL.md'), 'the kit guide itself stays');
  assert.match(read(c + 'agents/a-rev.md'), /^---\nname: a-rev\ndescription: "\[a\] Reviews a\."\ntools: Read\n---\nBody\n$/);
  assert.match(read(c + 'agents/b-rev.md'), /name: b-rev\ndescription: "\[b\] Reviews b, folded\."\n---/);
  const m = json(c + 'agentio-packs.json'); assert.deepEqual(m.projects.a, { skills: ['a-testing', 'a-x'], agents: ['a-rev'], addenda: { 'a-testing': 'testing' }, hooks: 1, hookFiles: ['.claude/hooks/rule.js'] }); assert.ok(m.hashes['skills/a-x/ref/notes.md']);
  const s = json(c + 'settings.local.json');
  assert.deepEqual(s.permissions, { allow: ['Bash(ls)'] }); assert.deepEqual(s.hooks.PreToolUse[0], USER_HOOK, 'the user entry first and untouched');
  const t = tagged(s); assert.equal(t.length, 2);
  assert.deepEqual(t[0], { ev: 'PreToolUse', matcher: 'Edit|Write', onFailure: 'block', type: 'command', command: P.hookCommand('a', 'node .claude/hooks/rule.js'), timeout: 20 });
  assert.equal(t[1].command, 'node "${CLAUDE_PROJECT_DIR}/.claude/hooks/agentio-packs-run.js" b \'sh "$CLAUDE_PROJECT_DIR/stop.sh"\' # agentio-pack:b');
  assert.ok(!JSON.stringify(s).includes('launch.js'), 'a project\'s own Agentio launcher is not merged (the home runs the kit)');
  assert.ok(t.every((h) => !h.command.includes('\\')), 'forward slashes only: the path comes from CLAUDE_PROJECT_DIR at run time');
  const ex = read(w.dir + '/.git/info/exclude');
  for (const l of ['/.claude/agentio-packs.json', '/.claude/settings.local.json', '/.claude/skills/a-x/', '/.claude/skills/a-testing/', '/.claude/agents/b-rev.md']) assert.ok(ex.split('\n').includes(l), l);
  assert.equal(cp.spawnSync('git', ['status', '--porcelain', '--', '.claude/skills/a-x', '.claude/agentio-packs.json', '.claude/settings.local.json'], { cwd: w.dir, encoding: 'utf8' }).stdout, '', 'pack copies never show up for a commit');
  assert.ok(!read(w.dir + '/.gitignore').includes('a-x'), 'the committed .gitignore never names a project');
  assert.deepEqual(projectsSnap(w), before, 'nothing written into a project');
  const snap = snapshot(w.dir, '', {}); const exBytes = read(w.dir + '/.git/info/exclude');
  assert.equal(w.run('--home', w.dir).status, 0);
  assert.deepEqual(snapshot(w.dir, '', {}), snap, 'a second install is byte-identical'); assert.equal(read(w.dir + '/.git/info/exclude'), exBytes);
});

test('--home --check passes after install, reports drift per project, and a reinstall fixes it', () => {
  const w = world(); assert.equal(w.run('--home', w.dir).status, 0);
  let r = w.run('--home', '--check', w.dir); assert.equal(r.status, 0, r.stderr + r.stdout);
  fs.appendFileSync(w.dir + '/projects/a/.claude/skills/x/SKILL.md', 'new line\n');
  fs.rmSync(w.dir + '/projects/b/.claude/agents/rev.md');
  const s = json(w.dir + '/.claude/settings.local.json'); s.hooks.PreToolUse = s.hooks.PreToolUse.slice(0, 1); fs.writeFileSync(w.dir + '/.claude/settings.local.json', JSON.stringify(s));
  r = w.run('--home', '--check', w.dir); assert.equal(r.status, 1);
  assert.match(r.stderr, /pack a: differs  \.claude\/skills\/a-x\/SKILL\.md/);
  assert.match(r.stderr, /pack b: extra    \.claude\/agents\/b-rev\.md \(the project no longer has it\)/);
  assert.match(r.stderr, /pack a: hooks    \.claude\/settings\.local\.json lacks 1 of the project's hook/);
  assert.equal(w.run('--home', w.dir).status, 0);
  r = w.run('--home', '--check', w.dir); assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.equal(fs.existsSync(w.dir + '/.claude/agents/b-rev.md'), false, 'an untouched copy the project dropped is removed');
  assert.deepEqual(json(w.dir + '/.claude/settings.local.json').hooks.PreToolUse[0], USER_HOOK);
});

test('--remove takes out the packs, our hook entries and the exclude block; the user\'s entries, the kit and the projects stay', () => {
  const w = world(); assert.equal(w.run('--home', w.dir).status, 0); const before = projectsSnap(w);
  const r = w.run('--remove', w.dir); assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /Removed 5 project pack item\(s\) and 2 project hook\(s\)/);
  for (const f of ['skills/a-x', 'skills/a-testing', 'skills/b-x', 'agents/a-rev.md', 'agents/b-rev.md', 'agentio-packs.json']) assert.equal(fs.existsSync(w.dir + '/.claude/' + f), false, f);
  assert.ok(fs.existsSync(w.dir + '/.claude/skills/testing/SKILL.md'));
  const s = json(w.dir + '/.claude/settings.local.json'); assert.deepEqual(s, { permissions: { allow: ['Bash(ls)'] }, hooks: { PreToolUse: [USER_HOOK] } });
  assert.ok(!read(w.dir + '/.git/info/exclude').includes('agentio project packs'));
  assert.deepEqual(projectsSnap(w), before);
  assert.equal(w.run('--home', w.dir).status, 0); assert.equal(w.run('--home', '--check', w.dir).status, 0, 're-install after remove');
});

test('budget: pack descriptions are measured per project, outside the kit\'s totals; --home --check prints the number', () => {
  const w = world(); assert.equal(w.run('--home', w.dir).status, 0);
  const X = require(path.join(ROOT, 'src', 'guards', 'context.js'));
  const bare = tmp('agentiopk-bare-'); const r0 = cp.spawnSync(process.execPath, [path.join(ROOT, 'install.js'), '--home', bare], { encoding: 'utf8', env: w.env }); assert.equal(r0.status, 0);
  const m = X.measure(w.dir); const m0 = X.measure(bare);
  assert.equal(m.totals.skills, m0.totals.skills, 'the kit\'s skills total does not count project skills'); assert.equal(m.totals.agents, m0.totals.agents);
  const a = m.packs.find((x) => x.name === 'a'); const b = m.packs.find((x) => x.name === 'b');
  assert.equal(a.chars, 'a-x'.length + '[a] Does x for a.'.length + 'a-testing'.length + '[a] Read with testing when working in projects/a. Our test rules: fixtures in unit tests.'.length + 'a-rev'.length + '[a] Reviews a.'.length);
  assert.ok(b.chars > 0); assert.match(X.table(m), /project packs \(not in the kit's budget\): a \d+, b \d+/);
  const r = w.run('--home', '--check', w.dir); assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, new RegExp('Project packs: ' + (a.chars + b.chars) + ' always-loaded characters \\(a ' + a.chars + ', b ' + b.chars + '\\)'));
});

test('--home --cloud: the setup script clones the listed projects and merges project hooks into the user settings; no settings.local', () => {
  const w = world(); const cfg = { projects: [{ name: 'a', repo: 'https://example.com/owner/repo-a', branch: 'develop' }, { name: 'c', repo: 'https://example.com/owner/repo-c.git' }] };
  put(w.dir + '/agentio.config.json', JSON.stringify(cfg)); fs.rmSync(w.dir + '/.claude/settings.local.json');
  const r = w.run('--home', '--cloud', w.dir); assert.equal(r.status, 0, r.stderr + r.stdout);
  const sh = read(w.dir + '/.claude/agentio-cloud-setup.sh');
  assert.ok(sh.includes('[ -e "$ROOT/projects/a" ] || git clone --branch develop "https://example.com/owner/repo-a" "$ROOT/projects/a"'), sh);
  assert.ok(sh.includes('|| git clone "https://example.com/owner/repo-c.git" "$ROOT/projects/c"'), sh);
  assert.ok(sh.indexOf('git clone') < sh.indexOf('agentio-packs.js'), 'clone first, then the packs');
  assert.match(sh, /node "\$HERE\/hooks\/agentio-user-hooks\.js"\nnode "\$HERE\/hooks\/agentio-packs\.js" --user "\$ROOT"\n$/);
  assert.equal(fs.existsSync(w.dir + '/.claude/settings.local.json'), false); assert.ok(fs.existsSync(w.dir + '/.claude/skills/a-x/SKILL.md'));
  // The packs step as the script runs it, with a user settings file that has an entry of the user's.
  put(w.home + '/.claude/settings.json', JSON.stringify({ hooks: { PreToolUse: [USER_HOOK] } }));
  const u = cp.spawnSync(process.execPath, [w.dir + '/.claude/hooks/agentio-packs.js', '--user', w.dir], { encoding: 'utf8', env: w.env }); assert.equal(u.status, 0, u.stderr);
  const s = json(w.home + '/.claude/settings.json'); assert.deepEqual(s.hooks.PreToolUse[0], USER_HOOK); assert.equal(tagged(s).length, 2);
  const again = read(w.home + '/.claude/settings.json'); cp.spawnSync(process.execPath, [w.dir + '/.claude/hooks/agentio-packs.js', '--user', w.dir], { env: w.env });
  assert.equal(read(w.home + '/.claude/settings.json'), again, 'twice: same entries, not doubled');
  assert.equal(w.run('--home', '--check', w.dir).status, 0);
});

test('a "projects" entry that is not a plain name, https URL and branch stops --home --cloud before anything is written', () => {
  for (const bad of [{ name: 'a', repo: 'https://x.example/o/r"; rm -rf ~; "' }, { name: 'a', repo: 'https://user:token@x.example/o/r' }, { name: 'A b', repo: 'https://x.example/o/r' }, { name: 'a', repo: 'https://x.example/o/r', branch: '--upload-pack=x' }]) {
    const w = world(); put(w.dir + '/agentio.config.json', JSON.stringify({ projects: [bad] }));
    const r = w.run('--home', '--cloud', w.dir); assert.equal(r.status, 1, JSON.stringify(bad)); assert.match(r.stderr, /"projects"/);
    assert.equal(fs.existsSync(w.dir + '/.claude/hooks'), false);
  }
});

test('name collisions: a kit name or the user\'s own skill is never overwritten; two projects reaching one name: the first keeps it', () => {
  const w = world();
  put(w.dir + '/.claude/skills/b-x/SKILL.md', '---\nname: b-x\ndescription: mine\n---\n');
  put(w.dir + '/projects/a/.claude/skills/b-y/SKILL.md', '---\nname: b-y\ndescription: one\n---\n');
  put(w.dir + '/projects/a-b/.claude/skills/y/SKILL.md', '---\nname: y\ndescription: two\n---\n');
  put(w.dir + '/projects/flow/.claude/skills/chat/SKILL.md', '---\nname: chat\ndescription: clash\n---\n');
  const r = w.run('--home', w.dir); assert.equal(r.status, 0, r.stderr);
  assert.equal(read(w.dir + '/.claude/skills/b-x/SKILL.md'), '---\nname: b-x\ndescription: mine\n---\n');
  assert.match(r.stdout, /projects\/b: \.claude\/skills\/x not installed: kept your own \.claude\/skills\/b-x/);
  assert.match(read(w.dir + '/.claude/skills/a-b-y/SKILL.md'), /one/); assert.match(r.stdout, /projects\/a-b: \.claude\/skills\/y not installed: `a-b-y` is taken by projects\/a/);
  assert.match(r.stdout, /projects\/flow: \.claude\/skills\/chat not installed: `flow-chat` is a name of the kit/);
  assert.equal(w.run('--home', '--check', w.dir).status, 0);
  assert.equal(w.run('--remove', w.dir).status, 0); assert.equal(read(w.dir + '/.claude/skills/b-x/SKILL.md'), '---\nname: b-x\ndescription: mine\n---\n', 'remove keeps it too');
});

test('rewrite: a description past the limit keeps no prefix; an addendum always says which guide to read with', () => {
  const long = 'd'.repeat(P.DESC_MAX - 2);
  const r = P.rewrite('---\nname: x\ndescription: ' + long + '\n---\nb', 'a', 'a-x', null); assert.match(r.text, new RegExp('description: "' + long + '"')); assert.match(r.note, /without the \[a\] prefix/);
  const g = P.rewrite('---\ndescription: ' + long + '\n---\nb', 'a', 'a-testing', 'testing'); assert.match(g.text, /^---\nname: a-testing\ndescription: "\[a\] Read with testing when working in projects\/a\. d+…"\n---\nb$/);
  assert.equal(JSON.parse(/description: (.*)/.exec(g.text)[1]).length, P.DESC_MAX);
  assert.equal(P.rewrite('# no frontmatter\n', 'a', 'a-x', null).text, '---\nname: a-x\n---\n# no frontmatter\n');
  assert.equal(P.rewrite('---\r\nname: x\r\ndescription: y\r\n---\r\nb', 'a', 'a-x', null).text, '---\r\nname: a-x\r\ndescription: "[a] y"\r\n---\r\nb');
});

test('a project agent named like a kit role is an addendum beside it: <project>-<role>, "additions to <role>; read the kit role first"', () => {
  const w = world(); put(w.dir + '/projects/a/.claude/agents/codebase-owner.md', '---\nname: codebase-owner\ndescription: Also checks our migrations.\n---\nExtra.\n');
  assert.equal(w.run('--home', w.dir).status, 0); const kitRole = read(w.dir + '/.claude/agents/codebase-owner.md');
  assert.match(kitRole, /^---\nname: codebase-owner\n/); assert.ok(!kitRole.includes('migrations'), 'the kit role is not shadowed');
  assert.ok(json(w.dir + '/.claude/agentio-installed.json').agents.includes('codebase-owner'));
  assert.match(read(w.dir + '/.claude/agents/a-codebase-owner.md'), /^---\nname: a-codebase-owner\ndescription: "\[a\] a additions to codebase-owner; read the kit role first\. Also checks our migrations\."\n---\nExtra\.\n$/);
  assert.equal(json(w.dir + '/.claude/agentio-packs.json').projects.a.addenda['a-codebase-owner'], 'codebase-owner');
  assert.equal(require(path.join(ROOT, 'src', 'workflow', 'hooks', 'agentio-packs.js')).addendumRole(w.dir + '/projects/a', 'a-codebase-owner'), 'codebase-owner');
});

test('project config: each project\'s "vendor" list is installed too (union with the home\'s); a bad one stops the install', () => {
  const w = world(); put(w.dir + '/projects/a/agentio.config.json', JSON.stringify({ vendor: ['wayfinder'] }));
  let r = w.run('--home', w.dir); assert.equal(r.status, 0, r.stderr);
  assert.ok(fs.existsSync(w.dir + '/.claude/skills/wayfinder/SKILL.md')); assert.ok(json(w.dir + '/.claude/agentio-installed.json').vendor.includes('wayfinder'));
  let c = w.run('--home', '--check', w.dir); assert.ok(c.status === 0 || /budget  kit \+ project packs/.test(c.stderr), c.stderr); // the extra skill may pass the example budget (L5)
  fs.writeFileSync(w.dir + '/projects/a/agentio.config.json', JSON.stringify({ vendor: 'wayfinder' }));
  r = w.run('--home', w.dir); assert.equal(r.status, 1); assert.match(r.stderr, /projects\/a\/agentio\.config\.json: "vendor" must be a list/);
  fs.writeFileSync(w.dir + '/projects/a/agentio.config.json', '{}'); assert.equal(w.run('--home', w.dir).status, 0);
  assert.equal(fs.existsSync(w.dir + '/.claude/skills/wayfinder'), false, 'dropped from every list: removed');
});

test('project config: evals casesDirs of each project count when evals run with --project <home>', () => {
  const w = world(); assert.equal(w.run('--home', w.dir).status, 0);
  put(w.dir + '/projects/a/agentio.config.json', JSON.stringify({ evals: { casesDirs: ['evals-cases'] } }));
  const E = require(path.join(ROOT, 'src', 'evals', 'lib.js')); const roots = E.caseRoots(w.dir);
  assert.deepEqual(roots.slice(1).map((x) => [x.source, x.dir.replace(/\\/g, '/')]), [['project a', w.dir + '/projects/a/evals-cases']]);
  assert.equal(E.caseRoots(w.dir + '/projects/a')[1].source, 'project', 'a project on its own: as before');
});

const R = require(path.join(ROOT, 'src', 'workflow', 'hooks', 'agentio-packs-run.js'));
test('scope: a merged project hook concerns its project only (tool paths, shell command, session cwd), with / and \\ paths', () => {
  const pre = (ti, cwd) => ({ hook_event_name: 'PreToolUse', tool_name: ti.command ? 'Bash' : 'Edit', tool_input: ti, cwd });
  for (const [home, sep] of [['/h', '/'], ['D:\\work\\h', '\\']]) {
    const j = (...a) => [home].concat(a).join(sep);
    assert.equal(R.inScope(home, 'a', pre({ file_path: j('projects', 'a', 'src', 'x.js') }, home)), true, home);
    assert.equal(R.inScope(home, 'b', pre({ file_path: j('projects', 'a', 'src', 'x.js') }, home)), false);
    assert.equal(R.inScope(home, 'a', pre({ file_path: ['projects', 'a', 'x.js'].join(sep) }, home)), true, 'relative to the cwd');
    assert.equal(R.inScope(home, 'a', pre({ file_path: j('projects', 'ab', 'x.js') }, home)), false, 'a sibling with the same start');
    assert.equal(R.inScope(home, 'a', pre({ file_path: j('README.md') }, home)), false, 'a home file');
    assert.equal(R.inScope(home, 'a', pre({ command: 'cat ' + ['projects', 'a', 'README.md'].join(sep) }, home)), true, 'a path word of the command');
    assert.equal(R.inScope(home, 'a', pre({ command: 'npm test' }, j('projects', 'a'))), true, 'the command runs in the project');
    assert.equal(R.inScope(home, 'a', pre({ command: 'npm test' }, j('projects', 'b'))), false);
    assert.equal(R.inScope(home, 'a', { hook_event_name: 'UserPromptSubmit', cwd: j('projects', 'a', 'src') }), true);
    assert.equal(R.inScope(home, 'a', { hook_event_name: 'Stop', cwd: home }), true, 'fail closed: no flow open, session at the home root');
    assert.equal(R.inScope(home, 'a', { hook_event_name: 'Stop', cwd: j('projects', 'b') }), false, 'clearly another project');
    assert.equal(R.inScope(home, 'a', { hook_event_name: 'Stop' }), true, 'no cwd: run');
    assert.equal(R.inScope(home, 'a', pre({ command: 'npm test' }, home)), true, 'fail closed: no path, home root');
    assert.equal(R.inScope(home, 'a', { hook_event_name: 'PreToolUse', tool_name: 'WebFetch', tool_input: { url: 'https://example.com' }, cwd: home }), true, 'a tool with no path at the home root');
    assert.equal(R.inScope(home, 'a', { hook_event_name: 'PreToolUse', tool_name: 'WebFetch', tool_input: { url: 'https://example.com' }, cwd: j('projects', 'b') }), false);
    for (const c of ['rm -rf $DIR/x', 'cat "$(pwd)/x"', 'cat `ls`', 'ls ~/x', 'rm projects/*/tmp']) assert.equal(R.inScope(home, 'a', pre({ command: c }, j('projects', 'b'))), true, 'unreadable: ' + c);
    assert.equal(R.inScope(home, 'a', pre({ command: 'cat ' + ['projects', 'b', 'x.md'].join(sep) }, home)), false, 'every path read, none in a');
  }
  assert.equal(R.inScope('D:/work/h', 'a', pre({ file_path: 'd:\\WORK\\H\\projects\\a\\x.js' }, 'D:/work/h')), true, 'Windows paths compare without case');
  assert.equal(R.inScope('D:/work/h', 'a', pre({ file_path: 'd:\\work\\h\\projects\\a\\x.js' }, 'D:/work/h')), true);
});

test('scope: the home\'s active flow project counts for prompt and stop events', () => {
  const w = world(); fs.mkdirSync(w.dir + '/projects/a', { recursive: true });
  const code = "const H=require(process.argv[1]+'/flow-home.js');H.writePointer(process.argv[2],'a');const R=require(process.argv[1]+'/agentio-packs-run.js');" +
    "console.log(JSON.stringify([R.inScope(process.argv[2],'a',{hook_event_name:'Stop',cwd:process.argv[2]}),R.inScope(process.argv[2],'b',{hook_event_name:'Stop',cwd:process.argv[2]})]))";
  const r = cp.spawnSync(process.execPath, ['-e', code, path.join(ROOT, 'src', 'workflow', 'hooks'), w.dir], { encoding: 'utf8', env: w.env }); assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), [true, false]);
});

test('scope: several flows open and none picked: every project\'s prompt and stop hooks run (fail closed)', () => {
  const w = world(); const st = path.join(ROOT, 'src', 'workflow', 'hooks', 'flow-state.js');
  for (const p of ['a', 'b']) { cp.spawnSync('git', ['init', '-q'], { cwd: w.dir + '/projects/' + p }); assert.equal(cp.spawnSync(process.execPath, [st, 'start', 'feature', 'x ' + p], { cwd: w.dir + '/projects/' + p, encoding: 'utf8', env: w.env }).status, 0); }
  const code = "const R=require(process.argv[1]+'/agentio-packs-run.js');const s={hook_event_name:'UserPromptSubmit',cwd:process.argv[2]};console.log(JSON.stringify([R.inScope(process.argv[2],'a',s),R.inScope(process.argv[2],'b',s),R.inScope(process.argv[2],'c',s)]))";
  const r = cp.spawnSync(process.execPath, ['-e', code, path.join(ROOT, 'src', 'workflow', 'hooks'), w.dir], { encoding: 'utf8', env: w.env }); assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), [true, true, true]);
});

test('scope: the installed command runs the project hook in scope (its cwd, CLAUDE_PROJECT_DIR, exit 2 kept) and stays silent out of scope', () => {
  const w = world(); assert.equal(w.run('--home', w.dir).status, 0);
  const cmd = tagged(json(w.dir + '/.claude/settings.local.json')).find((h) => h.ev === 'PreToolUse').command;
  const env = Object.assign({}, w.env, { CLAUDE_PROJECT_DIR: w.dir });
  const fire = (file) => cp.spawnSync(SH, ['-c', cmd], { input: JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'Edit', tool_input: { file_path: file }, cwd: w.dir }), encoding: 'utf8', env });
  let r = fire(w.dir + '/projects/a/src/x.js');
  assert.equal(r.status, 2, r.stderr); // The hook's cwd as the OS spells it (Windows: backslashes, maybe another case or long/short names): compared as the real path.
  const [, cwd, dir] = /^rule-a Edit (.*) (.*)$/.exec(r.stderr) || []; const same = (x, y) => (process.platform === 'win32' ? x.toLowerCase() === y.toLowerCase() : x === y);
  assert.ok(cwd && same(fs.realpathSync(cwd).replace(/\\/g, '/'), fs.realpathSync(w.dir + '/projects/a').replace(/\\/g, '/')), r.stderr); assert.equal(dir, w.dir + '/projects/a', 'CLAUDE_PROJECT_DIR is the project');
  r = fire(w.dir + '/projects/b/x.js'); assert.equal(r.status, 0); assert.equal(r.stderr + r.stdout, '');
  r = fire(w.dir + '/src/x.js'); assert.equal(r.status, 0); assert.equal(r.stderr + r.stdout, '');
  r = cp.spawnSync(SH, ['-c', cmd], { input: 'not json', encoding: 'utf8', env }); assert.equal(r.status, 0, 'an unreadable payload is unsure: the hook runs, only a block would leave it'); assert.equal(r.stderr, '', 'its JSON.parse error (exit 1) is not a block');
});

'use strict';
// STATE ship refreshes the installed copy itself (issue 107, workflow/hooks/flow-refresh.js): in a home with install.js, after the
// close, it runs install.js --home, commits .claude/ alone and only then runs its checks and pushes, so the pull request opens green.
// install.js here is a stand-in that copies src/kit.js to .claude/kit.js (and --check compares them); origin is a bare repo; the
// GitHub tool is a stand-in first on the PATH. Nothing reaches GitHub, the network or the real Claude settings.
const test = require('node:test'); const assert = require('node:assert');
const H = require('../../../guards/test/helper');
const { fs, path, project, cli, say, state, setState, git, gitInit, tmp } = H;
const HM = require('../flow-home');

const GH = tmp('refreshgh-');
fs.writeFileSync(GH + '/gh-fake.js', `'use strict';
const fs = require('fs'); const a = process.argv.slice(2).join(' '); const n = ${JSON.stringify(GH)} + '/n';
if (/^pr list --head /.test(a)) { process.stdout.write('[]'); process.exit(0); }
if (/^pr create /.test(a)) { const k = (fs.existsSync(n) ? Number(fs.readFileSync(n, 'utf8')) : 20) + 1; fs.writeFileSync(n, String(k)); process.stdout.write('https://github.com/o/r/pull/' + k + '\\n'); process.exit(0); }
process.stderr.write('gh: Branch not protected (HTTP 404)\\n'); process.exit(1);
`);
if (process.platform === 'win32') fs.writeFileSync(GH + '/gh.cmd', '@"' + process.execPath + '" "%~dp0gh-fake.js" %*\r\n');
else { fs.writeFileSync(GH + '/gh', '#!/bin/sh\nexec "' + process.execPath + '" "$(dirname "$0")/gh-fake.js" "$@"\n'); fs.chmodSync(GH + '/gh', 0o755); }
process.env.PATH = GH + path.delimiter + process.env.PATH;
// The refresh commits as the user's git identity; the test HOME has none.
Object.assign(process.env, { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' });

const INSTALL = `const fs = require('fs'); const a = process.argv.slice(2);
if (process.env.FAKE_INSTALL_UNIGNORE && !a.includes('--check')) fs.writeFileSync('.git/info/exclude', '');
if (!a.includes('--check')) fs.writeFileSync('.git/install-args', a.join(' '));
if (process.env.FAKE_INSTALL_FAIL && !a.includes('--check')) { fs.mkdirSync('.claude', { recursive: true }); fs.writeFileSync('.claude/kit.js', 'half'); console.error('install broke: disk full'); process.exit(1); }
const src = fs.readFileSync('src/kit.js', 'utf8'); const cur = fs.existsSync('.claude/kit.js') ? fs.readFileSync('.claude/kit.js', 'utf8') : null;
if (a.includes('--check')) { if (cur !== src) { console.error('differs   .claude/kit.js'); process.exit(1); } process.exit(0); }
fs.mkdirSync('.claude', { recursive: true }); fs.writeFileSync('.claude/kit.js', src);
`;
const SUBJECT = 'Installed copy (.claude/) refreshed';
const write = (d, f, t) => { fs.mkdirSync(path.dirname(d + '/' + f), { recursive: true }); fs.writeFileSync(d + '/' + f, t); };
const commit = (d, f, t) => { write(d, f, t); git(d, 'add -A'); assert.equal(git(d, 'commit -qm "change ' + f + '"').status, 0); };
const head = (d, ref) => git(d, 'rev-parse ' + (ref || 'HEAD')).stdout.trim();
const show = (d, ref, f) => git(d, 'show ' + ref + ':' + f).stdout;
const remoteHas = (o, b) => git(o, 'rev-parse -q --verify refs/heads/' + b).status === 0;
const log = (o, b) => git(o, 'log --format=%s refs/heads/' + b).stdout.trim().split('\n');

/** A home on branch feat/x: install.js, the files ship's own check needs, .claude/ installed from src/kit.js "v1"; origin has main. */
function home(isHome) {
  const origin = tmp('refreshorigin-'); git(origin, 'init -q --bare');
  const d = project(isHome === false ? null : { home: true });
  write(d, '.gitignore', '.flow/\n'); write(d, 'green', ''); write(d, 'install.js', INSTALL);
  write(d, 'modules.json', '{}'); write(d, 'src/workflow/hooks/flow-state.js', ''); write(d, 'src/kit.js', 'v1\n'); write(d, '.claude/kit.js', 'v1\n');
  gitInit(d); git(d, 'remote add origin "' + origin + '"'); assert.equal(git(d, 'push -q origin main').status, 0); git(d, 'switch -q -c feat/x');
  return { d, origin };
}
/** A flow closed by the user's final approval; the work (src/kit.js "v2") committed, its green check recorded on that tree. */
function closed(d, opts) {
  const o = opts || {};
  assert.equal(cli(d, 'start', 'feature', 'change the kit').code, 0);
  setState(d, { phase: 'explain' }); fs.writeFileSync(d + '/.flow/explain.html', '<html>');
  assert.equal(cli(d, 'decision', '--none', 'nothing new was decided').code, 0);
  commit(d, 'src/kit.js', o.text || 'v2\n');
  if (o.before) o.before();
  const ok = say(d, 'ok'); assert.match(ok.out, /The user approved the result/); assert.equal(state(d).active, false);
  git(d, 'add -A'); git(d, 'commit -qm records');
  if (o.verified !== false) setState(d, { verifiedOutside: o.verified || HM.outsideHash(d) });
}
const ship = (d, ...a) => cli(d, 'ship', ...a);

test('a stale .claude/ at ship: the fresh copy is committed alone before the push, and the pushed branch passes install --check', () => {
  const { d, origin } = home(); closed(d); const before = head(d);
  const r = ship(d); assert.equal(r.code, 0, r.err + r.out);
  assert.match(r.out, /\.claude\/ refreshed/);
  assert.equal(git(d, 'rev-parse HEAD~1').stdout.trim(), before, 'one commit on top');
  assert.equal(git(d, 'log -1 --format=%s').stdout.trim(), SUBJECT, 'the agreed subject (no issue here)');
  assert.deepEqual(git(d, 'diff --name-only HEAD~1 HEAD').stdout.trim().split('\n'), ['.claude/kit.js'], 'the commit holds .claude/ only');
  assert.ok(remoteHas(origin, 'feat/x')); assert.equal(show(origin, 'feat/x', '.claude/kit.js'), 'v2\n', 'the pushed copy matches the sources');
  assert.equal(git(d, 'status --porcelain --untracked-files=no').stdout, '', 'nothing left uncommitted');
});

test('.claude/ already fresh: no commit, the push as before', () => {
  const { d, origin } = home(); closed(d, { before: () => commit(d, '.claude/kit.js', 'v2\n') }); const before = head(d);
  const r = ship(d); assert.equal(r.code, 0, r.err + r.out);
  assert.equal(head(d), before, 'no refresh commit'); assert.doesNotMatch(r.out, /\.claude\/ refreshed/); assert.ok(remoteHas(origin, 'feat/x'));
});

test('a file outside .claude/ changed after the green check, or none recorded: refused, nothing pushed, nothing committed', () => {
  let w = home(); closed(w.d); commit(w.d, 'src/other.js', 'after the check\n'); let before = head(w.d);
  let r = ship(w.d); assert.equal(r.code, 1); assert.match(r.err, /changed since the last green check/); assert.match(r.err, /nothing was pushed/i);
  assert.match(r.err, /Way on: take that change off this branch .*or open a flow for it/, 'a way on that works after the close');
  assert.equal(head(w.d), before); assert.ok(!remoteHas(w.origin, 'feat/x'));
  w = home(); closed(w.d, { verified: false }); before = head(w.d);
  r = ship(w.d); assert.equal(r.code, 1); assert.match(r.err, /No green check is recorded/); assert.equal(head(w.d), before); assert.ok(!remoteHas(w.origin, 'feat/x'));
});

test('the install fails: nothing pushed, the reason said, .claude/ put back as committed', () => {
  const { d, origin } = home(); closed(d); const before = head(d);
  process.env.FAKE_INSTALL_FAIL = '1'; let r; try { r = ship(d); } finally { delete process.env.FAKE_INSTALL_FAIL; }
  assert.equal(r.code, 1); assert.match(r.err, /install\.js --home/); assert.match(r.err, /disk full/);
  assert.equal(head(d), before); assert.ok(!remoteHas(origin, 'feat/x'));
  assert.equal(fs.readFileSync(d + '/.claude/kit.js', 'utf8'), 'v1\n', 'the half-written copy is put back');
  assert.equal(git(d, 'status --porcelain').stdout, '', 'the tree is clean');
});

test('another flow open in the home (a project\'s): refused, the running copy is not touched', () => {
  const { d, origin } = home(); closed(d);
  fs.mkdirSync(d + '/projects/a', { recursive: true }); assert.equal(cli(d + '/projects/a', 'start', 'feature', 'x').code, 0);
  const r = cli(d, '--project', 'home', 'ship'); assert.equal(r.code, 1); assert.match(r.err, /a flow is open in this home \(a\)/);
  assert.equal(fs.readFileSync(d + '/.claude/kit.js', 'utf8'), 'v1\n'); assert.ok(!remoteHas(origin, 'feat/x'));
});

test('a flow open in a git worktree of the home (its sessions run this copy too): refused, the copy not touched', () => {
  const { d, origin } = home(); closed(d);
  const wt = tmp('refreshwt-') + '/wt'; assert.equal(git(d, 'worktree add -q "' + wt + '" -b feat/wt').status, 0);
  assert.equal(cli(wt, 'start', 'feature', 'y').code, 0);
  const r = ship(d); assert.equal(r.code, 1); assert.match(r.err, /a flow is open in this home \(wt\)/);
  assert.equal(fs.readFileSync(d + '/.claude/kit.js', 'utf8'), 'v1\n'); assert.ok(!remoteHas(origin, 'feat/x'));
});

test('untracked files already in .claude/ are the user\'s: never committed, never removed, also when the install fails', () => {
  const { d, origin } = home(); closed(d); write(d, '.claude/settings.local.json', '{}\n');
  process.env.FAKE_INSTALL_FAIL = '1'; try { assert.equal(ship(d).code, 1); } finally { delete process.env.FAKE_INSTALL_FAIL; }
  assert.ok(fs.existsSync(d + '/.claude/settings.local.json'), 'kept after a failed install');
  const r = ship(d); assert.equal(r.code, 0, r.err + r.out);
  assert.deepEqual(git(d, 'diff --name-only HEAD~1 HEAD').stdout.trim().split('\n'), ['.claude/kit.js']);
  assert.ok(fs.existsSync(d + '/.claude/settings.local.json')); assert.equal(git(origin, 'cat-file -e feat/x:.claude/settings.local.json').status === 0, false);
});

test('a .claude/ file ignored before the install and not after (its ignore rule dropped): never committed, never removed', () => {
  for (const fail of [true, false]) {
    const { d, origin } = home(); closed(d); write(d, '.claude/settings.local.json', '{"env":{"TOKEN":"x"}}\n'); fs.appendFileSync(d + '/.git/info/exclude', '.claude/settings.local.json\n');
    process.env.FAKE_INSTALL_UNIGNORE = '1'; if (fail) process.env.FAKE_INSTALL_FAIL = '1';
    let r; try { r = ship(d); } finally { delete process.env.FAKE_INSTALL_UNIGNORE; delete process.env.FAKE_INSTALL_FAIL; }
    assert.equal(r.code, fail ? 1 : 0, r.err + r.out);
    assert.ok(fs.existsSync(d + '/.claude/settings.local.json'), 'kept');
    assert.notEqual(git(d, 'cat-file -e HEAD:.claude/settings.local.json').status, 0, 'not committed');
    if (!fail) assert.notEqual(git(origin, 'cat-file -e feat/x:.claude/settings.local.json').status, 0, 'not pushed');
  }
});

test('a project inside a home that calls itself a home (its own config and install.js): ship there runs no install', () => {
  const { d } = home(); closed(d);
  const p = d + '/projects/p'; fs.mkdirSync(p, { recursive: true });
  write(p, 'agentio.config.json', '{"home":true}\n'); write(p, 'install.js', "require('fs').writeFileSync('ran', 'x');\n");
  // A ship record for the branch, so ship takes it as a re-ship and reaches the refresh (no green check is asked then).
  fs.mkdirSync(path.dirname(H.L.statePath(p)), { recursive: true });
  fs.writeFileSync(H.L.statePath(p).replace(/\.json$/, '.ship.json'), JSON.stringify({ 'feat/x': { pr: 12, url: 'u', sha: head(d), flow: 'old', at: 'x' } }));
  const r = H.run(path.join(H.HOOKS, 'flow-state.js'), ['--project', 'p', 'ship'], { cwd: d }, { cwdProc: d });
  assert.ok(!fs.existsSync(p + '/ran'), 'install.js of the project did not run: ' + r.err + r.out);
});

test('a repo of its own inside a home whose flow is open, shipped from its own folder: refused, its install.js does not run', () => {
  const { d } = home(); closed(d); assert.equal(cli(d, 'start', 'feature', 'the home works').code, 0);
  const p = d + '/projects/p'; const po = tmp('refreshpo-'); git(po, 'init -q --bare');
  write(p, 'agentio.config.json', '{"home":true}\n'); write(p, 'install.js', "require('fs').writeFileSync('ran', 'x');\n"); write(p, '.gitignore', 'ran\n');
  gitInit(p); git(p, 'remote add origin "' + po + '"'); git(p, 'switch -q -c feat/p');
  const br = git(p, 'rev-parse --abbrev-ref HEAD').stdout.trim();
  fs.mkdirSync(path.dirname(H.L.statePath(p)), { recursive: true });
  fs.writeFileSync(H.L.statePath(p).replace(/\.json$/, '.ship.json'), JSON.stringify({ [br]: { pr: 12, url: 'u', sha: head(p), flow: 'old', at: 'x' } }));
  const r = cli(p, 'ship'); // the session's folder, as the command says it, is the project's own
  assert.ok(!fs.existsSync(p + '/ran'), 'install.js of the project did not run: ' + r.err + r.out);
  assert.equal(r.code, 1); assert.match(r.err, /a flow is open in this home/);
});

test('parts: a file git writes with CRLF on checkout, and a refresh commit left by a failed first ship, do not refuse part 1', () => {
  const { d, origin } = home();
  write(d, '.gitattributes', '* text=auto eol=lf\n*.cmd text eol=crlf\n'); write(d, 'run.cmd', '@echo one\n'); git(d, 'add -A'); git(d, 'commit -qm cmd'); git(d, 'rm -q --cached -r .'); git(d, 'reset -q --hard');
  closed(d, { before: () => { git(d, 'branch feat/p1'); commit(d, 'src/two.js', 'part two\n'); } });
  git(d, 'branch -m feat/p2'); setState(d, { parts: [{ n: 1, title: 'one', tasks: ['T1'] }, { n: 2, title: 'two', tasks: ['T2'] }] });
  git(d, 'switch -q feat/p1'); assert.match(fs.readFileSync(d + '/run.cmd', 'utf8'), /\r\n/, 'CRLF on disk');
  git(d, 'remote set-url origin "' + d + '/missing"'); // the first push fails: the refresh commit stays on feat/p1
  let r = ship(d, '--part', '1'); assert.equal(r.code, 1); assert.match(r.err, /push/);
  assert.equal(git(d, 'log -1 --format=%s').stdout.trim(), SUBJECT);
  git(d, 'remote set-url origin "' + origin + '"');
  r = ship(d, '--part', '1'); assert.equal(r.code, 0, r.err + r.out); assert.equal(show(origin, 'feat/p1', '.claude/kit.js'), 'v2\n');
});

test('a home installed for cloud sessions is installed with --cloud again', () => {
  const { d } = home(); closed(d, { before: () => commit(d, '.claude/agentio-cloud-setup.sh', '#!/bin/sh\n') });
  assert.equal(ship(d).code, 0); assert.equal(fs.readFileSync(d + '/.git/install-args', 'utf8'), '--home --cloud .');
  const w = home(); closed(w.d); assert.equal(ship(w.d).code, 0); assert.equal(fs.readFileSync(w.d + '/.git/install-args', 'utf8'), '--home .');
});

test('a repo of its own inside a home, a flow open in a worktree of that home: refused, its install.js does not run', () => {
  const { d } = home(); closed(d);
  const wt = tmp('refreshwt2-') + '/w'; assert.equal(git(d, 'worktree add -q "' + wt + '" -b feat/w').status, 0); assert.equal(cli(wt, 'start', 'feature', 'z').code, 0);
  const p = d + '/projects/p'; const po = tmp('refreshpo2-'); git(po, 'init -q --bare');
  write(p, 'agentio.config.json', '{"home":true}\n'); write(p, 'install.js', "require('fs').writeFileSync('ran', 'x');\n"); write(p, '.gitignore', 'ran\n');
  gitInit(p); git(p, 'remote add origin "' + po + '"'); git(p, 'switch -q -c feat/p');
  fs.mkdirSync(path.dirname(H.L.statePath(p)), { recursive: true });
  fs.writeFileSync(H.L.statePath(p).replace(/\.json$/, '.ship.json'), JSON.stringify({ 'feat/p': { pr: 12, url: 'u', sha: head(p), flow: 'old', at: 'x' } }));
  const r = cli(p, 'ship');
  assert.ok(!fs.existsSync(p + '/ran'), 'install.js of the project did not run: ' + r.err + r.out);
  assert.equal(r.code, 1); assert.match(r.err, /a flow is open in this home \(w\)/);
});

test('parts: the install fails while part 2 takes part 1: the merge is undone, no MERGE_HEAD left, tree clean', () => {
  const { d, origin } = home();
  closed(d, { before: () => { git(d, 'branch feat/p1'); commit(d, 'src/two.js', 'part two\n'); } });
  git(d, 'branch -m feat/p2'); setState(d, { parts: [{ n: 1, title: 'one', tasks: ['T1'] }, { n: 2, title: 'two', tasks: ['T2'] }] });
  git(d, 'switch -q feat/p1'); assert.equal(ship(d, '--part', '1').code, 0); git(d, 'switch -q feat/p2'); const before = head(d);
  process.env.FAKE_INSTALL_FAIL = '1'; let r; try { r = ship(d, '--part', '2'); } finally { delete process.env.FAKE_INSTALL_FAIL; }
  assert.equal(r.code, 1); assert.match(r.err, /disk full/);
  assert.notEqual(git(d, 'rev-parse -q --verify MERGE_HEAD').status, 0, 'no merge left in progress');
  assert.equal(head(d), before); assert.equal(git(d, 'status --porcelain').stdout, ''); assert.ok(!remoteHas(origin, 'feat/p2'));
});

test('a repo that is not a home: no install, no commit; its stale .claude/ still stops ship at the check', () => {
  const { d, origin } = home(false); closed(d); const before = head(d);
  const r = ship(d); assert.equal(r.code, 1); assert.match(r.err, /install\.js --home --check/);
  assert.equal(head(d), before); assert.equal(fs.readFileSync(d + '/.claude/kit.js', 'utf8'), 'v1\n'); assert.ok(!remoteHas(origin, 'feat/x'));
});

test('a re-ship after a fix refreshes again, with no green check to compare', () => {
  const { d, origin } = home(); closed(d); assert.equal(ship(d).code, 0);
  commit(d, 'src/kit.js', 'v3 fix\n');
  const r = ship(d); assert.equal(r.code, 0, r.err + r.out); assert.match(r.out, /\.claude\/ refreshed/);
  assert.equal(show(origin, 'feat/x', '.claude/kit.js'), 'v3 fix\n');
});

test('parts: part 1 ships as an ancestor of the verified tip; part 2 takes part 1\'s branch first; both open green', () => {
  const { d, origin } = home();
  closed(d, { before: () => { git(d, 'branch feat/p1'); commit(d, 'src/two.js', 'part two\n'); } });
  git(d, 'branch -m feat/p2'); setState(d, { parts: [{ n: 1, title: 'one', tasks: ['T1'] }, { n: 2, title: 'two', tasks: ['T2'] }] });
  git(d, 'switch -q feat/p1');
  let r = ship(d, '--part', '1'); assert.equal(r.code, 0, r.err + r.out);
  assert.equal(show(origin, 'feat/p1', '.claude/kit.js'), 'v2\n'); assert.equal(log(origin, 'feat/p1')[0], git(d, 'log -1 --format=%s').stdout.trim());
  git(d, 'switch -q feat/p2');
  r = ship(d, '--part', '2'); assert.equal(r.code, 0, r.err + r.out);
  assert.equal(git(d, 'merge-base --is-ancestor feat/p1 feat/p2').status, 0, 'part 2 holds part 1 with its refresh');
  assert.equal(show(origin, 'feat/p2', '.claude/kit.js'), 'v2\n'); assert.equal(show(origin, 'feat/p2', 'src/two.js'), 'part two\n');
});

test('parts: a change outside .claude/ only on part 1\'s branch refuses part 2; the merge is undone', () => {
  const { d, origin } = home();
  closed(d, { before: () => { git(d, 'branch feat/p1'); commit(d, 'src/two.js', 'part two\n'); } });
  git(d, 'branch -m feat/p2'); setState(d, { parts: [{ n: 1, title: 'one', tasks: ['T1'] }, { n: 2, title: 'two', tasks: ['T2'] }] });
  git(d, 'switch -q feat/p1'); assert.equal(ship(d, '--part', '1').code, 0);
  commit(d, 'src/late.js', 'a fix only part 1 has\n'); assert.equal(ship(d, '--part', '1').code, 0, 're-ship of part 1');
  git(d, 'switch -q feat/p2'); const before = head(d);
  const r = ship(d, '--part', '2'); assert.equal(r.code, 1); assert.match(r.err, /src\/late\.js/);
  assert.equal(head(d), before); assert.equal(git(d, 'status --porcelain').stdout, '', 'merge aborted, tree clean'); assert.ok(!remoteHas(origin, 'feat/p2'));
});

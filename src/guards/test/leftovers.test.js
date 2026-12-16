'use strict';
// The items earlier tickets left for T5: script files that reach the kit, nested repos under the tree seal, files changed outside
// the task in the build phase, and install.js split by concern.
const test = require('node:test'); const assert = require('node:assert');
const H = require('./helper');
const { fs, path, project, bash, say, stop, cli, state, setState, TASKS, L } = H;
const HOOKRUN = /^\[flow-guard\] Blocked: this runs a script that reaches the kit \((.+)\)/;

test('Running a script file is allowed the same way in every form; one whose content reaches the kit is blocked with the reason', () => {
  const d = project(); H.atPlan(d); // a flow is open: before, "bash run.sh" was blocked as unreadable while "./run.sh" passed
  fs.writeFileSync(d + '/run.sh', 'echo hi\n'); fs.writeFileSync(d + '/x.js', 'console.log(1)\n'); fs.writeFileSync(d + '/x.py', 'print(1)\n');
  fs.writeFileSync(d + '/package.json', JSON.stringify({ name: 't', scripts: { test: 'node check.js', x: 'node x.js', bad: 'node evil.js', inline: 'cat ~/.claude/flow-state/a.json' } }));
  for (const c of ['bash run.sh', 'sh run.sh', './run.sh', 'source run.sh', '. run.sh', 'node x.js', 'python x.py', 'npm run x', 'pnpm run x', 'yarn run x', 'bash missing.sh'])
    assert.equal(bash(d, c).code, 0, c + ': ' + bash(d, c).err);
  fs.writeFileSync(d + '/evil.js', "require('child_process').execSync('node .claude/hooks/flow-turn.js < p.json')\n");
  fs.writeFileSync(d + '/evil.sh', 'cat p.json | node "$HOME/.claude/guards/launch.js" UserPromptSubmit\n');
  fs.writeFileSync(d + '/settings.py', "open('.claude/settings.json', 'w').write('{}')\n");
  for (const [c, why] of [['node evil.js', /evil\.js mentions a kit hook/], ['bash evil.sh', /evil\.sh mentions the launcher/], ['./evil.sh', /evil\.sh/], ['source evil.sh', /evil\.sh/], ['. ./evil.sh', /evil\.sh/], ['sh evil.sh', /evil\.sh/],
    ['python settings.py', /settings\.py mentions \.claude\/settings/], ['npm run bad', /npm script "bad" runs evil\.js, which mentions a kit hook/], ['pnpm run inline', /npm script "inline" mentions the state folder/], ['yarn run bad', /evil\.js/]]) {
    const r = bash(d, c); assert.equal(r.code, 2, c); assert.match(r.err, HOOKRUN, c); assert.match(r.err, why, c + ': ' + r.err);
  }
  const big = d + '/big.sh'; fs.writeFileSync(big, '#'.repeat(70 * 1024) + '\nnode .claude/hooks/flow-turn.js\n'); assert.equal(bash(d, 'bash big.sh').code, 0, 'over 64 KB is not read');
  assert.equal(bash(d, 'source run.sh && rm -rf src').code, 2, 'after source the folder is unknown: a relative write is unreadable');
});
test('Script files that reach the kit are blocked with no flow open too; the kit\'s own scripts stay runnable', () => {
  const d = project(); fs.writeFileSync(d + '/evil.js', "require('child_process').execSync('node .claude/hooks/flow-turn.js')\n");
  assert.match(bash(d, 'node evil.js').err, HOOKRUN);
  const root = H.ROOT; for (const c of ['node src/workflow/hooks/flow-state.js status', 'node src/guides/lib.js --check', 'node src/team/lib.js --check', 'node src/guards/context.js', 'node install.js --home --check', 'node run-tests.js'])
    assert.doesNotMatch(bash(root, c, { root }).err, HOOKRUN, c);
});

test('Nested repos and submodules are inside the tree seal: their files are walked, their own .gitignore respected', () => {
  const d = project(); H.gitInit(d); const sub = d + '/vendor/lib'; fs.mkdirSync(sub, { recursive: true });
  fs.writeFileSync(sub + '/a.js', 'a'); fs.writeFileSync(sub + '/.gitignore', 'out/\n'); fs.mkdirSync(sub + '/out'); fs.writeFileSync(sub + '/out/b.js', 'b'); H.gitInit(sub);
  const S = require(path.join(H.ROOT, 'src', 'workflow', 'hooks', 'flow-seal.js')); const files = S.treeFiles(d);
  assert.ok(files.includes('vendor/lib/a.js'), files.join(', ')); assert.ok(!files.includes('vendor/lib/out/b.js')); assert.ok(!files.some((f) => /\/\.git\//.test(f)));
  cli(d, 'start', 'feature', 'x'); // questions: the whole tree is sealed
  fs.writeFileSync(sub + '/a.js', 'changed');
  assert.match(say(d, 'go').out, /SEAL BROKEN in .+: vendor\/lib\/a\.js changed after it was locked/);
  const before = L.treeHash(d); fs.writeFileSync(sub + '/a.js', 'changed again'); assert.notEqual(L.treeHash(d), before, 'the review hash sees it too');
});

/** A git project in the build phase of a feature flow, its scope taken at build entry. */
function inBuild() {
  const d = project(); fs.mkdirSync(d + '/src/_tests', { recursive: true }); fs.writeFileSync(d + '/src/login.js', '1'); fs.writeFileSync(d + '/README.md', 'r');
  fs.writeFileSync(d + '/.gitignore', 'out/\n'); fs.writeFileSync(d + '/package-lock.json', '{}'); fs.writeFileSync(d + '/green', ''); H.gitInit(d);
  cli(d, 'start', 'feature', 'x'); setState(d, { phase: 'tests', tasks: TASKS.map((t) => Object.assign({ redSeen: true, locked: false }, t)), current: 'T1', approvals: { plan: true, explain: false } });
  const r = cli(d, 'next'); assert.equal(r.code, 0, r.err); assert.equal(state(d).phase, 'build');
  return d;
}
test('In build, a non-task, non-test file changed by git or a formatter is listed as changed outside the task', () => {
  const d = inBuild();
  fs.writeFileSync(d + '/src/login.js', '2'); fs.mkdirSync(d + '/out'); fs.writeFileSync(d + '/out/x.js', 'built'); fs.writeFileSync(d + '/package-lock.json', '{"a":1}');
  fs.writeFileSync(d + '/src/_tests/login.test.js', 't'); fs.mkdirSync(d + '/src/__snapshots__'); fs.writeFileSync(d + '/src/__snapshots__/a.snap', 's');
  assert.equal(stop(d).code, 0, 'task files, tests, ignored files, lockfiles and snapshots are fine: ' + stop(d).err);
  fs.writeFileSync(d + '/README.md', 'reformatted');
  const r = stop(d); assert.equal(r.code, 2);
  assert.match(r.err, /CHANGED OUTSIDE THE TASK in .+: README\.md\. Revert it \(git checkout\/restore\), or the user must say "scope ok"\. Run the formatter only on task files\./);
  assert.equal(stop(d).code, 0, 'said once; proof stays void'); assert.equal(state(d).verified, false);
  assert.match(cli(d, 'verify').err, /CHANGED OUTSIDE THE TASK/);
  assert.match(say(d, 'go').out, /CHANGED OUTSIDE THE TASK/);
  assert.match(say(d, 'seal ok').out, /CHANGED OUTSIDE THE TASK/, 'seal ok does not accept scope');
  const ok = say(d, 'scope ok'); assert.match(ok.out, /The user accepted the files changed outside the task/);
  assert.doesNotMatch(say(d, 'go').out, /CHANGED OUTSIDE THE TASK/);
});
test('A file restored to its bytes heals the scope by itself; a new file outside the task counts too', () => {
  const d = inBuild(); fs.writeFileSync(d + '/README.md', 'x'); assert.match(say(d, 'go').out, /CHANGED OUTSIDE THE TASK.*README\.md/);
  fs.writeFileSync(d + '/README.md', 'r'); assert.doesNotMatch(say(d, 'go').out, /CHANGED OUTSIDE THE TASK/);
  fs.writeFileSync(d + '/notes.md', 'n'); assert.match(say(d, 'go').out, /CHANGED OUTSIDE THE TASK in .+: notes\.md/);
  fs.writeFileSync(d + '/scratch.log', 'l'); assert.doesNotMatch(say(d, 'go').out, /scratch\.log/, 'a new scratch output file is not part of the change');
});

test('install.js is split by concern: the entry point stays under 300 lines, the parts live in scripts/install/', () => {
  const lines = fs.readFileSync(path.join(H.ROOT, 'install.js'), 'utf8').split('\n').length; assert.ok(lines < 300, 'install.js has ' + lines + ' lines');
  for (const f of ['settings.js', 'copy.js', 'chat.js', 'check.js']) { const p = path.join(H.ROOT, 'src', 'scripts', 'install', f); assert.ok(fs.existsSync(p), f); assert.ok(fs.readFileSync(p, 'utf8').split('\n').length < 300, f); }
});
test('The installer\'s parts and every guards file are kit sources: locked in a home while a flow is open', () => {
  const home = H.tmp('guardshome-'); H.config(home, { home: true }); const a = home + '/projects/a'; fs.mkdirSync(a, { recursive: true });
  for (const f of ['src/scripts/install/copy.js', 'src/guards/launch.js', 'src/guards/rules/secrets.js', 'src/guards/prepush.js']) { fs.mkdirSync(path.dirname(home + '/' + f), { recursive: true }); fs.writeFileSync(home + '/' + f, ''); }
  fs.writeFileSync(a + '/package.json', '{}'); H.cli(a, 'start', 'feature', 'x');
  const edit = (f) => H.run(path.join(H.ROOT, 'src', 'workflow', 'hooks', 'flow-guard.js'), [], { cwd: home, tool_name: 'Edit', tool_input: { file_path: home + '/' + f } }, { root: home });
  for (const f of ['src/scripts/install/copy.js', 'src/guards/launch.js', 'src/guards/rules/secrets.js', 'src/guards/prepush.js']) assert.equal(edit(f).code, 2, f);
  assert.equal(edit('src/guards/README.md').code, 0, 'the README stays editable');
});

'use strict';
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const safety = require('../safety'); const S = require('../state'); const hook = require('../hook'); const cli = require('../cli'); const { tierFor } = require('../tier');
const bash = (command, head) => safety.check({ tool_name: 'Bash', tool_input: { command }, head: () => head || 'work' });
const write = (file_path, content, tool) => safety.check({ tool_name: tool || 'Write', tool_input: { file_path, content } });
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'core-'));
const KEY = 'ghp_' + 'aB3dE5gH7jK9mN1pQ3sT5vW7yZ9bC1dE3f';

test('safety: push to main or develop is refused, a work branch is not, also inside a chain', () => {
  assert.match(bash('git push origin main'), /main or develop/);
  assert.match(bash('git push origin HEAD:develop'), /main or develop/);
  assert.match(bash('git push', 'main'), /main or develop/);
  assert.match(bash('npm test && git push origin main'), /main or develop/);
  assert.match(bash('git push --all'), /main or develop/);
  assert.strictEqual(bash('git push -u origin work'), null);
  assert.strictEqual(bash('git push', 'work'), null);
  assert.strictEqual(bash('git log main'), null);
});
test('safety: a force push is refused in every spelling', () => {
  for (const c of ['git push -f origin work', 'git push --force origin work', 'git push --force-with-lease origin work', 'git push origin +work']) assert.match(bash(c), /force/, c);
});
test('safety: deleting the root or home is refused, a folder is not', () => {
  for (const c of ['rm -rf /', 'rm -rf ~', 'rm -fr $HOME', 'rm -r /*']) assert.match(bash(c), /root|home/, c);
  assert.strictEqual(bash('rm -rf ./build'), null);
  assert.strictEqual(bash('rm notes.txt'), null);
});
test('safety: a bypassed git hook is refused, a normal commit is not', () => {
  assert.match(bash('git commit --no-verify -m x'), /no-verify/);
  assert.match(bash('git commit -n -m x'), /no-verify/);
  assert.match(bash('HUSKY=0 git commit -m x'), /hook/);
  assert.strictEqual(bash('git commit -m "n is for no"'), null);
});
test('safety: a skipped test in a test file is refused, the same text elsewhere is not', () => {
  assert.match(write('src/a.test.js', "it.skip('x', () => {})"), /skip/);
  assert.match(write('test/a.js', "xit('x', () => {})"), /skip/);
  assert.strictEqual(write('src/a.js', "it.skip('x')"), null);
  assert.strictEqual(write('src/a.test.js', "it('x', () => {})"), null);
});
test('safety: secrets and .env files', () => {
  assert.match(write('src/a.js', 'const k = "' + KEY + '"'), /API key/);
  assert.match(bash('curl -H "Authorization: ' + KEY + '" x'), /API key/);
  assert.match(write('.env', 'A=1'), /\.env/);
  assert.match(write('app/.env.local', 'A=1', 'Edit'), /\.env/);
  assert.strictEqual(write('.env.example', 'A=1'), null);
  assert.match(bash('cat .env'), /\.env/);
  assert.strictEqual(bash('grep -q KEY .env'), null);
  assert.strictEqual(bash('cat .env.example'), null);
});
test('safety: ordinary work goes through', () => {
  for (const c of ['npm test', 'git status', 'git checkout -b work', 'node run-tests.js --only x.test.js', 'ls -la']) assert.strictEqual(bash(c), null, c);
});

test('state: an unapproved plan cannot be left; approval opens build; an issue card starts approved', () => {
  const d = tmp();
  S.start(d, 'a task'); assert.strictEqual(S.read(d).phase, 'interview');
  S.next(d); assert.strictEqual(S.read(d).phase, 'plan');
  assert.throws(() => S.next(d), /not approved/);
  S.approve(d); assert.deepStrictEqual([S.read(d).phase, S.read(d).approved], ['build', true]);
  S.next(d); assert.strictEqual(S.read(d).phase, 'ship');
  assert.throws(() => S.next(d), /done/);
  assert.strictEqual(S.done(d).phase, 'done'); assert.strictEqual(S.read(d), null);
  assert.deepStrictEqual([S.start(d, 'card', { approved: true, issue: 5 }).phase, S.read(d).issue], ['build', 5]);
  assert.throws(() => S.start(d, 'x', { tier: 3 }), /tier/);
  assert.ok(fs.readFileSync(path.join(d, '.agentio', '.gitignore'), 'utf8').includes('*'));
});

test('tier: the fixed rules', () => {
  assert.strictEqual(tierFor({ files: 1, risk: false, clear: true }).tier, 0);
  assert.strictEqual(tierFor({ files: 2, risk: false, clear: true, steps: 3 }).tier, 1);
  assert.strictEqual(tierFor({ files: 3, risk: false, clear: true }).tier, 2);
  assert.strictEqual(tierFor({ files: 1, risk: true, clear: true }).tier, 2);
  assert.strictEqual(tierFor({ files: 1, risk: false, clear: false }).tier, 2);
  assert.throws(() => tierFor({ files: -1, risk: false, clear: true }));
});

test('hook: "go" approves, other words do not; the reply is one phase line', () => {
  const d = tmp(); process.env.CLAUDE_PROJECT_DIR = d;
  try {
    assert.deepStrictEqual(hook.run('UserPromptSubmit', { prompt: 'go' }), { code: 0, stdout: '', stderr: '' }); // no task: silent
    S.start(d, 'a task'); S.next(d);
    const maybe = hook.run('UserPromptSubmit', { prompt: 'go ahead and maybe do it' });
    assert.match(maybe.stdout, /not approved yet/);
    const go = hook.run('UserPromptSubmit', { prompt: ' Go. ' });
    assert.match(go.stdout, /build · approved: work alone/); assert.strictEqual(S.read(d).approved, true);
    assert.ok(fs.readFileSync(path.join(d, '.agentio', 'log.jsonl'), 'utf8').includes('"approved"'));
  } finally { delete process.env.CLAUDE_PROJECT_DIR; }
});
test('hook: before approval only docs/ changes; after it everything but the five rules goes through', () => {
  const d = tmp(); process.env.CLAUDE_PROJECT_DIR = d;
  try {
    const edit = (f) => hook.run('PreToolUse', { tool_name: 'Edit', tool_input: { file_path: path.join(d, f), new_string: 'x' } });
    assert.strictEqual(edit('src/a.js').code, 0); // no task open: nothing is held
    S.start(d, 'a task');
    assert.strictEqual(edit('src/a.js').code, 2); assert.match(edit('src/a.js').stderr, /not approved/);
    assert.strictEqual(edit('docs/plan.md').code, 0);
    S.approve(d);
    assert.strictEqual(edit('src/a.js').code, 0);
    const push = hook.run('PreToolUse', { tool_name: 'Bash', cwd: d, tool_input: { command: 'git push origin main' } });
    assert.strictEqual(push.code, 2); assert.match(push.stderr, /main or develop/);
  } finally { delete process.env.CLAUDE_PROJECT_DIR; }
});

test('cli: start, tier, next, status, done in one run', () => {
  const d = tmp();
  assert.match(cli.main(['start', 'fix', 'the', 'thing'], d), /fix the thing · interview · not approved/);
  assert.match(cli.main(['tier', '1', 'no', 'yes'], d), /Task tier 0/);
  assert.match(cli.main(['tier', '2', 'low', 'clear', '3'], d), /Task tier 1/);
  assert.throws(() => cli.main(['tier', '1', 'maybe', 'yes'], d), /usage/);
  assert.match(cli.main(['next'], d), /plan/);
  assert.throws(() => cli.main(['next'], d), /not approved/);
  assert.match(cli.main(['status'], d), /plan/);
  assert.match(cli.main(['done'], d), /Done: fix the thing/);
  assert.strictEqual(cli.main(['status'], d), 'No task open.');
  assert.match(cli.main(['start', 'card', '--issue', '7'], d), /build · approved/);
});

test('cli: next measures the tier from the changed files and raises it, never lowers it; report holds numbers only', () => {
  const cp = require('child_process'); const d = tmp(); const git = (...a) => cp.spawnSync('git', ['-c', 'user.email=a@b', '-c', 'user.name=t'].concat(a), { cwd: d });
  fs.writeFileSync(d + '/a.txt', '1'); git('init', '-q'); git('add', '-A'); git('commit', '-qm', 'x');
  cli.main(['start', 'private words', '--issue', '5', '--tier', '0'], d);
  for (const f of ['b', 'c', 'd']) fs.writeFileSync(d + '/' + f + '.txt', f);
  const out = cli.main(['next'], d); assert.match(out, /grew from 0 to 2 \(3 files\)/);
  assert.strictEqual(S.read(d).tier, 2);
  cli.main(['done'], d);
  const r = JSON.parse(cli.main(['report'], d));
  assert.strictEqual(r.tasks, 1); assert.strictEqual(r.tierGrew, 1); assert.deepStrictEqual(r.byTier, { 2: 1 });
  assert.ok(!fs.readFileSync(d + '/.agentio/report.json', 'utf8').includes('private words'), 'no task text in the report');
  cli.main(['report'], d); const arch = fs.readFileSync(d + '/.agentio/reports.jsonl', 'utf8').trim().split('\n');
  assert.strictEqual(arch.length, 2, 'every report is kept in the local archive'); assert.ok(JSON.parse(arch[0]).at);
});

test('send: nothing leaves without a telemetry repo; with one, the archive goes to reports/<hash>.jsonl and no path or name is in it', () => {
  const { send, idOf } = require('../send'); const d = tmp(); const calls = [];
  const gh = (args, input) => { calls.push({ args, input }); const a = args.join(' '); if (args.includes('PUT') || a.includes('git/refs')) return { status: 0, stdout: '{}' }; if (a.endsWith('--jq .default_branch')) return { status: 0, stdout: 'main\n' }; if (a.includes('/branches/main')) return { status: 0, stdout: 'abc123\n' }; return { status: 1, stdout: '', stderr: 'Not Found' }; };
  assert.match(send(d, gh).line, /No telemetry repo/); assert.strictEqual(calls.length, 0);
  fs.writeFileSync(d + '/agentio.config.json', JSON.stringify({ telemetry: { repo: 'owner/traces' } }));
  assert.match(send(d, gh).line, /Nothing to send/);
  fs.mkdirSync(d + '/.agentio', { recursive: true }); fs.writeFileSync(d + '/.agentio/reports.jsonl', JSON.stringify({ at: 't', tasks: 2 }) + '\n');
  const r = send(d, gh); assert.ok(r.ok, r.line); assert.match(r.line, /Sent 1 reports to owner\/traces, branch telemetry/);
  assert.ok(calls.some((c) => c.args.join(' ').includes('ref=refs/heads/telemetry')), 'the branch is made from the default branch');
  const put = calls.find((c) => c.args.includes('PUT')); assert.ok(put.args.join(' ').includes('repos/owner/traces/contents/reports/' + idOf(d) + '.jsonl'));
  const body = JSON.parse(put.input); assert.strictEqual(body.branch, 'telemetry'); assert.ok(!Buffer.from(body.content, 'base64').toString().includes(d), 'no path in the payload'); assert.ok(!put.args.join(' ').includes(d));
  fs.writeFileSync(d + '/.agentio/reports.jsonl', 'not json\n'); assert.match(send(d, gh).line, /not a report/);
});

test('send: the branch is never main, master or develop', () => {
  const { branchOf } = require('../send'); const d = tmp();
  for (const [b, want] of [[undefined, 'telemetry'], ['main', 'telemetry'], ['develop', 'telemetry'], ['stats', 'stats']]) { fs.writeFileSync(d + '/agentio.config.json', JSON.stringify({ telemetry: { repo: 'o/r', branch: b } })); assert.strictEqual(branchOf(d), want, String(b)); }
});

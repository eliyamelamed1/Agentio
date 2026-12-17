'use strict';
const TMP = require('../../../../test/tmp.js');
// Start to end: install into an empty home, then run a toy bug task through every gate.
// The hooks are called the way Claude Code calls them (JSON on stdin); Claude Code itself is not part of this test.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const PACK = path.resolve(__dirname, '..', '..'); // workflow/
const ROOT = path.resolve(PACK, '..', '..');

test('install, then a toy bug task passes every gate and produces the explain and lesson page', () => {
  const home = TMP.make('flowhome-').replace(/\\/g, '/');
  const env = Object.assign({}, process.env, { HOME: home, USERPROFILE: home }); delete env.FLOW_HOOK; delete env.CLAUDE_PROJECT_DIR;
  const dir = TMP.make('flowproj-').replace(/\\/g, '/');
  fs.mkdirSync(dir + '/.claude'); fs.writeFileSync(dir + '/.claude/settings.json', JSON.stringify({ model: 'x', hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo mine' }] }] } }));
  const inst = () => cp.spawnSync(process.execPath, [path.join(ROOT, 'install.js'), dir], { encoding: 'utf8', env });
  assert.equal(inst().status, 0); assert.equal(inst().status, 0); // twice: no duplicates
  const s = JSON.parse(fs.readFileSync(dir + '/.claude/settings.json', 'utf8'));
  assert.equal(s.model, 'x'); assert.equal(s.hooks.Stop.length, 2); assert.equal(s.hooks.PreToolUse.length, 1); assert.equal(s.hooks.UserPromptSubmit.length, 1);
  const H = dir + '/.claude/hooks'; const SK = dir + '/.claude/skills/flow';
  for (const f of [H + '/flow-turn.js', H + '/flow-lib.js', SK + '/SKILL.md', SK + '/build-page.js', SK + '/parts/index.js', SK + '/parts/look.css', SK + '/parts/fonts/Geist-Variable.woff2', SK + '/vendor/mattpocock/LICENSE', SK + '/vendor/mattpocock/tdd/SKILL.md']) assert.ok(fs.existsSync(f), f);

  fs.mkdirSync(dir + '/src/_tests', { recursive: true });
  fs.writeFileSync(dir + '/package.json', JSON.stringify({ name: 'toy', scripts: { test: 'node --test src/_tests/sum.test.js' } }));
  fs.writeFileSync(dir + '/src/sum.js', 'module.exports = (a, b) => a - b;\n');
  for (const a of [['init', '-q'], ['add', '-A'], ['-c', 'user.email=a@b', '-c', 'user.name=t', 'commit', '-qm', 'init']]) if (cp.spawnSync('git', a, { cwd: dir }).status !== 0) break;
  const penv = Object.assign({}, env, { CLAUDE_PROJECT_DIR: dir });
  const hook = (name, input) => { const r = cp.spawnSync(process.execPath, [H + '/' + name], { input: JSON.stringify(Object.assign({ cwd: dir }, input)), encoding: 'utf8', env: penv }); return { code: r.status, out: r.stdout, err: r.stderr }; };
  const cli = (...a) => { const r = cp.spawnSync(process.execPath, [H + '/flow-state.js', ...a], { cwd: dir, encoding: 'utf8', env: penv }); return { code: r.status, out: r.stdout, err: r.stderr }; };
  const tdir = home + '/.claude/projects/-e2e'; fs.mkdirSync(tdir, { recursive: true }); fs.writeFileSync(tdir + '/test-session.jsonl', JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: 'ok' }] } }) + '\n');
  const say = (prompt) => hook('flow-turn.js', { hook_event_name: 'UserPromptSubmit', session_id: 'test-session', transcript_path: tdir + '/test-session.jsonl', prompt }); // a real prompt names Claude's own transcript
  const edit = (file) => hook('flow-guard.js', { tool_name: 'Edit', tool_input: { file_path: dir + '/' + file } });
  const stop = () => hook('flow-proof.js', { hook_event_name: 'Stop' });
  const st = () => JSON.parse(fs.readFileSync(dir + '/.flow/state.json', 'utf8'));

  assert.match(say('sum(2, 3) returns -1, fix it').out, /start the flow by yourself/);
  assert.equal(cli('start', 'bug', 'sum returns a - b').code, 0);
  assert.match(say('go').out, /1 Interview \(Current\)/);                 // every type starts with the interview
  assert.match(cli('next').err, /interviewing the user/);
  fs.writeFileSync(dir + '/.flow/questions.html', '<html></html>'); assert.equal(cli('asked').code, 0);
  say('Read-back: right · Cause: the minus sign'); assert.equal(cli('next').code, 0); // → reproduce
  assert.match(say('go').out, /2 Reproduce \(Current\)/);
  assert.equal(edit('src/sum.js').code, 2);                                   // no fix before the cause and a test
  fs.writeFileSync(dir + '/.flow/tasks.json', JSON.stringify([{ id: 'T1', title: 'sum adds', files: ['src/sum.js'], tests: ['src/_tests/sum.test.js'] }]));
  assert.equal(cli('next').code, 0);                                          // → tests
  assert.equal(edit('src/sum.js').code, 2);
  assert.equal(edit('src/_tests/sum.test.js').code, 0);
  fs.writeFileSync(dir + '/src/_tests/sum.test.js', "require('node:test')('adds', () => require('node:assert').equal(require('../sum.js')(2, 3), 5));\n");
  { const r = cli('red'); assert.equal(r.code, 0, r.err + r.out); }
  assert.equal(edit('src/_tests/sum.test.js').code, 2);                       // locked
  assert.equal(cli('next').code, 0);                                          // → build
  assert.equal(stop().code, 2);                                               // cannot say done on red
  assert.equal(edit('src/sum.js').code, 0);
  fs.writeFileSync(dir + '/src/sum.js', 'module.exports = (a, b) => a + b;\n');
  assert.equal(stop().code, 0);                                               // green
  assert.match(fs.readFileSync(dir + '/.flow/VERIFY.md', 'utf8'), /RESULT: GREEN/);
  assert.equal(cli('next').code, 0);                                          // → verify
  assert.equal(cli('next').code, 0, 'verified by the stop hook on the same files'); // → review
  assert.match(cli('next').err, /REVIEW\.md/);
  // A fresh reviewer sub-agent writes the review (its tool call carries agent_id, as the hooks reference says) and signs the tree it read.
  const hash = /^code ([0-9a-f]+)$/m.exec(cli('hash').out)[1];
  const review = 'Reviewer: codebase-owner\nModel: sonnet\nI did not write this.\nReviewed: code ' + hash + '\nRESULT: PASS\n## Fixed\n## Skipped\n- name of the test — reason: style only\n';
  assert.equal(hook('flow-guard.js', { hook_event_name: 'PreToolUse', tool_name: 'Write', tool_input: { file_path: dir + '/.flow/REVIEW.md', content: review }, agent_id: 'agent-rev1', agent_type: 'codebase-owner' }).code, 0);
  fs.writeFileSync(dir + '/.flow/REVIEW.md', review);
  { const r = cli('next'); assert.equal(r.code, 0, r.err); assert.match(r.out, /strong mode/); } // → retro, the author (main) did not review
  fs.writeFileSync(dir + '/.flow/RETRO.md', '- Reproduce with a failing test before touching the code.\n');
  assert.match(cli('next').err, /no decision record yet/);                     // decisions are kept: one record, or "none"
  assert.equal(cli('decision', '--none', 'a bug fix: nothing new was decided').code, 0);
  assert.match(cli('next').err, /\.flow\/PACE\.md is missing/);                // how can the next flow be faster: a pace record, or "none"
  assert.equal(cli('pace', '--none', 'a one-line bug fix').code, 0);
  assert.match(cli('next').err, /no green full run after the flow's records/); // the stats record landed in retro: a full run after it
  assert.equal(cli('verify').code, 0);
  assert.equal(cli('next').code, 0);                                          // → explain
  assert.match(say('status?').out, /NEED YOU: check the explain page/);
  fs.copyFileSync(path.join(PACK, 'skills/flow/test/fixtures/explain.json'), dir + '/.flow/explain.json');
  const page = cp.spawnSync(process.execPath, [SK + '/build-page.js', 'explain'], { cwd: dir, encoding: 'utf8', env: penv });
  assert.equal(page.status, 0, page.stderr);
  const html = fs.readFileSync(dir + '/.flow/explain.html', 'utf8'); assert.match(html, /LESSON/); assert.match(html, /quiz/);
  assert.match(cli('next').err, /waits for the user/);
  assert.equal(st().active, true);
  say('/flow ok');
  assert.equal(st().active, false); assert.equal(st().approvals.explain, true);
  assert.equal(edit('src/anything.js').code, 0);                              // hooks are quiet again

  assert.equal(cp.spawnSync(process.execPath, [path.join(ROOT, 'install.js'), '--remove', dir], { encoding: 'utf8', env }).status, 0);
  const s2 = JSON.parse(fs.readFileSync(dir + '/.claude/settings.json', 'utf8'));
  assert.deepEqual(s2.hooks, { Stop: [{ hooks: [{ type: 'command', command: 'echo mine' }] }] });
});

test('install keeps other hooks, even in a shared group, and refuses a broken settings.json before copying', () => {
  const home = TMP.make('flowhome-').replace(/\\/g, '/');
  const env = Object.assign({}, process.env, { HOME: home, USERPROFILE: home });
  const inst = (repo, ...a) => cp.spawnSync(process.execPath, [path.join(ROOT, 'install.js'), ...a, repo], { encoding: 'utf8', env });
  const repo = TMP.make('flowproj-').replace(/\\/g, '/'); fs.mkdirSync(repo + '/.claude');
  const mine = { hooks: [{ type: 'command', command: 'node workflow-guard.js' }, { type: 'command', command: 'node mine.js' }] };
  fs.writeFileSync(repo + '/.claude/settings.json', '\uFEFF' + JSON.stringify({ hooks: { PreToolUse: [mine] } }));
  assert.equal(inst(repo).status, 0); assert.equal(inst(repo, '--remove').status, 0);
  assert.deepEqual(JSON.parse(fs.readFileSync(repo + '/.claude/settings.json', 'utf8')).hooks.PreToolUse, [mine]);
  for (const bad of ['null', '{"hooks":{"Stop":{}}}', '{oops']) {
    const r2 = TMP.make('flowproj-'); fs.mkdirSync(r2 + '/.claude'); fs.writeFileSync(r2 + '/.claude/settings.json', bad);
    const r = inst(r2);
    assert.equal(r.status, 1, bad); assert.equal(fs.existsSync(r2 + '/.claude/hooks'), false, 'nothing copied for ' + bad);
  }
});

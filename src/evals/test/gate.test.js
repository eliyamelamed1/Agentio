'use strict';
// The retro gate (evals/gate.js): a retro rule that makes any Level 1 case worse is rolled back. It runs Level 1 before (cached out of
// the repo) and after; a worse case or a cost over budget restores ONLY the skill files this retro changed and keeps the rejected text.
const test = require('node:test'); const assert = require('node:assert');
const H = require('./helper');
const { fs, path, node, kitCopy, dropLines, ROOT } = H;
const REVIEW = 'src/workflow/skills/flow/review.md'; // the source: the gate scores what the sources install, not .claude/

test('A retro edit that drops a checklist line is rolled back: the case is named, only that file is restored, the text is kept', { timeout: 600000 }, () => {
  const k = kitCopy({ git: true }); const orig = fs.readFileSync(k + '/' + REVIEW, 'utf8');
  // Before the retro: the build changed a skill file and a code file. The engine snapshots the skill text when retro begins.
  fs.appendFileSync(k + '/src/guides/testing/SKILL.md', '\n- A build-phase line the gate must not touch.\n'); fs.writeFileSync(k + '/notes.txt', 'build output\n');
  const snap = H.tmp('evalssnap-') + '/base.json';
  assert.equal(node('src/evals/gate.js', ['--snapshot', snap], { base: k }).code, 0);
  // The retro: one harmless line in SKILL.md, one weakening edit in review.md.
  fs.appendFileSync(k + '/src/workflow/skills/flow/SKILL.md', '\n- Read the lessons twice.\n'); dropLines(k + '/' + REVIEW, '[plan-blast]');
  const weakened = fs.readFileSync(k + '/' + REVIEW, 'utf8');
  const r = node('src/evals/gate.js', ['--since', 'HEAD', '--base', snap, '--flow', k + '/.flow'], { base: k });
  assert.equal(r.code, 1, r.out + r.err);
  assert.match(r.out, /^\[evals-gate\] A retro rule made 1 case worse: plan-missing-blast-radius \(covered → missed\)\.$/m);
  assert.match(r.out, /^Rolled back to the text before this retro: src\/workflow\/skills\/flow\/SKILL\.md, src\/workflow\/skills\/flow\/review\.md\. The rejected text is in \.flow\/rejected-rule\.md\.$/m);
  assert.equal(fs.readFileSync(k + '/' + REVIEW, 'utf8'), orig, 'review.md is back');
  assert.doesNotMatch(fs.readFileSync(k + '/src/workflow/skills/flow/SKILL.md', 'utf8'), /Read the lessons twice/, 'every file of this retro goes back with it');
  assert.match(fs.readFileSync(k + '/src/guides/testing/SKILL.md', 'utf8'), /A build-phase line the gate must not touch/, 'a change from before the retro stays');
  assert.equal(fs.readFileSync(k + '/notes.txt', 'utf8'), 'build output\n', 'a file that is not skill text is never touched');
  const rej = fs.readFileSync(k + '/.flow/rejected-rule.md', 'utf8');
  assert.match(rej, /^## src\/workflow\/skills\/flow\/review\.md$/m); assert.match(rej, /^- removed: .*\[plan-blast\]/m); assert.match(rej, /^\+ added: - Read the lessons twice\.$/m);
  assert.ok(weakened.length < orig.length);
  // Run again: nothing of this retro is left, so nothing to check.
  const again = node('src/evals/gate.js', ['--since', 'HEAD', '--base', snap, '--flow', k + '/.flow'], { base: k }); assert.equal(again.code, 0, again.out);
  assert.match(again.out, /^\[evals-gate\] No skill text changed in this retro: nothing to check\.$/m);
});

test('A retro edit that keeps or improves every case stays; the "before" run is cached out of the repo', { timeout: 600000 }, () => {
  const k = kitCopy({ git: true }); const snap = H.tmp('evalssnap-') + '/base.json';
  node('src/evals/gate.js', ['--snapshot', snap], { base: k });
  fs.appendFileSync(k + '/' + REVIEW, '\n- One more harmless line.\n');
  let r = node('src/evals/gate.js', ['--since', 'HEAD', '--base', snap, '--flow', k + '/.flow'], { base: k });
  assert.equal(r.code, 0, r.out + r.err); assert.match(r.out, /^\[evals-gate\] Kept: no case is worse and the cost is within budget \(\d+ cases\)\.$/m);
  assert.match(fs.readFileSync(k + '/' + REVIEW, 'utf8'), /One more harmless line/);
  const cache = path.join(H.HOME, '.claude', 'flow-state', 'evals-cache'); assert.ok(fs.readdirSync(cache).length >= 1, 'cached under the flow state');
  r = node('src/evals/gate.js', ['--since', 'HEAD', '--base', snap, '--flow', k + '/.flow'], { base: k }); assert.match(r.out, /before: cached/);
});

test('--since <ref> alone: skill text changed since the ref is checked and restored to the ref\'s content', { timeout: 600000 }, () => {
  const k = kitCopy({ git: true });
  dropLines(k + '/' + REVIEW, '[plan-coverage]'); fs.writeFileSync(k + '/notes.txt', 'x\n');
  const r = node('src/evals/gate.js', ['--since', 'HEAD'], { base: k }); assert.equal(r.code, 1, r.out);
  assert.match(r.out, /plan-promise-without-task \(covered → missed\)/);
  assert.equal(fs.readFileSync(k + '/' + REVIEW, 'utf8'), H.git(k, 'show HEAD:' + REVIEW).stdout);
  assert.ok(fs.existsSync(k + '/notes.txt'));
});

test('The engine wires the gate into retro: a kit repo with evals/gate.js cannot leave retro while the gate reports a regression', () => {
  // A toy project standing in for a kit repo: its evals/gate.js is a stub that records how it was called and answers as told.
  const W = require(path.join(ROOT, 'src', 'workflow', 'hooks', 'test', 'helper.js'));
  const d = W.project(); fs.mkdirSync(d + '/src/evals', { recursive: true }); fs.mkdirSync(d + '/.flow', { recursive: true });
  fs.writeFileSync(d + '/src/evals/gate.js', "const fs=require('fs');fs.appendFileSync('gate-calls.txt',process.argv.slice(2).join(' ')+'\\n');if(process.argv.includes('--snapshot'))fs.writeFileSync(process.argv[process.argv.indexOf('--snapshot')+1],'{}');if(fs.existsSync('regress')){console.log('[evals-gate] A retro rule made 1 case worse: x (covered → missed).');process.exit(1)}console.log('[evals-gate] Kept.')");
  assert.equal(W.cli(d, 'start', 'research', 'r').code, 0); W.setState(d, { phase: 'review' });
  fs.writeFileSync(d + '/.flow/REVIEW.md', 'x'); // the review gate is not under test: move on as the engine would
  W.setState(d, { phase: 'retro' });
  fs.writeFileSync(d + '/.flow/RETRO.md', '- a lesson\n'); assert.equal(W.cli(d, 'decision', '--none', 'nothing decided').code, 0); assert.equal(W.cli(d, 'pace', '--none', 'not under test').code, 0);
  fs.writeFileSync(d + '/regress', '');
  let r = W.cli(d, 'next'); assert.equal(r.code, 1, r.out);
  assert.match(r.err, /^\[flow-state\] Cannot leave "retro": the evals gate rolled the retro's rule change back:\n\[evals-gate\] A retro rule made 1 case worse: x \(covered → missed\)\./m);
  const calls = fs.readFileSync(d + '/gate-calls.txt', 'utf8');
  assert.match(calls, /^--snapshot \S+\.retro-base\.json$/m, 'no snapshot was taken when retro began (state patched), so the engine takes it now');
  assert.match(calls, /^--since HEAD --base \S+\.retro-base\.json --flow \S+\/\.flow$/m);
  fs.rmSync(d + '/regress'); r = W.cli(d, 'next'); assert.equal(r.code, 0, r.err); assert.match(r.out, /Now in: Explain/);
});

test('Entering retro snapshots the skill text (only in a repo that has evals/gate.js); a repo without it never runs a gate', () => {
  const W = require(path.join(ROOT, 'src', 'workflow', 'hooks', 'test', 'helper.js'));
  const plain = W.project(); assert.equal(W.cli(plain, 'start', 'research', 'r').code, 0); W.setState(plain, { phase: 'retro' });
  fs.mkdirSync(plain + '/.flow', { recursive: true }); fs.writeFileSync(plain + '/.flow/RETRO.md', '- a\n'); W.cli(plain, 'decision', '--none', 'n'); W.cli(plain, 'pace', '--none', 'n');
  assert.equal(W.cli(plain, 'next').code, 0, 'no evals/gate.js: no gate');
  assert.equal(fs.existsSync(W.L.statePath(plain).replace(/\.json$/, '.retro-base.json')), false);
});

test('Editing only the SOURCE review.md (workflow/skills/flow/review.md) to drop a covering line is rolled back', { timeout: 600000 }, () => {
  const k = kitCopy({ git: true }); const src = 'src/workflow/skills/flow/review.md'; const orig = fs.readFileSync(k + '/' + src, 'utf8');
  dropLines(k + '/' + src, '[plan-blast]');
  const r = node('src/evals/gate.js', ['--since', 'HEAD'], { base: k }); assert.equal(r.code, 1, r.out + r.err);
  assert.match(r.out, /plan-missing-blast-radius \(covered → missed\)/);
  assert.equal(fs.readFileSync(k + '/' + src, 'utf8'), orig);
});

test('Changed wording of a line that covers a case is allowed, and listed', { timeout: 600000 }, () => {
  const k = kitCopy({ git: true }); const src = k + '/src/workflow/skills/flow/review.md'; const s = fs.readFileSync(src, 'utf8');
  fs.writeFileSync(src, s.replace('> - correctness and edge cases [code-edge]', '> - correctness at every edge and boundary [code-edge]'));
  const r = node('src/evals/gate.js', ['--since', 'HEAD'], { base: k }); assert.equal(r.code, 0, r.out + r.err);
  assert.match(r.out, /^Changed wording \(allowed\) of lines that cover: code-boundary-off-by-one; re-run Level 2 for them before a release\.$/m);
});

'use strict';
// The retro gate (evals/gate.js): a retro rule that makes any Level 1 case worse is rolled back. It runs Level 1 before (cached out of
// the repo) and after; a worse case or a cost over budget restores ONLY the skill files this retro changed and keeps the rejected text.
const test = require('node:test'); const assert = require('node:assert');
const H = require('./helper');
const { fs, path, node, kitCopy, dropLines, ROOT } = H;
const REVIEW = 'src/guides/task-definition/SKILL.md'; // a source with a covering line [def-acceptance]: the gate scores what the sources install, not .claude/

test('A retro edit that drops a checklist line is rolled back: the case is named, only that file is restored, the text is kept', { timeout: 600000 }, () => {
  const k = kitCopy({ git: true }); const orig = fs.readFileSync(k + '/' + REVIEW, 'utf8');
  // Before the retro: the build changed a skill file and a code file. The engine snapshots the skill text when retro begins.
  fs.appendFileSync(k + '/src/guides/testing/SKILL.md', '\n- A build-phase line the gate must not touch.\n'); fs.writeFileSync(k + '/notes.txt', 'build output\n');
  const snap = H.tmp('evalssnap-') + '/base.json';
  assert.equal(node('src/evals/gate.js', ['--snapshot', snap], { base: k }).code, 0);
  // The retro: one harmless line in SKILL.md, one weakening edit in the task-definition guide.
  fs.appendFileSync(k + '/src/workflow/skills/flow/SKILL.md', '\n- Read the lessons twice.\n'); dropLines(k + '/' + REVIEW, '[def-acceptance]');
  const weakened = fs.readFileSync(k + '/' + REVIEW, 'utf8');
  const r = node('src/evals/gate.js', ['--since', 'HEAD', '--base', snap, '--flow', k + '/.agentio'], { base: k });
  assert.equal(r.code, 1, r.out + r.err);
  assert.match(r.out, /^\[evals-gate\] A retro rule made 1 case worse: plan-no-acceptance \(covered → missed\)\.$/m);
  assert.match(r.out, /^Rolled back to the text before this retro: src\/guides\/task-definition\/SKILL\.md, src\/workflow\/skills\/flow\/SKILL\.md. The rejected text is in \.agentio\/rejected-rule\.md\.$/m);
  assert.equal(fs.readFileSync(k + '/' + REVIEW, 'utf8'), orig, 'the guide is back');
  assert.doesNotMatch(fs.readFileSync(k + '/src/workflow/skills/flow/SKILL.md', 'utf8'), /Read the lessons twice/, 'every file of this retro goes back with it');
  assert.match(fs.readFileSync(k + '/src/guides/testing/SKILL.md', 'utf8'), /A build-phase line the gate must not touch/, 'a change from before the retro stays');
  assert.equal(fs.readFileSync(k + '/notes.txt', 'utf8'), 'build output\n', 'a file that is not skill text is never touched');
  const rej = fs.readFileSync(k + '/.agentio/rejected-rule.md', 'utf8');
  assert.match(rej, /^## src\/guides\/task-definition\/SKILL\.md$/m); assert.match(rej, /^- removed: .*\[def-acceptance\]/m); assert.match(rej, /^\+ added: - Read the lessons twice\.$/m);
  assert.ok(weakened.length < orig.length);
  // Run again: nothing of this retro is left, so nothing to check.
  const again = node('src/evals/gate.js', ['--since', 'HEAD', '--base', snap, '--flow', k + '/.agentio'], { base: k }); assert.equal(again.code, 0, again.out);
  assert.match(again.out, /^\[evals-gate\] No skill text changed in this retro: nothing to check\.$/m);
});

test('A retro edit that keeps or improves every case stays; the "before" run is cached out of the repo', { timeout: 600000 }, () => {
  const k = kitCopy({ git: true }); const snap = H.tmp('evalssnap-') + '/base.json';
  node('src/evals/gate.js', ['--snapshot', snap], { base: k });
  fs.appendFileSync(k + '/' + REVIEW, '\n- One more harmless line.\n');
  let r = node('src/evals/gate.js', ['--since', 'HEAD', '--base', snap, '--flow', k + '/.agentio'], { base: k });
  assert.equal(r.code, 0, r.out + r.err); assert.match(r.out, /^\[evals-gate\] Kept: no case is worse and the cost is within budget \(\d+ cases\)\.$/m);
  assert.match(fs.readFileSync(k + '/' + REVIEW, 'utf8'), /One more harmless line/);
  const cache = path.join(H.HOME, '.claude', 'agentio-state', 'evals-cache'); assert.ok(fs.readdirSync(cache).length >= 1, 'cached under the flow state');
  r = node('src/evals/gate.js', ['--since', 'HEAD', '--base', snap, '--flow', k + '/.agentio'], { base: k }); assert.match(r.out, /before: cached/);
});

test('--since <ref> alone: skill text changed since the ref is checked and restored to the ref\'s content', { timeout: 600000 }, () => {
  const k = kitCopy({ git: true });
  dropLines(k + '/' + REVIEW, '[def-acceptance]'); fs.writeFileSync(k + '/notes.txt', 'x\n');
  const r = node('src/evals/gate.js', ['--since', 'HEAD'], { base: k }); assert.equal(r.code, 1, r.out);
  assert.match(r.out, /plan-no-acceptance \(covered → missed\)/);
  assert.equal(fs.readFileSync(k + '/' + REVIEW, 'utf8'), H.git(k, 'show HEAD:' + REVIEW).stdout);
  assert.ok(fs.existsSync(k + '/notes.txt'));
});

test('Editing only the SOURCE guide (guides/task-definition/SKILL.md) to drop a covering line is rolled back', { timeout: 600000 }, () => {
  const k = kitCopy({ git: true }); const src = REVIEW; const orig = fs.readFileSync(k + '/' + src, 'utf8');
  dropLines(k + '/' + src, '[def-acceptance]');
  const r = node('src/evals/gate.js', ['--since', 'HEAD'], { base: k }); assert.equal(r.code, 1, r.out + r.err);
  assert.match(r.out, /plan-no-acceptance \(covered → missed\)/);
  assert.equal(fs.readFileSync(k + '/' + src, 'utf8'), orig);
});

test('Changed wording of a line that covers a case is allowed, and listed', { timeout: 600000 }, () => {
  const k = kitCopy({ git: true }); const src = k + '/src/guides/architecture/SKILL.md'; const s = fs.readFileSync(src, 'utf8');
  fs.writeFileSync(src, s.replace('each with a way back', 'every one with a way back'));
  const r = node('src/evals/gate.js', ['--since', 'HEAD'], { base: k }); assert.equal(r.code, 0, r.out + r.err);
  assert.match(r.out, /^Changed wording \(allowed\) of lines that cover: code-migration-no-rollback; re-run Level 2 for them before a release\.$/m);
});

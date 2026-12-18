'use strict';
// Kit merges (issue 139; the owner's decision of 18 Dec): kit changes merge by themselves when green, .claude/ included (CI fails a
// copy that differs from what install.js builds). Only the guards of the guards stay the owner's: .github/ (and the other CI and secret
// files of the safety list), install.js, the merge scripts (src/scripts/board/), the safety list's own source (flow-owner.js, moved out
// of flow-lib.js so engine changes merge by themselves), and the guard rules for secrets, force pushes and pushes to main/develop.
// The pull request body lists every kit file the merge touches, so the owner sees it after the fact.
const test = require('node:test'); const assert = require('node:assert'); const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..', '..', '..');
const O = require('../flow-owner');
const L = require('../flow-lib');
const A = require(path.join(ROOT, 'src', 'scripts', 'board', 'auto-merge.js'));
const SH = require('../flow-ship');

const AUTO = ['.claude/skills/flow/BOARD.md', '.claude/hooks/flow-turn.js', 'src/workflow/hooks/flow-lib.js', 'src/workflow/hooks/flow-turn.js',
  'run-tests.js', 'src/scripts/test-map.js', 'src/guards/rules/no-bypass.js', 'src/guards/launch.js', 'src/workflow/skills/flow/SKILL.md', 'docs/guide.html'];
const OWNER = ['.github/workflows/auto-merge.yml', 'install.js', 'src/scripts/board/auto-merge.js', 'src/scripts/board/data.js',
  'src/workflow/hooks/flow-owner.js', 'src/guards/rules/secrets.js', 'src/guards/rules/force-push.js', 'src/guards/rules/push-main.js', '.env', 'agentio.config.json'];

test('Kit merges: when a pull request changes kit files, should merge by itself; a guard of the guards waits for the owner', () => {
  for (const f of AUTO) assert.equal(O.ownerMerges(f), false, f);
  for (const f of OWNER) assert.equal(O.ownerMerges(f), true, f);
  assert.equal(L.ownerMerges, O.ownerMerges, 'one list: flow-lib passes it on');
  assert.equal(L.SAFETY_FILES, O.SAFETY_FILES);
  assert.equal(SH.CHECKER('src/workflow/hooks/flow-lib.js'), false); assert.equal(SH.CHECKER('install.js'), true);
  const pr = { base: { ref: 'develop', repo: { full_name: 'o/r' } }, head: { repo: { full_name: 'o/r' } }, labels: [{ name: 'auto-merge' }], mergeable_state: 'clean' };
  assert.equal(A.decide(pr, AUTO, 'develop').action, 'merge');
  for (const f of OWNER) assert.equal(A.decide(pr, AUTO.concat(f), 'develop').action, 'skip', f);
});

test('Kit merges: when the pull request changes kit files, should list them in its body', () => {
  const lines = SH.kitLines(['src/app.js', '.claude/hooks/flow-turn.js', 'src/workflow/hooks/flow-lib.js', 'README.md']);
  assert.ok(lines.some((l) => /kit files/i.test(l)));
  assert.ok(lines.includes('- .claude/hooks/flow-turn.js') && lines.includes('- src/workflow/hooks/flow-lib.js'));
  assert.ok(!lines.includes('- src/app.js') && !lines.includes('- README.md'));
  assert.deepEqual(SH.kitLines(['src/app.js']), []);
});

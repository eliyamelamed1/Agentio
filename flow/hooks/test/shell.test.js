'use strict';
// The shell check in flow-guard: commands the reviewer found wrongly blocked or wrongly allowed.
const test = require('node:test'); const assert = require('node:assert');
const { project, bash, at, state, setState } = require('./helper');
const PLAN_OK = ['grep "=>" src', 'grep -rn "<Button>Save" src', 'node -e "[1].map(x=>x)"', 'npm test > out.txt', 'npm test 2>&1 | tail -5', 'ls > ~/out.txt',
  'npm test | tee /tmp/log', 'git checkout -b x', 'git log --patch', 'docker run --rm img', 'cat src/copy.ts', 'cd . && cat .flow/VERIFY.md', 'git status', 'git add -A && git commit -m x',
  'echo "a > b"', 'mkdir -p .flow/notes', 'echo "{}" > .flow/plan.json', 'node script.js', 'npx tsc --noEmit', 'rm -rf /tmp/x'];
const PLAN_BLOCK = ['echo x > src/login.js', "sed -i 's/a/b/' src/login.js", 'echo x 2> src/a.js', 'rm src/a.js', 'mv a.js b.js', 'cp a b', 'npm install left-pad', 'git merge main',
  'git stash', 'git checkout -- src/a.js', 'node -e "require(\'fs\').writeFileSync(\'src/a.js\',\'x\')"', 'Set-Content src/a.js x', 'touch src/new.js', 'git reset --hard'];
test('plan phase: read-only and outside-project commands pass', () => {
  const d = project(); at(d, 'plan');
  for (const c of PLAN_OK) assert.equal(bash(d, c).code, 0, c + '\n' + bash(d, c).err);
});
test('plan phase: commands that change project files are blocked', () => {
  const d = project(); at(d, 'plan');
  for (const c of PLAN_BLOCK) assert.equal(bash(d, c).code, 2, c);
});
test('every phase: the agent cannot write the state, VERIFY, config or the approved plan by shell', () => {
  const d = project(); at(d, 'build'); const s = state(d); s.tasks[0].redSeen = true; setState(d, { tasks: s.tasks });
  for (const c of ['echo {} > .flow/state.json', 'rm .flow/VERIFY.md', 'echo {} > .flow/config.json', 'node -e "require(\'fs\').writeFileSync(\'.flow/state.json\',\'{}\')"', 'echo [] > .flow/tasks.json', 'cp x .flow/plan.json'])
    assert.equal(bash(d, c).code, 2, c);
  assert.equal(bash(d, 'echo x > src/login.js').code, 0); assert.equal(bash(d, 'echo x > src/other.js').code, 2);
});

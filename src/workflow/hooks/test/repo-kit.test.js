'use strict';
// The kit now lives inside the repo (.claude/), so the guard protects those copies too, and readConfig reads agentio.config.json.
const test = require('node:test'); const assert = require('node:assert');
const { project, edit, bash, at, L, fs } = require('./helper');

const PROTECTED = ['.claude/hooks/flow-guard.js', '.claude/hooks/flow-lib.js', '.claude/hooks/agentio-user-hooks.js', '.claude/settings.json', '.claude/settings.local.json',
  '.claude/skills/flow/build-page.js', '.claude/skills/flow/parts/index.js', '.claude/skills/flow/parts/plan.js', '.claude/skills/flow/parts/look.css', '.claude/skills/flow/parts/fonts/Geist-Variable.woff2',
  '.claude/skills/flow/modules-svg.js', '.claude/skills/flow/overview-template.html', 'agentio.config.json', '.claude/agentio-cloud-setup.sh'];

test('while a flow is open the kit copy inside the project cannot be edited', () => {
  const d = project(); at(d, 'build');
  for (const f of PROTECTED) { const r = edit(d, f); assert.equal(r.code, 2, f); assert.match(r.err, /cannot be changed/, f); }
  for (const f of PROTECTED) assert.equal(edit(d, d + '/' + f, 'Write').code, 2, 'Write ' + f);
});
test('while a flow is open the shell cannot change the kit copy inside the project', () => {
  const d = project(); at(d, 'build');
  const cmds = ['echo x > .claude/settings.json', 'rm .claude/hooks/flow-guard.js', 'mv .claude/hooks/flow-turn.js /tmp/x', 'cp /tmp/x agentio.config.json',
    "sed -i 's/a/b/' .claude/hooks/flow-proof.js", 'echo x > .claude/settings.local.json', 'rm .claude/agentio-cloud-setup.sh', 'echo x >> .claude/skills/flow/build-page.js',
    'node -e "require(\'fs\').writeFileSync(\'.claude/hooks/flow-guard.js\',\'\')"'];
  for (const c of cmds) { const r = bash(d, c); assert.equal(r.code, 2, c); assert.match(r.err, /cannot be changed|never changes/, c); }
});
test('the skill text stays editable (the retro improves it), in every phase', () => {
  for (const phase of ['plan', 'retro']) { const d = project(); at(d, phase); assert.equal(edit(d, '.claude/skills/flow/SKILL.md').code, 0, phase); assert.equal(edit(d, '.claude/skills/flow/LESSONS.md').code, 0, phase); }
});
test('the kit copy is free when no flow is open', () => {
  const d = project(); assert.equal(edit(d, '.claude/hooks/flow-guard.js').code, 0);
});
test('readConfig reads commands from agentio.config.json; .flow/config.json still wins', () => {
  const d = project();
  fs.writeFileSync(d + '/agentio.config.json', JSON.stringify({ commands: { test: 'make t', typecheck: 'make tc', lint: 'make l', testFile: 'make t F={files}', timeoutSec: 99 }, branches: { main: 'main' } }));
  let c = L.readConfig(d);
  assert.equal(c.test, 'make t'); assert.equal(c.typecheck, 'make tc'); assert.equal(c.lint, 'make l'); assert.equal(c.testFile, 'make t F={files}'); assert.equal(c.timeoutSec, 99);
  fs.mkdirSync(d + '/.flow'); fs.writeFileSync(d + '/.flow/config.json', JSON.stringify({ test: 'override' }));
  c = L.readConfig(d); assert.equal(c.test, 'override'); assert.equal(c.lint, 'make l');
});
test('readConfig ignores null or empty commands in agentio.config.json', () => {
  const d = project();
  fs.writeFileSync(d + '/agentio.config.json', JSON.stringify({ commands: { test: null, lint: '' } }));
  assert.equal(L.readConfig(d).test, 'npm test'); assert.equal(L.readConfig(d).lint, undefined);
});

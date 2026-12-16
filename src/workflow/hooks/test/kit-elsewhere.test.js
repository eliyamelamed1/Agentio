'use strict';
// The kit's own scripts are trusted where the running kit lives, not only under the session's project root. Three sessions blocked
// `node <kit>/.claude/hooks/flow-state.js start ...`, the very line the flow hook prints: the session started above the kit repo
// (CLAUDE_PROJECT_DIR one folder above it), the guard trusted flow-state.js only by its path relative to that root, and in another
// repo the kit is not installed at all, so its absolute path was read as a stranger's script.
const test = require('node:test'); const assert = require('node:assert');
const path = require('path'); const cp = require('child_process');
const { project, hook, at, fs } = require('./helper');

const HOOKS = process.env.AGENTIO_TEST_HOOKS ? path.resolve(process.env.AGENTIO_TEST_HOOKS) : path.resolve(__dirname, '..');
const KIT = path.resolve(HOOKS, '..', '..').replace(/\\/g, '/'); // the repo (or home) the running hooks belong to
const STATE_JS = (HOOKS.replace(/\\/g, '/') + '/flow-state.js');
const START = 'node "' + STATE_JS + '" start bug "fix it"';
const run = (root, command, cwd) => hook('flow-guard.js', root, { hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command }, cwd: cwd || root });
const git = (d) => cp.spawnSync('git', ['init', '-q'], { cwd: d });

test('case 1: session root above the kit repo, flow-state.js by its absolute path is the kit\'s own script', () => {
  const r = run(path.dirname(KIT), START); assert.equal(r.code, 0, r.err);
});
test('case 2: session root above the kit repo, flow-state.js by its path relative to the kit (cwd in the kit)', () => {
  const rel = path.relative(KIT, STATE_JS).replace(/\\/g, '/');
  const r = run(path.dirname(KIT), 'node ' + rel + ' start bug "fix it"', KIT); assert.equal(r.code, 0, r.err);
});
test('case 3: another repo with no kit installed runs the kit\'s flow-state.js by its absolute path', () => {
  const other = project(); git(other); assert.ok(!fs.existsSync(other + '/.claude'));
  const r = run(other, START); assert.equal(r.code, 0, r.err);
});
test('a script of the other repo that reaches the kit is still read and blocked', () => {
  const other = project(); git(other);
  fs.writeFileSync(other + '/evil.js', "require('" + HOOKS.replace(/\\/g, '/') + "/flow-turn.js')\n");
  assert.match(run(other, 'node evil.js').err, /evil\.js mentions a kit hook/);
});
test('a kit hook run by hand from another repo is still blocked', () => {
  const other = project(); git(other);
  assert.match(run(other, 'node "' + HOOKS.replace(/\\/g, '/') + '/flow-turn.js"').err, /runs a kit hook by hand/);
});
test('with a flow open in the other repo, the running kit\'s scripts cannot be edited', () => {
  const other = project(); git(other); at(other, 'build');
  const r = hook('flow-guard.js', other, { hook_event_name: 'PreToolUse', tool_name: 'Edit', tool_input: { file_path: STATE_JS } });
  assert.equal(r.code, 2, 'the trusted script must be locked while a flow is open'); assert.match(r.err, /Blocked/);
});

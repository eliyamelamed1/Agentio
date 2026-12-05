'use strict';
// The MUST rules of docs/decisions/0019: a spawn on the model the table gives its role or task (agent-model), and a change across files
// only with a flow open (flow-first). Each: what it blocks, what it must allow (probes for false blocks on ordinary work), the way out.
const test = require('node:test'); const assert = require('node:assert');
const H = require('./helper');
const { fs, project, gitInit, pre, say, cli, setState, TASKS } = H;
const blocked = (r, id, re) => { assert.equal(r.code, 2, 'not blocked: ' + r.out + r.err); assert.match(r.err, new RegExp('^\\[' + id + '\\] Blocked: ')); if (re) assert.match(r.err, re); };
const allowed = (r) => assert.equal(r.code, 0, r.err);
const spawn = (d, ti) => pre(d, 'Agent', Object.assign({ description: 'x', prompt: 'do it' }, ti));
/** A git repo with a test command: the code repo flow-first watches. */
const repo = () => { const d = project(); fs.mkdirSync(d + '/src', { recursive: true }); fs.writeFileSync(d + '/src/a.js', '1'); fs.writeFileSync(d + '/src/b.js', '2'); fs.writeFileSync(d + '/.gitignore', 'temp/\n'); return gitInit(d); };
const edit = (d, rel, extra) => H.launch('PreToolUse', d, Object.assign({ tool_name: 'Edit', tool_input: { file_path: d + '/' + rel, old_string: '1', new_string: '3' } }, extra));
const notBy = (r, id) => assert.doesNotMatch(r.err, new RegExp('^\\[' + id + '\\]', 'm'));
const write = (d, rel) => pre(d, 'Write', { file_path: d + '/' + rel, content: 'x' });

// ---- agent-model ----
test('agent-model: a kit role spawned on another model than its own is refused; its own, or none (the role file sets it), is not', () => {
  const d = project();
  blocked(spawn(d, { subagent_type: 'codebase-owner', model: 'haiku' }), 'agent-model', /codebase-owner runs on opus.*team\/models\.json.*model ok/s);
  allowed(spawn(d, { subagent_type: 'codebase-owner', model: 'opus' }));
  allowed(spawn(d, { subagent_type: 'codebase-owner' }));
  allowed(pre(d, 'Task', { subagent_type: 'definition-checker', prompt: 'score the plan' }));
});
test('agent-model: the builder needs the model of its task row (tasks.json kind/size/model), named in the prompt or the current one', () => {
  const d = project(); H.atPlan(d);
  const tasks = [Object.assign({}, TASKS[0], { kind: 'bug' }), { id: 'T2', title: 'copy', files: ['src/copy.js'], tests: ['src/_tests/copy.test.js'], kind: 'rename' }];
  setState(d, { phase: 'build', approvals: { plan: true, explain: false }, tasks: tasks.map((t) => Object.assign({ redSeen: true, locked: true }, t)), current: 'T1' });
  blocked(spawn(d, { subagent_type: 'builder', prompt: 'Build task T1' }), 'agent-model', /T1.*opus/);
  blocked(spawn(d, { subagent_type: 'builder', model: 'sonnet', prompt: 'Build task T1' }), 'agent-model', /debug/);
  allowed(spawn(d, { subagent_type: 'builder', model: 'opus', prompt: 'Build task T1' }));
  allowed(spawn(d, { subagent_type: 'builder', model: 'sonnet', prompt: 'Build task T2: the rename' })); // mechanical: sonnet
  blocked(spawn(d, { subagent_type: 'general-purpose', model: 'haiku', prompt: 'Do T2 now' }), 'agent-model', /T2.*sonnet/);
  allowed(spawn(d, { subagent_type: 'builder', model: 'opus', prompt: 'Build the current task' })); // current: T1, opus
});
test('agent-model: must-allow: an ordinary spawn with no flow and no kit role, or any table model, is never refused', () => {
  const d = project();
  allowed(spawn(d, { subagent_type: 'general-purpose', prompt: 'find where X is used' }));
  allowed(spawn(d, { subagent_type: 'Explore', model: 'haiku', prompt: 'T1 T2 look around' }));
  allowed(spawn(d, { subagent_type: 'my-own-agent' }));
  allowed(spawn(d, { subagent_type: 'builder', model: 'sonnet', prompt: 'build the thing' })); // no flow: any row of the table
  blocked(spawn(d, { subagent_type: 'builder', prompt: 'build the thing' }), 'agent-model', /pass the model/);
  allowed(pre(d, 'Edit', { file_path: d + '/x.js', old_string: 'a', new_string: 'b' }));
});
test('agent-model: "model ok" (the whole message) allows one spawn on any model, with a receipt; it is spent once used', () => {
  const d = project();
  const r = say(d, 'model ok'); allowed(r); assert.match(r.out, /Approved by the user's message: one spawn on a model of the agent's choice/);
  allowed(spawn(d, { subagent_type: 'codebase-owner', model: 'haiku' }));
  blocked(spawn(d, { subagent_type: 'codebase-owner', model: 'haiku' }), 'agent-model');
  say(d, 'is model ok here?'); blocked(spawn(d, { subagent_type: 'codebase-owner', model: 'haiku' }), 'agent-model');
});

// ---- flow-first ----
test('flow-first: with no flow open, a second file or a new file in a code repo is refused, with the way out', () => {
  const d = repo();
  allowed(edit(d, 'src/a.js'));
  allowed(edit(d, 'src/a.js')); // the same file again
  blocked(edit(d, 'src/b.js'), 'flow-first', /second file.*src\/b\.js.*\/flow.*flow off/s);
  const e = repo();
  blocked(write(e, 'src/new.js'), 'flow-first', /new file.*src\/new\.js/);
});
test('flow-first: must-allow: a flow open (or paused by the user), .flow/, .claude/, gitignored files, outside the project, no git or no test command', () => {
  const d = repo(); cli(d, 'start', 'feature', 'x');
  allowed(write(d, '.flow/tasks.json'));
  notBy(write(d, 'src/new.js'), 'flow-first'); // flow-guard decides what the flow allows; flow-first is quiet
  const p = repo(); cli(p, 'start', 'feature', 'x'); setState(p, { paused: true });
  allowed(edit(p, 'src/a.js')); allowed(edit(p, 'src/b.js'));
  const g = repo();
  allowed(write(g, '.claude/settings.local.json')); allowed(write(g, 'temp/scratch.js')); allowed(write(g, '.flow/notes.md'));
  allowed(pre(g, 'Write', { file_path: H.tmp('elsewhere-') + '/plan.md', content: 'x' }));
  allowed(edit(g, 'src/a.js')); allowed(write(g, 'temp/more.js'));
  const nogit = project(); fs.mkdirSync(nogit + '/src'); allowed(write(nogit, 'src/one.js')); allowed(write(nogit, 'src/two.js'));
  const notest = H.tmp('notest-'); fs.writeFileSync(notest + '/README.md', 'x'); gitInit(notest); allowed(write(notest, 'a.md')); allowed(write(notest, 'b.md'));
});
test('flow-first: the count is per session; "flow off" (the whole message) lets this session edit without a flow, with a receipt', () => {
  const d = repo();
  allowed(edit(d, 'src/a.js'));
  allowed(edit(d, 'src/b.js', { session_id: 's2' })); // a new session starts its own count
  blocked(edit(d, 'src/a.js', { session_id: 's2' }), 'flow-first');
  const r = say(d, 'flow off'); allowed(r); assert.match(r.out, /Approved by the user's message: edits without a flow/);
  allowed(edit(d, 'src/b.js')); allowed(write(d, 'src/new.js'));
  blocked(edit(d, 'src/a.js', { session_id: 's2' }), 'flow-first'); // another session: still counted
});
test('flow-first: a refused call is not counted (another rule blocked it first, or flow-first itself)', () => {
  const d = repo();
  blocked(write(d, 'src/n1.js'), 'flow-first');
  allowed(edit(d, 'src/a.js')); // still the first file of the session
});

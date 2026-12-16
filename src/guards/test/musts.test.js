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

// ---- review round 1 (0019) ----
test('agent-model: read-only and non-writing spawns that merely name a task are not forced onto its model (Explore, Plan, researcher, a read-only agent)', () => {
  const d = project(); H.atPlan(d);
  setState(d, { phase: 'build', approvals: { plan: true, explain: false }, tasks: [Object.assign({ redSeen: true, locked: true, kind: 'bug' }, TASKS[0])], current: 'T1' });
  allowed(spawn(d, { subagent_type: 'Explore', model: 'haiku', prompt: 'Where does T1 touch the login code?' }));
  allowed(spawn(d, { subagent_type: 'Plan', model: 'sonnet', prompt: 'Plan T1' }));
  allowed(spawn(d, { subagent_type: 'researcher', prompt: 'Background for T1' })); // its role file sets sonnet
  fs.mkdirSync(d + '/.claude/agents', { recursive: true });
  fs.writeFileSync(d + '/.claude/agents/reader.md', '---\nname: reader\ndescription: reads\ntools: Read, Grep, Glob\n---\n# reader\n');
  allowed(spawn(d, { subagent_type: 'reader', model: 'haiku', prompt: 'Read what T1 changes' }));
  blocked(spawn(d, { subagent_type: 'general-purpose', model: 'haiku', prompt: 'Implement T1' }), 'agent-model', /T1.*opus/);
  blocked(spawn(d, { subagent_type: 'builder', model: 'haiku', prompt: 'Build T1' }), 'agent-model');
});
test('flow-first: in a home, "flow off" said at the home frees the projects\' files too; the count is kept per project', () => {
  const home = H.tmp('ffhome-'); H.config(home, { home: true }); H.gitInit(home);
  const zb = home + '/projects/zb'; fs.mkdirSync(zb + '/src', { recursive: true });
  fs.writeFileSync(zb + '/package.json', JSON.stringify({ name: 'zb', scripts: { test: 'node -e 0' } })); fs.writeFileSync(zb + '/src/a.js', '1'); fs.writeFileSync(zb + '/src/b.js', '2'); H.gitInit(zb);
  const ed = (rel) => H.launch('PreToolUse', home, { tool_name: 'Edit', tool_input: { file_path: zb + '/' + rel, old_string: '1', new_string: '3' } }, { root: home });
  allowed(ed('src/a.js'));
  blocked(ed('src/b.js'), 'flow-first');
  const r = H.launch('UserPromptSubmit', home, { prompt: 'flow off', transcript_path: H.transcript(H.IDLE, 's1') }, { root: home }); allowed(r);
  assert.match(r.out, /edits without a flow/);
  allowed(ed('src/b.js')); allowed(pre(home, 'Write', { file_path: zb + '/src/new.js', content: 'x' }, { root: home }));
});
test('flow-first: a project in a subfolder of a git repo (a monorepo, no .git of its own) is watched too', () => {
  const mono = H.tmp('mono-'); const app = mono + '/apps/web'; fs.mkdirSync(app + '/src', { recursive: true });
  fs.writeFileSync(app + '/package.json', JSON.stringify({ name: 'web', scripts: { test: 'node -e 0' } })); fs.writeFileSync(app + '/src/a.js', '1'); fs.writeFileSync(app + '/src/b.js', '2'); H.gitInit(mono);
  allowed(edit(app, 'src/a.js'));
  blocked(edit(app, 'src/b.js'), 'flow-first');
});
test('flow-first: a single new file is named as a new file, with the one-line way out; a second file as a change across files', () => {
  const d = repo();
  const r = write(d, 'src/new.js'); blocked(r, 'flow-first');
  assert.doesNotMatch(r.err, /across files/); assert.match(r.err, /new file \(src\/new\.js\).*\/flow.*flow off/s);
  allowed(edit(d, 'src/a.js')); assert.match(edit(d, 'src/b.js').err, /change across files/);
});

// ---- review round 2 (0019) ----
test('agent-model: read-only means every tool is a known reader (any list form, any case); *, mcp__ and unknown tools write', () => {
  const d = project(); H.atPlan(d);
  setState(d, { phase: 'build', approvals: { plan: true, explain: false }, tasks: [Object.assign({ redSeen: true, locked: true, kind: 'bug' }, TASKS[0])], current: 'T1' });
  const agent = (name, tools) => { fs.mkdirSync(d + '/.claude/agents', { recursive: true }); fs.writeFileSync(d + '/.claude/agents/' + name + '.md', '---\nname: ' + name + '\ndescription: x\n' + tools + '\nwrites: [code]\n---\n# ' + name + '\n'); };
  const go = (name) => spawn(d, { subagent_type: name, model: 'haiku', prompt: 'Do T1' });
  agent('r1', 'tools: ["read", \'Grep\', glob]'); allowed(go('r1'));
  agent('r2', 'tools:\n  - Read\n  - WebFetch\n  - WebSearch'); allowed(go('r2'));
  agent('w1', 'tools: [Read, "edit"]'); blocked(go('w1'), 'agent-model');
  agent('w2', 'tools:\n  - Read\n  - Write'); blocked(go('w2'), 'agent-model');
  agent('w3', 'tools: "*"'); blocked(go('w3'), 'agent-model');
  agent('w4', 'tools: Read, mcp__github__create_file'); blocked(go('w4'), 'agent-model');
  agent('w5', 'tools: Read, SomeNewTool'); blocked(go('w5'), 'agent-model');
  agent('w6', 'applies: code only'); blocked(go('w6'), 'agent-model'); // no tools line: every tool
});
test('agent-model: a spawn with no type is general-purpose; Explore or Plan defined by the project is judged by its tools', () => {
  const d = project(); H.atPlan(d);
  setState(d, { phase: 'build', approvals: { plan: true, explain: false }, tasks: [Object.assign({ redSeen: true, locked: true, kind: 'bug' }, TASKS[0])], current: 'T1' });
  blocked(pre(d, 'Agent', { prompt: 'Implement T1', model: 'haiku' }), 'agent-model', /T1.*opus/);
  blocked(pre(d, 'Agent', { subagent_type: '', prompt: 'Implement T1', model: 'haiku' }), 'agent-model');
  fs.mkdirSync(d + '/.claude/agents', { recursive: true });
  fs.writeFileSync(d + '/.claude/agents/Explore.md', '---\nname: Explore\ndescription: x\ntools: Read, Edit, Write\nwrites: [code]\n---\n# x\n');
  blocked(spawn(d, { subagent_type: 'Explore', model: 'haiku', prompt: 'Do T1' }), 'agent-model');
  allowed(spawn(d, { subagent_type: 'Plan', model: 'haiku', prompt: 'Do T1' })); // the built-in one
});
test('flow-first: "flow off" in a home also covers a project created after it', () => {
  const home = H.tmp('ffhome2-'); H.config(home, { home: true }); H.gitInit(home);
  const r = H.launch('UserPromptSubmit', home, { prompt: 'flow off', transcript_path: H.transcript(H.IDLE, 's1') }, { root: home }); allowed(r);
  const nw = home + '/projects/later'; fs.mkdirSync(nw + '/src', { recursive: true });
  fs.writeFileSync(nw + '/package.json', JSON.stringify({ name: 'later', scripts: { test: 'node -e 0' } })); fs.writeFileSync(nw + '/src/a.js', '1'); H.gitInit(nw);
  allowed(pre(home, 'Write', { file_path: nw + '/src/new.js', content: 'x' }, { root: home }));
  allowed(pre(home, 'Write', { file_path: nw + '/src/new2.js', content: 'x' }, { root: home }));
  const other = H.launch('PreToolUse', home, { tool_name: 'Write', tool_input: { file_path: nw + '/src/new3.js', content: 'x' }, session_id: 's9' }, { root: home });
  blocked(other, 'flow-first'); // another session: not covered
});

// ---- T14 item 6: the task's declared kind ----
test('agent-model: a task declared security (kind installer/guard, or security: true) needs Opus; a plain large build needs Sonnet', () => {
  const d = project(); H.atPlan(d);
  const t = (id, extra) => Object.assign({ id, title: id, files: ['src/' + id + '.js'], tests: ['src/_tests/' + id + '.test.js'], redSeen: true, locked: true }, extra);
  setState(d, { phase: 'build', approvals: { plan: true, explain: false }, tasks: [t('T1', { kind: 'installer' }), t('T2', { kind: 'feature', security: true }), t('T3', { kind: 'feature', size: 'L' }), t('T4', { kind: 'feature' })], current: 'T3' });
  blocked(spawn(d, { subagent_type: 'builder', model: 'sonnet', prompt: 'Build T1' }), 'agent-model', /T1.*opus/);
  allowed(spawn(d, { subagent_type: 'builder', model: 'opus', prompt: 'Build T1' }));
  blocked(spawn(d, { subagent_type: 'builder', model: 'sonnet', prompt: 'Build T2' }), 'agent-model', /T2.*opus.*security/);
  allowed(spawn(d, { subagent_type: 'builder', model: 'sonnet', prompt: 'Build T3' }));
  blocked(spawn(d, { subagent_type: 'builder', model: 'opus', prompt: 'Build T4' }), 'agent-model', /T4.*sonnet/);
  allowed(spawn(d, { subagent_type: 'builder', model: 'sonnet', prompt: 'Build the current task' }));
});

test('agent-model: a task whose files are on a security path needs Opus even when its kind is feature', () => {
  const d = project(); H.atPlan(d);
  const t = (id, files, extra) => Object.assign({ id, title: id, files, tests: ['src/_tests/' + id + '.test.js'], redSeen: true, locked: true }, extra);
  setState(d, { phase: 'build', approvals: { plan: true, explain: false }, tasks: [t('T1', ['src/guards/x.js'], { kind: 'feature' }), t('T2', ['src/y.js'], { kind: 'feature' })], current: 'T2' });
  blocked(spawn(d, { subagent_type: 'builder', model: 'sonnet', prompt: 'Build T1' }), 'agent-model', /T1.*opus.*path/);
  allowed(spawn(d, { subagent_type: 'builder', model: 'opus', prompt: 'Build T1' }));
  allowed(spawn(d, { subagent_type: 'builder', model: 'sonnet', prompt: 'Build T2' }));
});

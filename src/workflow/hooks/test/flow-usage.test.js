'use strict';
// T6 (usage numbers): what a flow cost, from the session files Claude Code saves (one per session, one per helper agent).
//  - The flow notes each session's file and each helper's own file (with its type) as it runs, through the launcher.
//  - The record reads them for numbers only: tokens per step, per task, per model and per agent (main or the helper's type), each kind
//    apart (input, output, read from cache, written to cache); every compaction with its step, trigger and size.
//  - Each task names its planned model and effort (the plan) and its real model (the files); the real effort is not in the files: 'unknown'.
//  - What the files do not hold is unknown (null), never 0 and never the planned value. The checked copy sends the numbers only.
// Every session file here is a small one written in a temp folder; the real ~/.claude/projects files are never read.
const test = require('node:test'); const assert = require('node:assert');
const { fs, path, project, cli, launch, setState, transcript, IDLE, tmp, ROOT } = require('../../../guards/test/helper');
const ST = require(path.join(ROOT, 'src', 'workflow', 'hooks', 'flow-stats.js'));
const T = require(path.join(ROOT, 'src', 'workflow', 'hooks', 'flow-timeline.js'));
const R = require(path.join(ROOT, 'src', 'workflow', 'hooks', 'flow-report.js'));

const at = (s) => new Date(Date.UTC(2026, 0, 1, 0, 0, 0) + s * 1000).toISOString();
const SECRET_TEXT = 'the agent wrote this private sentence';
const usage = (i, o, r, w) => ({ input_tokens: i, output_tokens: o, cache_read_input_tokens: r, cache_creation_input_tokens: w });
const asst = (s, id, model, u) => ({ type: 'assistant', timestamp: at(s), message: { id, model, role: 'assistant', content: [{ type: 'text', text: SECRET_TEXT }], usage: u } });
const write = (f, entries) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, entries.map((e) => JSON.stringify(e)).join('\n') + '\n'); return f; };
const OPUS = 'claude-opus-4-5'; const SONNET = 'claude-sonnet-4-5';
const kinds = (input, output, cacheRead, cacheWrite) => ({ input, output, cacheRead, cacheWrite });

test('The flow notes each session file and each helper\'s own file with its type, once each, through the launcher', () => {
  const d = project(); assert.equal(cli(d, 'start', 'feature', 'count use').code, 0);
  setState(d, { phase: 'build', tasks: [{ id: 'T1', title: 'x', files: ['src/a.js'], tests: ['src/_tests/a.test.js'] }], current: 'T1', approvals: { plan: true, explain: false } });
  const main1 = transcript(IDLE, 'u1'); const main2 = transcript(IDLE, 'u2');
  const helperFile = path.dirname(main1) + '/u1/subagents/agent-a1b2.jsonl';
  const read = { tool_name: 'Read', tool_input: { file_path: d + '/package.json' } };
  launch('PreToolUse', d, Object.assign({ session_id: 'u1', transcript_path: main1 }, read));
  launch('PreToolUse', d, Object.assign({ session_id: 'u1', transcript_path: main1, agent_id: 'a1b2', agent_type: 'builder' }, read));
  launch('SubagentStop', d, { session_id: 'u1', transcript_path: main1, agent_id: 'a1b2', agent_type: 'builder', agent_transcript_path: helperFile });
  launch('PreToolUse', d, Object.assign({ session_id: 'u1', transcript_path: main1 }, read));
  launch('PreToolUse', d, Object.assign({ session_id: 'u2', transcript_path: main2 }, read));
  const files = T.read(d).filter((e) => e.k === 'file').map((e) => [e.who, e.type || null, String(e.path).replace(/\\/g, '/')]);
  assert.deepEqual(files, [['main', null, main1], ['helper', 'builder', helperFile], ['main', null, main2]], 'two sessions and one helper, each noted once');
});

/** A flow of two tasks, a review and a close, with two sessions, a builder on another model, a helper whose file is gone, and two compactions. */
function savedFlow() {
  const d = tmp('usageproj-'); const root = tmp('usageroot-'); const s = tmp('usagesessions-');
  const main1 = write(s + '/u1.jsonl', [
    asst(-100, 'm0', OPUS, usage(10, 10, 10, 10)), // before the flow started: not this flow's
    asst(100, 'm1', OPUS, usage(100, 20, 1000, 50)),
    asst(101, 'm1', OPUS, usage(100, 20, 1000, 50)), // the same message again (one entry per content block): counted once
    { type: 'system', subtype: 'compact_boundary', timestamp: at(500), compactMetadata: { trigger: 'manual', preTokens: 150000, postTokens: 12000 } },
    { type: 'user', isCompactSummary: true, timestamp: at(501), message: { role: 'user', content: 'a summary: ' + SECRET_TEXT } },
    asst(1500, 'm2', OPUS, usage(200, 40, 2000, 0)),
  ]);
  const main2 = write(s + '/u2.jsonl', [
    { type: 'user', isCompactSummary: true, timestamp: at(2500), compactMetadata: { trigger: 'auto', preTokens: 160000, postTokens: 9000 }, message: { role: 'user', content: SECRET_TEXT } },
    asst(2600, 'm3', OPUS, usage(300, 60, 3000, 100)),
    asst(3500, 'm4', OPUS, usage(9, 9, 9, 9)), // after the close: not this flow's
  ]);
  const helper = write(s + '/u1/subagents/agent-h1.jsonl', [asst(1200, 'h1', SONNET, usage(50, 500, 400, 30)), asst(1300, 'h2', SONNET, usage(50, 100, 600, 0))]);
  const ev = [{ t: at(0), k: 'start', type: 'feature', phase: 'build' }, { t: at(0), k: 'task', id: 'T1' }, { t: at(1), k: 'file', who: 'main', id: 'a', path: main1 },
    { t: at(1000), k: 'task', id: 'T2' }, { t: at(1100), k: 'file', who: 'helper', id: 'b', type: 'builder', path: helper },
    { t: at(1150), k: 'file', who: 'helper', id: 'c', type: 'researcher', path: s + '/u1/subagents/agent-gone.jsonl' },
    { t: at(2000), k: 'phase', from: 'build', to: 'review' }, { t: at(2400), k: 'file', who: 'main', id: 'e', path: main2 }, { t: at(3000), k: 'end', how: 'done' }];
  for (const e of ev) T.add(d, e);
  fs.mkdirSync(d + '/.flow', { recursive: true });
  fs.writeFileSync(d + '/.flow/plan.json', JSON.stringify({ title: 'x', tasks: [{ id: 'T1', model: 'Opus · high' }, { id: 'T2', model: 'Sonnet · medium' }, { id: 'T3', model: 'Haiku · low' }, { id: 'T4' }] }));
  const state = { type: 'feature', task: 'x', started: at(0), done: true, tasks: [{ id: 'T1' }, { id: 'T2' }, { id: 'T3' }, { id: 'T4' }] };
  return { d, root, state, rec: ST.build(d, root, state, Date.parse(at(4000))) };
}

test('Counted: a saved session with a helper agent on another model and two compactions: tokens split by step, task and model; 2 compactions listed', () => {
  const { rec } = savedFlow(); const u = rec.usage; assert.ok(u, 'the record has a usage block');
  assert.deepEqual(u.files, { sessions: 2, helpers: 2, missing: 1 }, 'the helper whose file is gone is counted as missing, its use unknown');
  assert.deepEqual(u.total, kinds(700, 720, 7000, 180), 'only between the start and the close; a repeated message once');
  assert.deepEqual(u.byStep, { build: kinds(400, 660, 4000, 80), review: kinds(300, 60, 3000, 100) });
  assert.deepEqual(u.byTask, { T1: kinds(100, 20, 1000, 50), T2: kinds(300, 640, 3000, 30) });
  assert.deepEqual(u.byModel, { [OPUS]: kinds(600, 120, 6000, 150), [SONNET]: kinds(100, 600, 1000, 30) });
  assert.deepEqual(u.byAgent, { main: kinds(600, 120, 6000, 150), builder: kinds(100, 600, 1000, 30) }, 'main agent or helper, the helper by its type');
  const row = (x) => [x.step, x.task, x.agent, x.model, x.input, x.output, x.cacheRead, x.cacheWrite].join(' ');
  assert.deepEqual(u.rows.map(row).sort(), ['build T1 main ' + OPUS + ' 100 20 1000 50', 'build T2 builder ' + SONNET + ' 100 600 1000 30', 'build T2 main ' + OPUS + ' 200 40 2000 0', 'review  main ' + OPUS + ' 300 60 3000 100'].sort());
  assert.deepEqual(u.compactions, [
    { step: 'build', task: 'T1', agent: 'main', trigger: 'typed', preTokens: 150000, postTokens: 12000 },
    { step: 'review', task: null, agent: 'main', trigger: 'automatic', preTokens: 160000, postTokens: 9000 }]);
  assert.deepEqual(u.tasks.map((t) => [t.id, t.planned, t.real]), [
    ['T1', { model: 'Opus', effort: 'high' }, { model: OPUS, effort: 'unknown' }],
    ['T2', { model: 'Sonnet', effort: 'medium' }, { model: SONNET, effort: 'unknown' }],
    ['T3', { model: 'Haiku', effort: 'low' }, { model: 'unknown', effort: 'unknown' }],
    ['T4', { model: 'unknown', effort: 'unknown' }, { model: 'unknown', effort: 'unknown' }]], 'the real model is the one that wrote most of the task; never the planned one; the real effort is not in the files');
  assert.ok(!JSON.stringify(rec).includes('private sentence'), 'the files are read for numbers only, never their text');
});

test('Per step record (#86): each step holds its minutes, tokens, the model that wrote most of it, and its helpers by type · model · effort', () => {
  const d = tmp('stepproj-'); const root = tmp('steproot-'); const s = tmp('stepsessions-');
  fs.mkdirSync(root + '/.claude/agents', { recursive: true });
  fs.writeFileSync(root + '/.claude/agents/codebase-owner.md', '---\nname: codebase-owner\nmodel: opus\neffort: high\n---\nreviews\n');
  fs.writeFileSync(root + '/.claude/agents/builder.md', '---\nname: builder\n---\nbuilds on the model its task row passes\n');
  const main = write(s + '/u1.jsonl', [asst(100, 'm1', OPUS, usage(100, 20, 1000, 50)), asst(2600, 'm3', OPUS, usage(300, 60, 3000, 100))]);
  const helper = write(s + '/u1/subagents/agent-h1.jsonl', [asst(1200, 'h1', SONNET, usage(50, 500, 400, 30))]);
  for (const e of [{ t: at(0), k: 'start', type: 'feature', phase: 'build' }, { t: at(0), k: 'task', id: 'T1' }, { t: at(1), k: 'file', who: 'main', id: 'a', path: main },
    { t: at(50), k: 'agent', phase: 'build', id: 'x1', type: 'builder' }, // during T1: Opus · high
    { t: at(1000), k: 'task', id: 'T2' }, { t: at(1100), k: 'file', who: 'helper', id: 'b', type: 'builder', path: helper },
    { t: at(1100), k: 'agent', phase: 'build', id: 'x2', type: 'builder' }, // during T2: Sonnet · medium
    { t: at(2000), k: 'phase', from: 'build', to: 'review' }, { t: at(2100), k: 'agent', phase: 'review', id: 'x3', type: 'codebase-owner' },
    { t: at(2200), k: 'agent', phase: 'review', id: 'x4', type: 'my-own-agent' }, { t: at(3000), k: 'end', how: 'done' }]) T.add(d, e);
  fs.mkdirSync(d + '/.flow', { recursive: true });
  fs.writeFileSync(d + '/.flow/plan.json', JSON.stringify({ title: 'x', tasks: [{ id: 'T1', model: 'Opus · high' }, { id: 'T2', model: 'Sonnet · medium' }] }));
  const state = { type: 'feature', task: 'x', started: at(0), done: true, tasks: [{ id: 'T1' }, { id: 'T2' }] };
  const p = ST.build(d, root, state, Date.parse(at(4000))).phases;
  assert.ok(p.build.workMs > 0 && p.review.workMs > 0, 'minutes per step, as before');
  assert.deepEqual(p.build.tokens, kinds(150, 520, 1400, 80)); assert.deepEqual(p.review.tokens, kinds(300, 60, 3000, 100));
  assert.equal(p.build.model, SONNET, 'the model that wrote most of the step (by output)'); assert.equal(p.review.model, OPUS);
  assert.deepEqual(p.build.helpers, { 'builder · Opus · high': 1, 'builder · Sonnet · medium': 1 }, 'a builder: the plan line of the task running when it started');
  assert.deepEqual(p.review.helpers, { 'codebase-owner · opus · high': 1, 'my-own-agent · unknown · unknown': 1 }, 'others: their role file; none: unknown');
  const old = ST.build(tmp('stepold-'), root, { type: 'feature', task: 'x', started: at(0), done: true, tasks: [] }, Date.parse(at(200)));
  for (const v of Object.values(old.phases)) { assert.strictEqual(v.tokens, null, 'no session file noted: unknown, never 0'); assert.equal(v.model, 'unknown'); }
  const c = R.copy(ST.build(d, root, state, Date.parse(at(4000))), { mode: 'numbers' }).copy.phases;
  assert.deepEqual(Object.keys(c.build).sort(), ['agents', 'visits', 'waitMs', 'workMs'], 'the report copy keeps its four step numbers');
});

test('A flow whose session files were never noted has no usage numbers: unknown (null), never 0', () => {
  const d = tmp('usageold-'); const root = tmp('usageroot-');
  for (const e of [{ t: at(0), k: 'start', type: 'feature', phase: 'build' }, { t: at(0), k: 'task', id: 'T1' }, { t: at(100), k: 'end', how: 'done' }]) T.add(d, e);
  const rec = ST.build(d, root, { type: 'feature', task: 'x', started: at(0), done: true, tasks: [{ id: 'T1' }] }, Date.parse(at(200)));
  assert.strictEqual(rec.usage, null);
  assert.strictEqual(R.copy(rec, { mode: 'numbers' }).copy.usage, null);
});

test('The checked copy sends the usage numbers; a model, step or agent name the kit does not know is sent as "other"', () => {
  const { rec } = savedFlow(); assert.ok(R.FIELDS.includes('usage'), 'usage is on the allowlist');
  rec.usage.byModel['made-up-model'] = kinds(1, 1, 1, 1); rec.usage.byAgent['my-own-agent'] = kinds(1, 1, 1, 1);
  const c = R.copy(rec, { mode: 'numbers' }).copy.usage;
  assert.deepEqual(c.total, kinds(700, 720, 7000, 180));
  assert.deepEqual(c.byStep, { build: kinds(400, 660, 4000, 80), review: kinds(300, 60, 3000, 100) });
  assert.deepEqual(c.byTask, { T1: kinds(100, 20, 1000, 50), T2: kinds(300, 640, 3000, 30) });
  assert.deepEqual(c.byModel, { [OPUS]: kinds(600, 120, 6000, 150), [SONNET]: kinds(100, 600, 1000, 30), other: kinds(1, 1, 1, 1) });
  assert.deepEqual(c.byAgent, { main: kinds(600, 120, 6000, 150), builder: kinds(100, 600, 1000, 30), other: kinds(1, 1, 1, 1) });
  assert.equal(c.compactions.length, 2); assert.deepEqual(c.compactions[1], { step: 'review', task: null, agent: 'main', trigger: 'automatic', preTokens: 160000, postTokens: 9000 });
  assert.deepEqual(c.tasks[1], { id: 'T2', planned: { model: 'Sonnet', effort: 'medium' }, real: { model: SONNET, effort: 'unknown' }, tokens: kinds(300, 640, 3000, 30) });
  assert.deepEqual(c.files, { sessions: 2, helpers: 2, missing: 1 });
  const b = R.body(R.copy(rec, { mode: 'numbers' }).copy); assert.ok(b && b.includes('"usage"') && !b.includes('subagents'), 'the comment holds the numbers, never a session file\'s path');
});

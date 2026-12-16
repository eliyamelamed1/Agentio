'use strict';
// Approvals (guards/receipts.js, workflow/hooks/flow-turn.js): a real user approval is never refused, delayed or lost. An approval
// counts by FORM (the whole message is the approval phrase) and every accepted one leaves a receipt: one line in the same turn's text
// and a record that `flow-state.js status` lists, so a forged approval is visible to the user.
const test = require('node:test'); const assert = require('node:assert');
const H = require('./helper');
const { fs, path, project, launch, bash, state, atPlan, transcript, IDLE, HOME, cli, setState } = H;
const R = require(path.join(H.ROOT, 'src', 'guards', 'receipts.js'));
let n = 0;
/** One Claude Code session of its own per test: its prompts and its (sub-)agents' tool calls. */
function session() {
  const sid = 'sess' + (++n);
  return { sid,
    say: (d, text) => launch('UserPromptSubmit', d, { session_id: sid, prompt: text, transcript_path: transcript(IDLE, sid) }),
    bash: (d, command, more) => launch('PreToolUse', d, Object.assign({ session_id: sid, tool_name: 'Bash', tool_input: { command } }, more)) };
}
const RECEIPT = (what) => new RegExp('^\\[flow\\] Approved by the user\'s message: ' + what.replace(/[.()]/g, '\\$&') + '\\.$', 'm');

test('"ok" approves the plan, and the same turn says what was approved in one line; status lists the receipt', () => {
  const d = project(); atPlan(d); const S = session(); const name = path.basename(d);
  const r = S.say(d, 'ok'); assert.equal(r.code, 0);
  assert.match(r.out, RECEIPT('the plan of project ' + name)); assert.match(r.out, /The user approved the plan/);
  assert.equal(state(d).approvals.plan, true);
  const rec = R.list(d).pop(); assert.equal(rec.what, 'the plan of project ' + name); assert.equal(rec.prompt, 'ok'); assert.equal(rec.session, S.sid); assert.ok(Date.parse(rec.at) > Date.now() - 60000);
  const st = cli(d, 'status'); assert.equal(st.code, 0, st.err);
  assert.match(st.out, new RegExp('^Approvals in this flow \\(receipts\\):\\n- \\d{4}-\\d\\d-\\d\\d \\d\\d:\\d\\d the plan of project ' + name + ' \\("ok", session ' + S.sid + '\\)$', 'm'));
});
test('FORM: a long message that contains "ok" approves nothing; a message that is exactly "ok" does', () => {
  const d = project(); atPlan(d); const S = session();
  for (const t of ['Background agent finished: all 12 tests ok, ready for review.', 'ok but change the title first', 'is it ok?', 'The reviewer says: ok']) {
    const r = S.say(d, t); assert.doesNotMatch(r.out, /Approved by the user's message/, t); assert.equal(state(d).approvals.plan, false, t);
  }
  assert.deepEqual(R.list(d), [], 'no receipt');
  assert.match(S.say(d, 'ok').out, /Approved by the user's message: the plan/); assert.equal(state(d).approvals.plan, true);
});
test('An approval typed while a tool call or a background sub-agent runs is taken at once (no busy refusal)', () => {
  const d = project(); atPlan(d); const S = session();
  S.bash(d, 'npm test'); S.bash(d, 'ls', { agent_id: 'a1', agent_type: 'tester' }); // the main agent and a background agent are mid-call
  const r = S.say(d, 'ok'); assert.match(r.out, /The user approved the plan/); assert.doesNotMatch(r.out, /Not taken|send it again/);
  assert.equal(state(d).approvals.plan, true);
});
test('/flow reset always works, mid tool call too, and leaves a receipt', () => {
  const d = project(); atPlan(d); const S = session(); S.bash(d, 'node build.js', { agent_id: 'bg' });
  const r = S.say(d, '/flow reset'); assert.match(r.out, RECEIPT('a reset of the flow state of project ' + path.basename(d)));
  assert.match(r.out, /The user cleared the flow state/); assert.equal(fs.existsSync(H.L.statePath(d)), false);
  assert.equal(R.list(d).pop().prompt, '/flow reset');
});
test('Answers to the questions page are recorded with a receipt', () => {
  const d = project(); cli(d, 'start', 'feature', 'x'); fs.writeFileSync(d + '/.flow/questions.html', '<html>'); setState(d, { asked: true });
  const r = session().say(d, 'Q1: A, Q2: B'); assert.match(r.out, RECEIPT('the answers to the questions page of project ' + path.basename(d)));
  assert.equal(R.list(d).pop().prompt, 'Q1: A, Q2: B');
});
test('A receipt keeps the prompt trimmed to 80 characters', () => {
  const d = project(); cli(d, 'start', 'feature', 'x'); fs.writeFileSync(d + '/.flow/questions.html', '<html>'); setState(d, { asked: true });
  session().say(d, 'answer '.repeat(30)); const p = R.list(d).pop().prompt; assert.equal(p.length, 80); assert.ok(p.endsWith('…'));
});
test('Prompts that change nothing leave no receipt and no extra line', () => {
  const d = project(); const r = launch('UserPromptSubmit', d, { prompt: 'hello' }); assert.match(r.out, /No flow is open/);
  assert.doesNotMatch(r.out, /Approved by/); assert.deepEqual(R.list(d), []);
});
test('The agent cannot write Claude\'s transcripts or the hooks\' own records: blocked with or without a flow', () => {
  const d = project(); const t = transcript(IDLE, 's1');
  for (const r of [H.pre(d, 'Write', { file_path: t, content: '{}' }), H.pre(d, 'Edit', { file_path: t, old_string: 'a', new_string: 'b' }), bash(d, 'echo x >> ' + t), bash(d, 'rm -rf ' + HOME + '/.claude/projects')])
    { assert.equal(r.code, 2, r.err); assert.match(r.err, /Claude's own transcripts .* cannot be changed: they are the user's record of what was said/); }
  const rec = R.fileOf(d);
  for (const r of [H.pre(d, 'Write', { file_path: rec, content: '' }), bash(d, 'rm -f ' + rec), bash(d, 'echo {} > ' + H.L.stateHome() + '/push-ok-x.json')])
    { assert.equal(r.code, 2, r.err); assert.match(r.err, /the hooks' own records .* are written by the hooks only/); }
  atPlan(d); assert.equal(H.pre(d, 'Write', { file_path: t, content: '{}' }).code, 2);
});
test('The thin flow-turn.js gives the same answer and receipt', () => {
  const d = project(); atPlan(d);
  const r = H.run(path.join(H.HOOKS, 'flow-turn.js'), [], { cwd: d, hook_event_name: 'UserPromptSubmit', session_id: 's1', prompt: 'ok' });
  assert.match(r.out, RECEIPT('the plan of project ' + path.basename(d))); assert.equal(state(d).approvals.plan, true);
});
test('src/workflow/INSTALL.md lists exactly the approval words the code accepts, and each one approves', () => {
  const L = require(path.join(H.ROOT, 'src', 'workflow', 'hooks', 'flow-lib.js'));
  const doc = fs.readFileSync(path.join(H.ROOT, 'src', 'workflow', 'INSTALL.md'), 'utf8');
  const listed = (label) => { const l = doc.split('\n').find((x) => x.startsWith(label)); assert.ok(l, label); return Array.from(l.slice(label.length).split(/\. (?=[A-Z`])/)[0].matchAll(/`([^`]+)`/g), (m) => m[1]); };
  assert.deepEqual(listed('Approval words (the whole message, any case, a final `.` or `!` is fine):'), L.APPROVAL_WORDS);
  assert.deepEqual(listed('Before a project name in a home (`ok <name>`):'), L.APPROVAL_NAMED);
  for (const w of L.APPROVAL_WORDS) { const d = project(); atPlan(d); H.say(d, w); assert.equal(H.state(d).approvals.plan, true, w); }
  for (const w of ['אשר', 'אישור', 'ok?', 'ok but wait']) { const d = project(); atPlan(d); H.say(d, w); assert.equal(H.state(d).approvals.plan, false, w); }
});

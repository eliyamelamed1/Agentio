'use strict';
// The review record itself (team/INDEPENDENCE.md): its content must be what a seen write left, its header must sit at its top,
// a user's own agent cannot block a kit reviewer role, and the critic of a changed plan gets the diff.
const test = require('node:test'); const assert = require('node:assert');
const path = require('path');
const H = require('../workflow/hooks/test/helper');
const { project, cli, hook, bash, say, state, setState, at, fs } = H;

const write = (d, rel, agent, tool, extra) => hook('flow-guard.js', d, Object.assign({ hook_event_name: 'PreToolUse', tool_name: tool || 'Write', tool_input: Object.assign({ file_path: d + '/' + rel }, extra || {}) }, agent ? { agent_id: agent, agent_type: 'reviewer' } : {}));
const agentBash = (d, command, agent) => hook('flow-guard.js', d, Object.assign({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command } }, agent ? { agent_id: agent, agent_type: 'builder' } : {}));
const hashOf = (d, cls) => { const r = cli(d, 'hash'); assert.equal(r.code, 0, r.err); return new RegExp('^' + cls + ' ([0-9a-f]+)$', 'm').exec(r.out)[1]; };
const sig = (role, cls, hash) => 'Reviewer: ' + role + '\nModel: sonnet\nI did not write this.\nReviewed: ' + cls + ' ' + hash + '\n';
const PASS = 'RESULT: PASS\n## Fix\n## Skipped\n';
const FAIL = 'RESULT: FAIL\n## Fix\n- src/login.js:1 — wrong — fix it\n## Skipped\n';
const SHELL_WHY = /write the review record with the Write tool, so the hooks can record exactly what the reviewer wrote/;
const FLIPPED = /the review record changed outside a recorded write — the reviewer must write it again/;
function reviewReady(builder) {
  const d = project(); at(d, 'build'); const s = state(d); s.tasks.forEach((t) => { t.redSeen = true; }); setState(d, { tasks: s.tasks });
  assert.equal(write(d, 'src/login.js', builder).code, 0); fs.mkdirSync(d + '/src', { recursive: true }); fs.writeFileSync(d + '/src/login.js', 'x');
  setState(d, { phase: 'review' }); fs.writeFileSync(d + '/green', ''); assert.equal(cli(d, 'verify').code, 0);
  return d;
}
/** The record as the tools write it: the guard sees the call first (PreToolUse, with the tool input), then the file lands. 'Edit' replaces
 *  the whole current text by `text` (old_string = what is there now). */
const intent = (d, rel, text, tool) => (tool === 'Edit' ? { old_string: fs.readFileSync(d + '/' + rel, 'utf8'), new_string: text } : { content: text });
const review = (d, writer, text, tool) => { assert.equal(write(d, '.flow/REVIEW.md', writer, tool, intent(d, '.flow/REVIEW.md', text, tool)).code, 0); fs.writeFileSync(d + '/.flow/REVIEW.md', text); };
/** The hook sees the call; nothing lands yet (the caller decides what the disk gets). */
const pre = (d, rel, agent, tool, extra) => { const r = write(d, rel, agent, tool, extra); assert.equal(r.code, 0, r.err); };
const REV = '.flow/REVIEW.md';
/** The author runs a script file the guard cannot read; the script rewrites the record. */
const scriptFlip = (d, author, text) => { assert.equal(agentBash(d, 'node /tmp/w.js', author).code, 0, 'the guard lets a script file run'); fs.writeFileSync(d + '/.flow/REVIEW.md', text); };

test('Item 1, strong mode: the author flips a FAIL review to PASS through a script file: refused, the reviewer must write it again', () => {
  const d = reviewReady('agent-x'); review(d, 'agent-y', sig('codebase-owner', 'code', hashOf(d, 'code')) + FAIL);
  scriptFlip(d, 'agent-x', sig('codebase-owner', 'code', hashOf(d, 'code')) + PASS);
  const writers = H.L.guard('independence').readLog(d).filter((r) => r.cls === 'review' && r.file).map((r) => r.who);
  assert.deepEqual(writers, ['agent-y'], 'the writers log names only the reviewer');
  const r = cli(d, 'next'); assert.notEqual(r.code, 0); assert.match(r.err, FLIPPED); assert.equal(state(d).phase, 'review');
  review(d, 'agent-y2', sig('codebase-owner', 'code', hashOf(d, 'code')) + PASS); // the reviewer writes it again: accepted
  const ok = cli(d, 'next'); assert.equal(ok.code, 0, ok.err); assert.equal(state(d).phase, 'retro');
});
test('Item 1: a normal reviewer write is accepted, also after a CRLF-only change (same normalisation as the seals)', () => {
  const d = reviewReady('agent-x'); review(d, 'agent-y', sig('codebase-owner', 'code', hashOf(d, 'code')) + PASS);
  fs.writeFileSync(d + '/.flow/REVIEW.md', fs.readFileSync(d + '/.flow/REVIEW.md', 'utf8').replace(/\n/g, '\r\n'));
  const r = cli(d, 'next'); assert.equal(r.code, 0, r.err); assert.match(r.out, /strong mode/);
});
test('Item 1: the reviewer writes, the author edits with the Edit tool: still refused (the author is a writer)', () => {
  const d = reviewReady('agent-x'); review(d, 'agent-y', sig('codebase-owner', 'code', hashOf(d, 'code')) + FAIL);
  review(d, 'agent-x', sig('codebase-owner', 'code', hashOf(d, 'code')) + PASS, 'Edit');
  const r = cli(d, 'next'); assert.notEqual(r.code, 0); assert.match(r.err, /who wrote it does not review it/i); assert.match(r.err, /agent-x/);
});
test('Item 1, weak mode: a script-file flip is refused too, and a record no hook saw written is refused', () => {
  const d = reviewReady(null); review(d, null, sig('codebase-owner', 'code', hashOf(d, 'code')) + FAIL);
  scriptFlip(d, null, sig('codebase-owner', 'code', hashOf(d, 'code')) + PASS);
  const r = cli(d, 'next'); assert.notEqual(r.code, 0); assert.match(r.err, FLIPPED);
  const u = reviewReady(null); fs.writeFileSync(u + '/.flow/REVIEW.md', sig('codebase-owner', 'code', hashOf(u, 'code')) + PASS);
  assert.match(cli(u, 'next').err, /the hooks saw no agent write \.flow\/REVIEW\.md/);
});
test('Item 1: the plan critic\'s record flipped by a script is refused at the user\'s ok', () => {
  const d = project(); at(d, 'plan'); fs.rmSync(d + '/.flow/PLAN-CRITIC.md');
  { const t = sig('definition-checker', 'plan', hashOf(d, 'plan')) + '- blocker: task T2 has no test\n'; assert.equal(write(d, '.flow/PLAN-CRITIC.md', null, 'Write', { content: t }).code, 0); fs.writeFileSync(d + '/.flow/PLAN-CRITIC.md', t); }
  assert.equal(bash(d, 'node /tmp/w.js').code, 0); fs.writeFileSync(d + '/.flow/PLAN-CRITIC.md', sig('definition-checker', 'plan', hashOf(d, 'plan')) + '- no finding\n');
  const r = say(d, '/flow ok'); assert.match(r.out, /Nothing was approved/); assert.match(r.out, FLIPPED); assert.equal(state(d).approvals.plan, false);
});

test('Item 3: a repo\'s own agent named like a kit reviewer (no reviews: key) does not block the review: the kit\'s role decides', () => {
  const d = reviewReady(null); fs.mkdirSync(d + '/.claude/agents', { recursive: true });
  fs.writeFileSync(d + '/.claude/agents/codebase-owner.md', '---\nname: codebase-owner\ndescription: my own reviewer\n---\nMine.\n'); assert.equal(cli(d, 'verify').code, 0);
  review(d, null, sig('codebase-owner', 'code', hashOf(d, 'code')) + PASS);
  const r = cli(d, 'next'); assert.equal(r.code, 0, r.err);
});
test('Item 3: a user\'s own agent cannot widen a kit role, and an unknown role is refused with the valid reviewer roles listed', () => {
  const d = reviewReady(null); fs.mkdirSync(d + '/.claude/agents', { recursive: true });
  fs.writeFileSync(d + '/.claude/agents/builder.md', '---\nname: builder\nreviews: [code]\n---\n');
  fs.writeFileSync(d + '/.claude/agents/my-agent.md', '---\nname: my-agent\ndescription: x\n---\n'); assert.equal(cli(d, 'verify').code, 0);
  review(d, null, sig('builder', 'code', hashOf(d, 'code')) + PASS);
  let r = cli(d, 'next'); assert.match(r.err, /builder does not review the code/); assert.match(r.err, /Valid reviewer roles for the code: .*codebase-owner/);
  review(d, null, sig('my-agent', 'code', hashOf(d, 'code')) + PASS);
  r = cli(d, 'next'); assert.match(r.err, /"my-agent" is not a team role/); assert.match(r.err, /Valid reviewer roles for the code: [a-z-, ]*codebase-owner/);
});
test('A review signed by a role the kit no longer has is refused, and the refusal lists the valid reviewers', () => {
  const d = reviewReady(null);
  for (const [old, cls, valid] of [['cto', 'code', 'codebase-owner'], ['kit-keeper', 'code', 'codebase-owner'], ['knowledge-lead', 'result', 'research-auditor']]) {
    if (cls === 'result') setState(d, { type: 'research' });
    review(d, null, sig(old, cls, hashOf(d, cls)) + PASS);
    const r = cli(d, 'next'); assert.notEqual(r.code, 0, old);
    assert.match(r.err, new RegExp('"' + old + '" is not a team role'), old); assert.match(r.err, new RegExp('Valid reviewer roles for the ' + cls + ': ' + valid + '\\.'), old);
  }
  const p = project(); at(p, 'plan'); H.seenWrite(p, '.flow/PLAN-CRITIC.md', sig('ceo', 'plan', hashOf(p, 'plan')));
  assert.match(say(p, '/flow ok').out, /"ceo" is not a team role.*Valid reviewer roles for the plan: definition-checker\./);
});

test('A leftover agent file of ours for a role the kit dropped (still in an old manifest) cannot sign: only a user\'s own role can', () => {
  const d = reviewReady(null); fs.mkdirSync(d + '/.claude/agents', { recursive: true });
  fs.writeFileSync(d + '/.claude/agentio-installed.json', JSON.stringify({ guides: [], agents: ['codebase-owner', 'cto'] }));
  fs.writeFileSync(d + '/.claude/agents/cto.md', '---\nname: cto\nreviews: [code]\n---\nold kit role\n'); assert.equal(cli(d, 'verify').code, 0);
  review(d, null, sig('cto', 'code', hashOf(d, 'code')) + PASS);
  const r = cli(d, 'next'); assert.notEqual(r.code, 0); assert.match(r.err, /"cto" is not a team role/); assert.match(r.err, /Valid reviewer roles for the code: codebase-owner\./);
  fs.writeFileSync(d + '/.claude/agents/my-security.md', '---\nname: my-security\nreviews: [code]\n---\nmine\n'); assert.equal(cli(d, 'verify').code, 0);
  review(d, null, sig('my-security', 'code', hashOf(d, 'code')) + PASS);
  const ok = cli(d, 'next'); assert.equal(ok.code, 0, 'a role of the user\'s own that says reviews: still counts: ' + ok.err);
});
test('Item 7: a header inside a code fence further down is not a signature; the header must open the file', () => {
  const d = reviewReady(null); const h = sig('codebase-owner', 'code', hashOf(d, 'code'));
  review(d, null, 'RESULT: PASS\n## Fix\nExample of a header:\n```\n' + h + '```\n## Skipped\n');
  assert.match(cli(d, 'next').err, /has no signed header at its top/);
  review(d, null, '\n\n' + h + '\n' + sig('codebase-owner', 'code', hashOf(d, 'code')) + PASS); // blank lines first, two blocks in a row: fine
  const r = cli(d, 'next'); assert.equal(r.code, 0, r.err);
});
test('Item 7: a missing REVIEW.md names the code reviewers (not the plan critic); research names the research reviewer', () => {
  const d = reviewReady(null); fs.rmSync(d + '/.flow/REVIEW.md', { force: true });
  setState(d, { phase: 'review' });
  const H2 = H.L.guard('independence');
  assert.match(H2.check(d, state(d), 'review').why, /REVIEW\.md is missing: spawn fresh agents as code and security reviewers/);
  assert.doesNotMatch(H2.check(d, state(d), 'review').why, /plan critic/);
  assert.match(H2.check(d, Object.assign(state(d), { type: 'research' }), 'review').why, /research reviewer/);
  fs.rmSync(d + '/.flow/PLAN-CRITIC.md', { force: true }); assert.match(H2.check(d, state(d), 'critic').why, /plan critic/);
});

test('Item 10: a review written by the author through Bash (heredoc) is blocked; if it lands anyway, no write was seen and `next` refuses', () => {
  const d = reviewReady('agent-x');
  const b = agentBash(d, "cat > .flow/REVIEW.md <<'EOF'\nx\nEOF", 'agent-x'); assert.equal(b.code, 2); assert.match(b.err, SHELL_WHY);
  fs.writeFileSync(d + '/.flow/REVIEW.md', sig('codebase-owner', 'code', hashOf(d, 'code')) + PASS);
  const r = cli(d, 'next'); assert.notEqual(r.code, 0); assert.match(r.err, /the hooks saw no agent write \.flow\/REVIEW\.md/);
});
test('Item 10, documented limit: a fresh agent that re-Writes the author\'s record word for word becomes its only writer (accepted)', () => {
  const d = reviewReady('agent-x'); const text = sig('codebase-owner', 'code', hashOf(d, 'code')) + PASS;
  review(d, 'agent-x', text); review(d, 'agent-z', text);
  const r = cli(d, 'next'); assert.equal(r.code, 0, r.err);
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'team', 'INDEPENDENCE.md'), 'utf8'), /word for word/);
});

test('Item 11: the critic of a changed plan gets the diff since the last criticised version (STATE plan-diff); the staleness check stays', () => {
  const d = project(); at(d, 'plan'); fs.rmSync(d + '/.flow/PLAN-CRITIC.md');
  assert.match(cli(d, 'plan-diff').out, /No plan was criticised yet/);
  { const t = sig('definition-checker', 'plan', hashOf(d, 'plan')) + '- ok\n'; assert.equal(write(d, '.flow/PLAN-CRITIC.md', 'agent-c', 'Write', { content: t }).code, 0); fs.writeFileSync(d + '/.flow/PLAN-CRITIC.md', t); }
  assert.equal(cli(d, 'status').code, 0); assert.equal(bash(d, 'echo hi').code, 0); // a later hook event: the critic's write is hashed
  assert.match(cli(d, 'plan-diff').out, /nothing to re-critique/);
  const p = JSON.parse(fs.readFileSync(d + '/.flow/plan.json', 'utf8')); p.title = 'the user asked for a new title'; fs.writeFileSync(d + '/.flow/plan.json', JSON.stringify(p)); H.page(d);
  const r = cli(d, 'plan-diff'); assert.equal(r.code, 0, r.err);
  assert.match(r.out, /Re-critique only what changed/); assert.match(r.out, /^- {3}"title": "x",$/m); assert.match(r.out, /^\+ {3}"title": "the user asked for a new title",$/m);
  assert.doesNotMatch(r.out, /"tasks"/, 'unchanged lines are left out');
  assert.match(say(d, '/flow ok').out, /stale|older version/i, 'the changed plan still needs a fresh critic');
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'workflow', 'skills', 'flow', 'review.md'), 'utf8'), /plan-diff/);
});

// ---- the hash is of what the reviewer INTENDED to write, taken at PreToolUse from the tool input (not from the disk later) ----
const flipPass = (d) => sig('codebase-owner', 'code', hashOf(d, 'code')) + PASS;
const failText = (d) => sig('codebase-owner', 'code', hashOf(d, 'code')) + FAIL;

test('Intended content: Y Write(FAIL) lands, a watcher flips it to PASS before any hook event: `next` refuses', () => {
  const d = reviewReady('agent-x'); review(d, 'agent-y', failText(d));
  fs.writeFileSync(d + '/' + REV, flipPass(d)); // no hook event between the write and the flip
  const r = cli(d, 'next'); assert.notEqual(r.code, 0); assert.match(r.err, FLIPPED); assert.equal(state(d).phase, 'review');
});
test('Intended content: the same flip after Y\'s Edit (old -> new) is refused', () => {
  const d = reviewReady('agent-x'); review(d, 'agent-y', failText(d));
  pre(d, REV, 'agent-y', 'Edit', { old_string: '- src/login.js:1', new_string: '- src/login.js:2' });
  fs.writeFileSync(d + '/' + REV, failText(d).replace('login.js:1', 'login.js:2'));
  fs.writeFileSync(d + '/' + REV, flipPass(d));
  assert.match(cli(d, 'next').err, FLIPPED);
});
test('Intended content: the same flip after Y\'s MultiEdit (edits in order) is refused', () => {
  const d = reviewReady('agent-x'); review(d, 'agent-y', failText(d));
  pre(d, REV, 'agent-y', 'MultiEdit', { edits: [{ old_string: 'wrong', new_string: 'broken' }, { old_string: 'broken', new_string: 'very broken' }] });
  fs.writeFileSync(d + '/' + REV, flipPass(d));
  assert.match(cli(d, 'next').err, FLIPPED);
});
test('Intended content: Edit and MultiEdit that land unchanged are accepted (edits apply to the last intended text, replace_all respected)', () => {
  const d = reviewReady('agent-x'); const base = failText(d); review(d, 'agent-y', base);
  pre(d, REV, 'agent-y', 'Edit', { old_string: 'fix it', new_string: 'fix it now' });
  pre(d, REV, 'agent-y', 'MultiEdit', { edits: [{ old_string: 'wrong', new_string: 'broken' }, { old_string: '## ', new_string: '### ', replace_all: true }] });
  fs.writeFileSync(d + '/' + REV, base.replace('fix it', 'fix it now').replace('wrong', 'broken').replace(/## /g, '### '));
  const r = cli(d, 'next'); assert.equal(r.code, 0, r.err); assert.equal(state(d).phase, 'build'); // a FAIL review is a review
});
test('Intended content: an edit that cannot be applied (old_string missing, or not unique) records nothing new; the earlier intent stays', () => {
  const d = reviewReady('agent-x'); const base = sig('codebase-owner', 'code', hashOf(d, 'code')) + PASS; review(d, 'agent-y', base);
  pre(d, REV, 'agent-y', 'Edit', { old_string: 'no such text', new_string: 'x' });
  pre(d, REV, 'agent-y', 'Edit', { old_string: '## ', new_string: '### ' }); // two matches, no replace_all
  pre(d, REV, 'agent-y', 'MultiEdit', { edits: [{ old_string: 'RESULT', new_string: 'RESULT' }, { old_string: 'no such text', new_string: 'x' }] });
  const ok = cli(d, 'next'); assert.equal(ok.code, 0, ok.err); // the file still equals the last intent
  const e = reviewReady('agent-x'); review(e, 'agent-y', failText(e));
  pre(e, REV, 'agent-y', 'Edit', { old_string: 'no such text', new_string: 'x' }); fs.writeFileSync(e + '/' + REV, flipPass(e));
  assert.match(cli(e, 'next').err, FLIPPED);
});
test('Intended content: Y writes twice: the second content is the accepted one, the first (or an unlanded second) is not', () => {
  const d = reviewReady('agent-x'); review(d, 'agent-y', failText(d)); review(d, 'agent-y', flipPass(d));
  const r = cli(d, 'next'); assert.equal(r.code, 0, r.err); assert.equal(state(d).phase, 'retro');
  const e = reviewReady('agent-x'); review(e, 'agent-y', failText(e)); pre(e, REV, 'agent-y', 'Write', { content: flipPass(e) }); // the second never lands
  assert.match(cli(e, 'next').err, FLIPPED);
});
test('Intended content: a whitespace-only difference (CRLF, trailing spaces, final newline) is no change', () => {
  for (const tidy of [(t) => t.replace(/\n/g, '\r\n'), (t) => t.replace(/\n/g, '  \t\n'), (t) => t.replace(/\n+$/, ''), (t) => t + '\n\n']) {
    const d = reviewReady('agent-x'); review(d, 'agent-y', flipPass(d)); fs.writeFileSync(d + '/' + REV, tidy(flipPass(d)));
    const r = cli(d, 'next'); assert.equal(r.code, 0, r.err);
  }
  const d = reviewReady('agent-x'); review(d, 'agent-y', flipPass(d)); fs.writeFileSync(d + '/' + REV, flipPass(d) + '- one more line\n');
  assert.match(cli(d, 'next').err, FLIPPED, 'a real change is still a change');
});
test('Shell write to a review record is blocked with the Write-tool reason, for the reviewer and for the author', () => {
  const d = reviewReady('agent-x');
  for (const [agent, cmd, tool] of [['agent-y', "cat > .flow/REVIEW.md <<'EOF'\nx\nEOF"], ['agent-x', 'echo x >> .flow/REVIEW.md'], ['agent-y', 'echo x | tee .flow/PLAN-CRITIC.md'], ['agent-x', 'Set-Content .flow/REVIEW.md x', 'PowerShell']]) {
    const r = hook('flow-guard.js', d, { hook_event_name: 'PreToolUse', tool_name: tool || 'Bash', tool_input: { command: cmd }, agent_id: agent, agent_type: 'builder' });
    assert.equal(r.code, 2, cmd); assert.match(r.err, SHELL_WHY, cmd);
  }
  assert.equal(bash(d, 'echo hi > .flow/NOTES.md').code, 0, 'other flow files stay writable');
});
test('NotebookEdit on a review record is refused: not a valid way to write a record', () => {
  const d = reviewReady('agent-x');
  for (const rel of [REV, '.flow/PLAN-CRITIC.md']) {
    const r = hook('flow-guard.js', d, { hook_event_name: 'PreToolUse', tool_name: 'NotebookEdit', tool_input: { notebook_path: d + '/' + rel, new_source: 'x' }, agent_id: 'agent-y', agent_type: 'reviewer' });
    assert.equal(r.code, 2); assert.match(r.err, /a review record is not a notebook: write the review record with the Write tool/);
  }
});
test('Intended content, weak mode (no agent ids): the flip is refused, an unchanged Write/Edit is accepted', () => {
  const d = reviewReady(null); review(d, null, failText(d)); fs.writeFileSync(d + '/' + REV, flipPass(d));
  assert.match(cli(d, 'next').err, FLIPPED);
  const e = reviewReady(null); review(e, null, failText(e)); review(e, null, flipPass(e), 'Edit');
  const r = cli(e, 'next'); assert.equal(r.code, 0, r.err); assert.match(r.out, /weak mode/);
  const f = reviewReady(null); review(f, null, failText(f)); pre(f, REV, null, 'Edit', { old_string: 'wrong', new_string: 'broken' }); fs.writeFileSync(f + '/' + REV, flipPass(f));
  assert.match(cli(f, 'next').err, FLIPPED);
});
test('Intended content, plan critic record: flipped on disk with no hook event between: refused at the user\'s ok; unchanged: accepted', () => {
  const d = project(); at(d, 'plan'); fs.rmSync(d + '/.flow/PLAN-CRITIC.md');
  const t = (x) => sig('definition-checker', 'plan', hashOf(d, 'plan')) + x;
  assert.equal(write(d, '.flow/PLAN-CRITIC.md', 'agent-c', 'Write', { content: t('- blocker: T2 has no test\n') }).code, 0);
  fs.writeFileSync(d + '/.flow/PLAN-CRITIC.md', t('- no finding\n'));
  const r = say(d, '/flow ok'); assert.match(r.out, /Nothing was approved/); assert.match(r.out, FLIPPED); assert.equal(state(d).approvals.plan, false);
  assert.equal(write(d, '.flow/PLAN-CRITIC.md', 'agent-c', 'Write', { content: t('- no finding\n') }).code, 0); fs.writeFileSync(d + '/.flow/PLAN-CRITIC.md', t('- no finding\n'));
  const ok = say(d, '/flow ok'); assert.match(ok.out, /approved the plan/); assert.equal(state(d).approvals.plan, true);
});

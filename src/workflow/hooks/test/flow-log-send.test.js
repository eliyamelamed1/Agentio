'use strict';
// T3 (flow logs): the user switches reporting on once; from then on every flow's checked copy is posted by itself.
//  - "flow report on" (texts and numbers), "flow report numbers" (no texts), "flow report off", typed by the user: kept per machine,
//    out of the repo; refused from a session that scheduled a prompt. "on" lists what is sent and the unsent count.
//  - Each final approval starts a separate sender; the approval does not wait for it. The copy is posted as one comment in the user's
//    own issue; the sent mark lands in docs/flow-stats/reported.json beside the records, never in a record.
//  - "flow report send": the older unsent records, numbers only, all or none. Only this machine's verified records are sent.
//  - A send that never finished (or failed) is named at the next prompt; STATE report send retries the last flow's copy.
//  - None of the four messages is ever an approval, an answer or a reopen, at any stop.
// The GitHub tool is a stand-in program put first on the PATH: nothing here reaches GitHub or the network.
process.env.AGENTIO_TEST_SPAWN = '1'; // a real process per hook call (test/inproc.js): the hooks here start the report sender, which must outlive its hook as an orphan (a killed sender is told from a live one by its pid)
const test = require('node:test'); const assert = require('node:assert');
const H = require('../../../guards/test/helper');
const { fs, path, project, cli, say, launch, transcript, state, setState, gitInit, tmp, ROOT, IDLE, L } = H;
const ST = require(path.join(ROOT, 'src', 'workflow', 'hooks', 'flow-stats.js'));
const T = require(path.join(ROOT, 'src', 'workflow', 'hooks', 'flow-timeline.js'));
const R = require(path.join(ROOT, 'src', 'workflow', 'hooks', 'flow-report.js'));

// ---- the stand-in GitHub tool: logs each call, answers like gh, slow / fail / kill on request (files in its folder) ----
const GH = tmp('fakegh-');
fs.writeFileSync(GH + '/gh-fake.js', `'use strict';
const fs = require('fs'); const path = require('path'); const os = require('os'); const D = ${JSON.stringify(GH)};
const args = process.argv.slice(2); const comment = args[0] === 'issue' && args[1] === 'comment';
let stdin = ''; if (comment || args[1] === 'create') { try { stdin = fs.readFileSync(0, 'utf8'); } catch (e) { stdin = ''; } }
fs.appendFileSync(D + '/log.jsonl', JSON.stringify({ args, stdin }) + '\\n');
const has = (f) => fs.existsSync(D + '/' + f);
if (has('fail')) { process.stderr.write('HTTP 401: Bad credentials\\n'); process.exit(1); }
if (args[0] === 'api' && args[1] === 'user') { process.stdout.write('tester\\n'); process.exit(0); }
if (args[0] === 'issue' && args[1] === 'list') { process.stdout.write(has('issue') ? '[{"number":7,"title":"Flow reports"}]' : '[]'); process.exit(0); }
if (args[0] === 'issue' && args[1] === 'create') { fs.writeFileSync(D + '/issue', ''); process.stdout.write('https://github.com/eliyamelamed1/Agentio/issues/7\\n'); process.exit(0); }
if (comment) {
  if (has('kill')) { const sh = path.join(os.homedir(), '.claude', 'flow-state'); for (const f of fs.readdirSync(sh).filter((x) => /^report-started-/.test(x))) { try { process.kill(JSON.parse(fs.readFileSync(path.join(sh, f), 'utf8')).pid); } catch (e) { /* gone */ } } process.exit(1); }
  if (has('slow')) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, Number(fs.readFileSync(D + '/slow', 'utf8')));
  process.stdout.write('https://github.com/eliyamelamed1/Agentio/issues/7#issuecomment-1\\n'); process.exit(0);
}
process.stderr.write('unknown gh call: ' + args.join(' ') + '\\n'); process.exit(2);
`);
if (process.platform === 'win32') fs.writeFileSync(GH + '/gh.cmd', '@"' + process.execPath + '" "%~dp0gh-fake.js" %*\r\n');
else { fs.writeFileSync(GH + '/gh', '#!/bin/sh\nexec "' + process.execPath + '" "$(dirname "$0")/gh-fake.js" "$@"\n'); fs.chmodSync(GH + '/gh', 0o755); }
process.env.PATH = GH + path.delimiter + process.env.PATH; // first on the path, for every hook and sender this file starts
const ctl = (f, v) => (v === null ? fs.rmSync(GH + '/' + f, { force: true }) : fs.writeFileSync(GH + '/' + f, String(v)));
const calls = () => { try { return fs.readFileSync(GH + '/log.jsonl', 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (e) { return []; } };
const comments = () => calls().filter((c) => c.args[0] === 'issue' && c.args[1] === 'comment');
/** The JSON blocks of a posted comment: [numbers] or [numbers, { texts }]. */
const blocks = (body) => Array.from(String(body).matchAll(/```json\n([\s\S]*?)\n```/g)).map((m) => JSON.parse(m[1]));

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
function waitFor(fn, ms) { const end = Date.now() + (ms || 25000); let v = fn(); while (!v && Date.now() < end) { sleep(150); v = fn(); } return v; }
/** The senders that left a started mark, by process id; gone: that process no longer runs. */
const senders = () => fs.readdirSync(H.HOME + '/.claude/flow-state').map((f) => /^report-started-(\d+)\.json$/.exec(f)).filter(Boolean).map((m) => Number(m[1]));
const gone = (pid) => { try { process.kill(pid, 0); return false; } catch (e) { return e.code !== 'EPERM'; } };
const sent = (d) => L.readJson(d + '/docs/flow-stats/reported.json', {});
const recordOf = (d) => path.posix.basename(state(d).statsFile);

/** A flow at the result (explain) stop, ready for the final ok; its retro wrote two lessons, one with a GitHub @name. */
function atExplain(d, task) {
  assert.equal(cli(d, 'start', 'feature', task || 'add login').code, 0);
  setState(d, { phase: 'explain' }); fs.writeFileSync(d + '/.flow/explain.html', '<html>');
  fs.writeFileSync(d + '/.flow/RETRO.md', '# RETRO\n\n- The red test caught a wrong field\n- Thanks @octocat for the idea\n');
  assert.equal(cli(d, 'decision', '--none', 'nothing new was decided').code, 0);
  return d;
}
const fresh = () => gitInit(project());

test('Sent by itself: reporting on, a final approval while the GitHub tool is slow returns at once; the copy is posted and marked sent', () => {
  ctl('slow', 5000);
  const d = fresh(); const on = say(d, 'flow report on'); assert.equal(on.code, 0, on.err);
  assert.match(on.out, /Approved by the user's message: reporting/, 'a receipt');
  assert.match(on.out, /0 older unsent records?/, 'the unsent count');
  atExplain(d); const before = comments().length;
  const t0 = Date.now(); const ok = say(d, 'ok'); const took = Date.now() - t0;
  assert.equal(ok.code, 0, ok.err); assert.match(ok.out, /The user approved the result/); assert.equal(state(d).active, false);
  assert.ok(took < 5000, 'the approval did not wait for the sender (' + took + ' ms)');
  const file = recordOf(d); assert.equal(sent(d)[file], undefined, 'not sent yet when the approval returns');
  // Another flow opens while the sender still runs: the sender's write is accepted by that flow's seals.
  assert.equal(cli(d, 'start', 'feature', 'add logout').code, 0);
  assert.ok(waitFor(() => sent(d)[file]), 'the record is marked sent in docs/flow-stats/reported.json');
  const posted = comments().slice(before); assert.equal(posted.length, 1, 'one comment per flow');
  assert.deepEqual(posted[0].args.slice(0, 3), ['issue', 'comment', '7']); assert.ok(posted[0].args.includes('eliyamelamed1/Agentio'), 'the default destination');
  const [nums, more] = blocks(posted[0].stdin);
  assert.equal(nums.type, 'feature'); assert.equal(nums.closed, 'done'); assert.equal(nums.texts, undefined, 'the numbers block holds no text');
  assert.equal(more.texts.task, 'add login'); assert.deepEqual(more.texts.lessons, ['The red test caught a wrong field', 'Thanks @ octocat for the idea'], 'an @name is posted as "@ name": it links and notifies no one');
  assert.ok(!posted[0].stdin.includes('@octocat')); assert.ok(posted[0].stdin.length < 65536);
  assert.ok(ST.verified(d).recs.some((r) => r.file === file), 'the record itself was never edited: it still passes its hash check');
  const next = say(d, 'what next'); assert.doesNotMatch(next.out, /SEAL BROKEN|CHANGED OUTSIDE THE TASK/, 'the sent mark is the engine\'s own write');
  assert.doesNotMatch(next.out, /never finished|send failed/i, 'the sender finished');
  ctl('slow', null);
});

test('"flow report numbers": the copy is posted with no texts; "flow report off": nothing is posted', () => {
  const d = fresh(); assert.match(say(d, 'flow report numbers').out, /numbers only/i);
  atExplain(d); const before = comments().length; assert.equal(say(d, 'ok').code, 0); const file = recordOf(d);
  assert.ok(waitFor(() => sent(d)[file]), 'sent');
  const posted = comments().slice(before); assert.equal(posted.length, 1);
  assert.equal(blocks(posted[0].stdin).length, 1, 'numbers only: no texts block'); assert.ok(!posted[0].stdin.includes('add login'));
  const e = fresh(); assert.match(say(e, 'flow report off.').out, /off/i);
  atExplain(e); const n = calls().length; assert.equal(say(e, 'ok').code, 0); sleep(2500);
  assert.equal(calls().length, n, 'reporting off: the GitHub tool is never called'); assert.deepEqual(sent(e), {});
});

test('Older records: numbers only, all or none, on the user\'s "flow report send"; a record from another machine is never sent', () => {
  const d = fresh(); assert.equal(say(d, 'flow report off').code, 0);
  atExplain(d, 'add login'); assert.equal(say(d, 'ok').code, 0); const a = recordOf(d);
  atExplain(d, 'add logout'); assert.equal(say(d, 'ok').code, 0); const b = recordOf(d);
  const dirStats = d + '/docs/flow-stats/'; fs.copyFileSync(dirStats + a, dirStats + '2026-01-01-from-another-machine.json');
  const on = say(d, 'flow report on'); assert.match(on.out, /2 older unsent records/); assert.match(on.out, /numbers only/);
  const st = cli(d, 'report'); assert.equal(st.code, 0, st.err);
  assert.match(st.out, /Reporting: on/); assert.match(st.out, /tester/, 'the account the GitHub tool is signed in with');
  assert.match(st.out, /2 older unsent records/); assert.match(st.out, /2026-01-01-from-another-machine\.json/, 'named as never sent');
  const before = comments().length; const go = say(d, 'flow report send'); assert.equal(go.code, 0, go.err); assert.match(go.out, /2 older records/);
  assert.ok(waitFor(() => sent(d)[a] && sent(d)[b]), 'both are marked sent');
  const posted = comments().slice(before); assert.equal(posted.length, 2, 'one comment per record');
  for (const p of posted) { assert.equal(blocks(p.stdin).length, 1, 'older records go numbers only'); assert.ok(!p.stdin.includes('add log')); }
  assert.equal(sent(d)['2026-01-01-from-another-machine.json'], undefined, 'a record this machine did not write is never sent');
  assert.match(say(d, 'flow report send').out, /no older unsent record/i, 'nothing left');
});

test('A send that failed or never finished is named at the next prompt, once; STATE report send retries the last flow\'s copy with its texts', () => {
  const d = fresh(); assert.equal(say(d, 'flow report on').code, 0);
  ctl('fail', 1); atExplain(d); assert.equal(say(d, 'ok').code, 0); const file = recordOf(d);
  assert.ok(waitFor(() => /failed/i.test(say(d, 'hello').out)), 'the failed send is named');
  assert.doesNotMatch(say(d, 'hello again').out, /failed|never finished/i, 'named once');
  assert.equal(sent(d)[file], undefined, 'not marked sent');
  ctl('fail', null); const before = comments().length;
  const r = cli(d, 'report', 'send'); assert.equal(r.code, 0, r.err + r.out); assert.ok(sent(d)[file], 'the retry sent it');
  assert.equal(blocks(comments().slice(before)[0].stdin)[1].texts.task, 'add login', 'the flow just closed keeps its texts on a retry');
  assert.match(cli(d, 'report', 'send').out, /Nothing to retry/i);
  const e = fresh(); ctl('kill', 1); atExplain(e); const n = comments().length; assert.equal(say(e, 'ok').code, 0);
  assert.ok(waitFor(() => comments().length > n), 'the sender reached the GitHub tool');
  assert.ok(waitFor(() => senders().length && senders().every(gone)), 'the sender is gone'); ctl('kill', null); // not a fixed wait: a loaded machine needs longer
  assert.match(say(e, 'hello').out, /never finished/i, 'a sender that died is named');
  assert.equal(sent(e)[recordOf(e)], undefined);
});

test('Two senders for one record post one comment: STATE report send waits for the running sender, then finds it sent', () => {
  ctl('slow', 3000); const d = fresh(); assert.equal(say(d, 'flow report on').code, 0);
  atExplain(d); const before = comments().length; assert.equal(say(d, 'ok').code, 0); const file = recordOf(d);
  assert.ok(waitFor(() => fs.existsSync(H.HOME + '/.claude/flow-state/report-send.lock')), 'the detached sender holds the lock');
  const r = cli(d, 'report', 'send'); assert.equal(r.code, 0, r.err + r.out);
  assert.ok(sent(d)[file], 'sent'); assert.equal(comments().slice(before).length, 1, 'one comment, not two');
  assert.equal(fs.existsSync(H.HOME + '/.claude/flow-state/report-send.lock'), false, 'the lock is let go');
  ctl('slow', null);
});

test('"flow report file": the copy is saved to a local file out of the repo, never posted; marked sent once; "flow report on" goes back to GitHub', () => {
  const d = fresh(); const on = say(d, 'flow report file'); assert.equal(on.code, 0, on.err); assert.match(on.out, /to a local file/);
  assert.match(cli(d, 'report').out, /Saves to: .*flow-reports\//);
  atExplain(d); const n = calls().length; assert.equal(say(d, 'ok').code, 0); const file = recordOf(d);
  assert.ok(waitFor(() => sent(d)[file]), 'marked sent');
  assert.equal(calls().length, n, 'the GitHub tool is never called');
  const dir = H.HOME + '/.claude/flow-state/flow-reports'; const saved = fs.readdirSync(dir).filter((f) => f.endsWith('.md'));
  assert.deepEqual(saved, [file.replace(/\.json$/, '.md')]); assert.equal(sent(d)[file].file, saved[0]);
  const text = fs.readFileSync(dir + '/' + saved[0], 'utf8'); assert.match(text, /^<!-- agentio flow report v1 -->\nNumbers:/); assert.equal(blocks(text)[1].texts.task, 'add login');
  assert.match(cli(d, 'report', 'send').out, /Nothing to retry/i); assert.equal(fs.readdirSync(dir).length, 1, 'no second file');
  assert.equal(say(d, 'flow report on').code, 0); assert.doesNotMatch(cli(d, 'report').out, /Saves to/, 'back to GitHub');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('A started mark that cannot be read yet is left alone: the send is judged once the mark is whole (a slow machine named a running send "never finished")', () => {
  const mf = H.HOME + '/.claude/flow-state/report-started-999999.json'; fs.mkdirSync(path.dirname(mf), { recursive: true });
  fs.writeFileSync(mf, ''); assert.deepEqual(R.unfinished(), [], 'half written: nothing is named'); assert.ok(fs.existsSync(mf), 'and the mark stays');
  fs.writeFileSync(mf, JSON.stringify({ pid: 999999, at: new Date().toISOString(), what: 'the copy of the flow just closed', failed: 'HTTP 401' }));
  assert.match(R.unfinished().join('\n'), /failed: HTTP 401/); assert.deepEqual(R.unfinished(), [], 'named once');
  fs.writeFileSync(mf, ''); const old = new Date(Date.now() - 60000); fs.utimesSync(mf, old, old);
  assert.match(R.unfinished().join('\n'), /never finished/, 'an unreadable mark past the limit is still named');
});

test('No flow open: "flow report on" works and STATE report shows it; from a session that scheduled a prompt it is refused', () => {
  const d = fresh(); assert.equal(say(d, 'flow report off').code, 0);
  assert.equal(launch('PreToolUse', d, { tool_name: 'CronCreate', tool_input: {}, session_id: 's9' }).code, 0);
  const r = launch('UserPromptSubmit', d, { prompt: 'flow report on', session_id: 's9', transcript_path: transcript(IDLE, 's9') });
  assert.match(r.out, /scheduled a prompt/); assert.match(cli(d, 'report').out, /Reporting: off/, 'not switched on');
  assert.match(say(d, 'Flow Report On!').out, /Approved by the user's message: reporting/);
  assert.match(cli(d, 'report').out, /Reporting: on/);
  assert.equal(R.scrub('Thanks @octocat for the idea'), 'a mention', 'a GitHub @name would notify someone: refused');
});

test('Each command at each stop with a question open: never an approval, an answer or a reopen; "flow report off" never pauses the flow', () => {
  const CMDS = ['flow report on', 'flow report numbers', 'flow report off', 'flow report send'];
  const q = fresh(); cli(q, 'start', 'feature', 'add login'); fs.writeFileSync(q + '/.flow/questions.html', '<html>'); setState(q, { asked: true, answered: false });
  for (const c of CMDS) { assert.equal(say(q, c).code, 0); const s = state(q); assert.equal(s.answered, false, c + ': not an answer to the questions page'); assert.ok(!s.paused, c); }
  const p = fresh(); H.atPlan(p); setState(p, { needYou: 'which login page?', needBy: 'agent' });
  for (const c of CMDS) { assert.equal(say(p, c).code, 0); const s = state(p); assert.equal(s.approvals.plan, false, c + ': not a plan approval'); assert.equal(s.needYou, 'which login page?', c + ': not an answer'); assert.ok(!s.paused, c); }
  const e = atExplain(fresh()); setState(e, { needYou: 'keep the old page?', needBy: 'agent' });
  for (const c of CMDS) {
    assert.equal(say(e, c).code, 0); const s = state(e);
    assert.equal(s.approvals.explain, false, c + ': not the final approval'); assert.equal(s.active, true, c); assert.equal(s.needYou, 'keep the old page?', c + ': not an answer'); assert.ok(!s.paused, c);
  }
  assert.equal(T.read(e).filter((x) => x.k === 'reopen').length, 0, 'never a reopen at the result stop');
  say(e, 'flow report off');
});

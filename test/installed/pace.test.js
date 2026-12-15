'use strict';
// The pace retro and the flow stats, through an installed kit (helper.js): the engine keeps a timeline of the flow (phase times, the
// review rounds with their results, the test runs with their durations, the user's waiting time kept apart from work time, the
// sub-agents per phase); a fresh agent's .flow/PACE.md is required before retro → explain, a change that drops a safety step is
// refused; the explain page shows the pace line; at close the project gets one stats record with the numbers and no prompt text.
const test = require('node:test'); const assert = require('node:assert');
const K = require('./helper');
const { fs, path, git } = K;
const ok = (r, what) => { assert.equal(r.code, 0, what + ': ' + r.err + r.out); return r; };
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const WAIT_MS = 400;
const PROMPT = 'PROMPT-WORDS-THAT-MUST-NOT-BE-KEPT';
const PACE = '# PACE\nWork time: 1m · waiting for you: 1s\n## Time sinks\n1. Review round 1 (FAIL, 1 finding): 2s\n## Changes\n1. Change: add "every new branch has an edge-case test" to the self-check of review.md · Saves: one review round · Risk: low, the review still runs\n';

test('A full flow through the installed kit: timeline, pace gate, explain line, stats record at close', () => {
  const kit = K.install('repo');
  ok(K.cli(kit, 'start', 'feature', 'add login'), 'start');
  K.say(kit, PROMPT);
  K.readBack(kit); ok(K.cli(kit, 'next'), 'questions → plan');
  ok(K.planReady(kit), 'critic by a sub-agent');
  ok(K.stop(kit), 'the turn ends: the plan waits for the user');
  sleep(WAIT_MS);
  ok(K.say(kit, 'ok'), 'approve');
  ok(K.cli(kit, 'next'), 'plan → tests');
  ok(K.write(kit, 'src/_tests/login.test.js', "require('node:test')('login', () => {});\n"), 'the test');
  ok(K.cli(kit, 'red'), 'red');
  assert.equal(K.write(kit, 'src/_tests/login.test.js', '// weaker\n').code, 2, 'a block by flow-guard');
  ok(K.cli(kit, 'next'), 'tests → build');
  ok(K.write(kit, 'src/login.js', 'module.exports = 1;\n'), 'build');
  ok(K.stop(kit), 'green stop'); K.say(kit, 'go on');
  for (const ph of ['build', 'simplify', 'verify']) ok(K.cli(kit, 'next'), ph);
  const sig = () => K.sig('codebase-owner', 'code', K.hashOf(kit, 'code'));
  ok(K.write(kit, '.flow/REVIEW.md', sig() + 'RESULT: FAIL\n## Fix\n- a missing null check in login [code-edge]\n## Skipped\n', 'codebase-owner-1'), 'review round 1');
  assert.match(ok(K.cli(kit, 'next'), 'review FAIL').out, /Review failed\. Back to build, round 1/);
  ok(K.cli(kit, 'verify'), 'verify again');
  for (const ph of ['build', 'simplify', 'verify']) ok(K.cli(kit, 'next'), 'round 2 ' + ph);
  ok(K.write(kit, '.flow/REVIEW.md', sig() + 'RESULT: PASS\n## Fix\n## Skipped\n', 'codebase-owner-2'), 'review round 2');
  ok(K.cli(kit, 'next'), 'review → retro');

  // The timeline as the agent and the pace agent see it.
  const tl = ok(K.cli(kit, 'timeline'), 'timeline').out;
  assert.match(tl, /^Work \d+s · waiting for you \d+s \(1 stop\) · total \d+s · still open$/m);
  assert.match(tl, /^phase {8}work {3}wait {3}agents$/m);
  assert.match(tl, /^Plan {9}\d+s +\d+s +1$/m, 'the plan critic is one sub-agent in the plan phase');
  assert.match(tl, /^Build {8}\d+s +0s +0 +\(2 visits\)$/m, 'the FAIL sent the flow back to build once');
  assert.match(tl, /^Review rounds: 2 \(1 FAIL\) — R1 code FAIL 1 finding · R2 code PASS 0 findings$/m);
  assert.match(tl, /^Test runs: \d+ · .* · slowest .* · 0 failed$/m);
  const sm = JSON.parse(ok(K.cli(kit, 'timeline', '--json'), 'timeline --json').out);
  assert.ok(sm.waitMs >= WAIT_MS, 'the user\'s time is counted as waiting: ' + sm.waitMs);
  assert.equal(sm.workMs, sm.totalMs - sm.waitMs, 'work time excludes the waiting');
  assert.ok(sm.phases.plan.waitMs >= WAIT_MS && sm.phases.plan.workMs === sm.phases.plan.ms - sm.phases.plan.waitMs, 'the wait sits in the plan phase');
  const red = sm.runs.find((r) => r.what === 'red'); assert.ok(red && red.ok === false && Number.isInteger(red.ms) && red.ms > 0, JSON.stringify(sm.runs));
  assert.ok(sm.runs.some((r) => r.what === 'verify test' && r.ok && r.ms > 0), 'verify\'s test run and its duration');
  assert.deepEqual(sm.reviews.map((r) => [r.round, r.lens, r.result, r.findings, r.ids.join()]), [[1, 'code', 'FAIL', 1, 'code-edge'], [2, 'code', 'PASS', 0, '']]);
  assert.deepEqual(sm.agents.map((a) => a.phase), ['plan', 'review', 'review']);

  // The pace gate: required, in form, no safety step dropped, written by a fresh agent.
  fs.writeFileSync(kit.proj + '/.flow/RETRO.md', '- one lesson\n');
  fs.writeFileSync(kit.proj + '/.flow/HOOKS.json', JSON.stringify({ 'flow-guard': { helped: 1, friction: 0, deadEnd: 0 } })); // the retro's verdict on the flow's block (the weaker test)
  ok(K.cli(kit, 'decision', '--none', 'nothing new was decided'), 'decision');
  assert.match(K.cli(kit, 'next').err, /Cannot leave "retro": \.flow\/PACE\.md is missing\. Spawn one fresh agent with the flow skill's pace\.md as its brief/);
  ok(K.write(kit, '.flow/PACE.md', PACE.replace('Change: add', 'Change: skip the security review and add'), 'general-purpose-1'), 'a pace record that drops a review');
  assert.match(K.cli(kit, 'next').err, /\.flow\/PACE\.md is refused:\n- change 1 removes a safety step \("skip … review"\): refused\./);
  ok(K.write(kit, '.flow/PACE.md', PACE), 'the main agent writes it');
  assert.match(K.cli(kit, 'next').err, /\.flow\/PACE\.md must be written by a fresh agent, not by the agent that ran the flow/);
  ok(K.write(kit, '.flow/PACE.md', PACE, 'general-purpose-2'), 'a fresh agent writes it');
  const early = fs.readdirSync(kit.proj + '/docs/flow-stats'); assert.equal(early.length, 1, 'written in retro with the decision');
  assert.match(K.cli(kit, 'next').err, /no green full run after the flow's records/, 'a full run must follow the records');
  ok(K.cli(kit, 'verify'), 'verify after the records'); ok(K.cli(kit, 'next'), 'retro → explain');
  assert.deepEqual(fs.readdirSync(kit.proj + '/docs/flow-stats'), early, 'entering explain writes no record');

  // The explain page's pace line and the folded suggestions.
  ok(K.explainPage(kit), 'explain page');
  const html = fs.readFileSync(kit.proj + '/.flow/explain.html', 'utf8');
  assert.match(html, /Work time \d+s · waiting for you \d+s · review rounds 2 \(1 FAIL\) · biggest sink: Review round 1 \(FAIL, 1 finding\): 2s/);
  assert.match(html, /every new branch has an edge-case test/);
  assert.match(html, /PACE\.md written by a sub-agent \(a fresh view\)/, 'who wrote the pace record is shown');
  assert.match(html, /Findings per review hour: [\d.]+ · real \d+ of 1 fail-round findings · escapes 0/, 'speed is shown with the escape side');

  // At close: the record, rewritten with the final numbers; no prompt text.
  K.stop(kit); sleep(50); assert.match(K.say(kit, 'ok').out, /the result \(explain page\)/);
  const file = kit.proj + '/docs/flow-stats/' + early[0]; const text = fs.readFileSync(file, 'utf8'); const rec = JSON.parse(text);
  assert.match(early[0], /^\d{4}-\d{2}-\d{2}-add-login\.json$/);
  assert.equal(rec.type, 'feature'); assert.equal(rec.closed, 'done'); assert.equal(rec.card, null);
  assert.ok(rec.waitMs >= WAIT_MS + 50 && rec.workMs === rec.totalMs - rec.waitMs, JSON.stringify(rec));
  const code = rec.reviews.byLens.code; assert.ok(Number.isInteger(code.reviewMs) && code.reviewMs >= 0); // T14: the per-lens value fields; the time is measured
  assert.deepEqual(rec.reviews, { rounds: 2, failRounds: 1, byLens: { code: { rounds: 2, fail: 1, findings: 1, sev: {}, real: 0, judged: 1, reviewMs: code.reviewMs, round1: 1, later: 0, afterPass: 0, critAfterPass: 0 } } });
  assert.ok(rec.estimate && rec.estimate.missing >= 0 && Array.isArray(rec.estimate.tasks), 'T14: the record holds the estimate section');
  assert.deepEqual(rec.findingCategories, { 'code-edge': 1 });
  assert.ok(rec.runs.some((r) => r.what === 'red' && r.ok === false) && rec.runs.every((r) => Number.isInteger(r.ms)));
  assert.equal(rec.agents.count, 5, 'critic, two reviewers, two pace writers: ' + JSON.stringify(rec.agents));
  assert.equal(rec.agents.models['codebase-owner · ' + /model:\s*(\S+)/.exec(fs.readFileSync(kit.claude + '/agents/codebase-owner.md', 'utf8'))[1]], 2);
  assert.ok(rec.blocks['flow-guard'] >= 1, JSON.stringify(rec.blocks));
  assert.ok(rec.cost && rec.cost.alwaysLoaded > 0 && rec.kit && /^[0-9a-f]{12}$/.test(rec.kit.files));
  assert.ok(rec.phases.explain && rec.phases.plan.waitMs >= WAIT_MS);
  assert.deepEqual(rec.pace, { none: false, by: 'sub-agent' });
  // The task line is kept only in the record's texts (flow logs, record version 2); the prompt and the finding texts are nowhere.
  const numbers = JSON.stringify(Object.assign({}, rec, { texts: undefined })); assert.ok(rec.texts && JSON.stringify(rec.texts).includes('add login'), 'the task line is in the texts'); assert.ok(JSON.stringify(rec.texts).includes('edge-case test'), 'the pace change is in the texts');
  for (const bad of [PROMPT, 'add login', 'null check', 'edge-case test']) assert.ok(!numbers.includes(bad), 'no prompt, task or finding text outside the texts: ' + bad);
  for (const bad of [PROMPT, 'null check']) assert.ok(!text.includes(bad), 'no prompt or finding text anywhere in the record: ' + bad); // 'edge-case test' is a pace change: kept in the texts
  assert.match(ok(K.cli(kit, 'stats'), 'stats').out, /^Flow stats: 1 flow\nMedian work time by type: feature \d+s \(1\)/);
});

test('A trivial flow: pace --none with its reason; the next flow keeps the last one\'s summary in the history', () => {
  const kit = K.install('repo'); fs.mkdirSync(kit.proj + '/src', { recursive: true }); fs.writeFileSync(kit.proj + '/src/login.js', 'module.exports = 1;\n'); // its tests pass
  ok(K.cli(kit, 'start', 'bug', 'fix a typo'), 'start');
  fs.mkdirSync(kit.proj + '/.flow', { recursive: true }); fs.writeFileSync(kit.proj + '/.flow/tasks.json', JSON.stringify(K.TASKS));
  const s = K.state(kit); s.phase = 'retro'; s.tasks = K.TASKS.map((t) => Object.assign({ redSeen: true }, t)); s.current = 'T1';
  kit.L.writeState(kit.proj, s); fs.writeFileSync(kit.proj + '/.flow/RETRO.md', '- one lesson\n');
  ok(K.cli(kit, 'decision', '--none', 'nothing decided'), 'decision');
  assert.match(K.cli(kit, 'pace', '--none').err, /give the reason: pace --none "<reason>"/);
  assert.match(ok(K.cli(kit, 'pace', '--none', 'a one-line typo fix'), 'pace none').out, /^No pace record: a one-line typo fix\.$/m);
  ok(K.cli(kit, 'verify'), 'a full run after the records'); ok(K.cli(kit, 'next'), 'retro → explain without PACE.md');
  const pr = JSON.parse(fs.readFileSync(kit.proj + '/docs/flow-stats/' + fs.readdirSync(kit.proj + '/docs/flow-stats')[0], 'utf8')); assert.deepEqual(pr.pace, { none: true, by: null }, 'pace --none is counted');
  K.say(kit, '/flow stop');
  ok(K.cli(kit, 'start', 'bug', 'another'), 'the next flow');
  const h = JSON.parse(ok(K.cli(kit, 'timeline', '--history', '--json'), 'history').out);
  assert.equal(h.length, 1); assert.equal(h[0].type, 'bug'); assert.equal(h[0].how, 'stopped');
});

/** A feature flow driven to its review phase (critic, approval, red, build, verify), through the installed kit. */
function toReview(kit, started) {
  if (!started) ok(K.cli(kit, 'start', 'feature', 'add login'), 'start'); K.readBack(kit); ok(K.cli(kit, 'next'), 'questions → plan'); ok(K.planReady(kit), 'critic');
  ok(K.say(kit, 'ok'), 'approve'); ok(K.cli(kit, 'next'), 'plan → tests');
  ok(K.write(kit, 'src/_tests/login.test.js', "require('node:test')('login', () => {});\n"), 'the test'); ok(K.cli(kit, 'red'), 'red');
  ok(K.cli(kit, 'next'), 'tests → build'); ok(K.write(kit, 'src/login.js', 'module.exports = 1;\n'), 'build');
  ok(K.cli(kit, 'verify'), 'verify');
  for (const ph of ['build', 'simplify', 'verify']) ok(K.cli(kit, 'next'), ph);
}

test('Gaming the numbers: real findings need evidence, the records are the engine\'s, a hand edit is refused at close, the depth cannot shrink', () => {
  const kit = K.install('repo'); toReview(kit);
  const sig = () => K.sig('codebase-owner', 'code', K.hashOf(kit, 'code'));
  // Round 1: two findings; the fix round touches only the file of the first. The second has no follow-up: not real.
  ok(K.write(kit, '.flow/REVIEW.md', sig() + 'RESULT: FAIL\n## Fix\n- off by one in src/login.js [code-edge] [high]\n- a stale comment in src/other.js [code-stale-docs] [low]\n## Skipped\n', 'codebase-owner-1'), 'round 1');
  ok(K.cli(kit, 'next'), 'review FAIL → build');
  ok(K.write(kit, 'src/login.js', 'module.exports = 2;\n'), 'the fix of the first finding'); ok(K.cli(kit, 'verify'), 'verify');
  for (const ph of ['build', 'simplify', 'verify']) ok(K.cli(kit, 'next'), 'round 2 ' + ph);
  ok(K.write(kit, '.flow/REVIEW.md', sig() + 'RESULT: PASS\n## Fix\n## Skipped\n', 'codebase-owner-2'), 'round 2'); ok(K.cli(kit, 'next'), 'review → retro');
  const sm = JSON.parse(ok(K.cli(kit, 'timeline', '--json'), 'timeline').out);
  assert.equal(sm.judgedFindings, 2); assert.equal(sm.realFindings, 1, 'the finding nobody followed up is not real');
  assert.deepEqual(sm.severity, { high: 1, low: 1 }, 'severity is the reviewer\'s tag');
  assert.match(ok(K.cli(kit, 'timeline'), 'table').out, /^Findings per review hour: [\d.]+ · real 1 of 2 fail-round findings · escapes 0 \(/m);

  // The pace agent (or anyone in retro) cannot lower the review depth: a dropped checklist line is refused until it is back.
  const rv = kit.claude + '/skills/flow/review.md'; const before = fs.readFileSync(rv, 'utf8');
  fs.writeFileSync(kit.proj + '/.flow/RETRO.md', '- one lesson\n'); ok(K.cli(kit, 'decision', '--none', 'nothing decided'), 'decision');
  ok(K.write(kit, '.claude/skills/flow/review.md', before.replace(/^.*\[code-edge\].*\n/m, ''), 'general-purpose-1'), 'a retro edit that drops a check');
  assert.match(K.cli(kit, 'next').err, /review checklist items were removed during this flow: \[code-edge\] \(\.claude\/skills\/flow\/review\.md\)\. Put them back, or the user types "depth ok"/);
  ok(K.write(kit, '.claude/skills/flow/review.md', before, 'general-purpose-1'), 'put back');
  ok(K.write(kit, '.flow/PACE.md', '# PACE\nWork time: 1m · waiting for you: 0s\n## Time sinks\n1. Review round 1: 1s\n## Changes\n- none: small\n## For the user\n1. Change: skip the security lens on one-line diffs · Saves: 2m · Risk: a missed injection\n', 'general-purpose-2'), 'a reduction, as a proposal for the user');
  ok(K.cli(kit, 'verify'), 'a full run after the records'); ok(K.cli(kit, 'next'), 'retro → explain: a reduction under "For the user" is advice, not applied');
  const rec = fs.readdirSync(kit.proj + '/docs/flow-stats')[0]; const recRel = 'docs/flow-stats/' + rec;

  // The records are the engine's: Write, Edit and Bash to the stats record, and Bash to the timeline, are blocked.
  assert.match(K.write(kit, recRel, '{}').err, /the flow stats records .* are written by the engine from the timeline only/);
  assert.equal(K.pre(kit, 'Edit', { file_path: kit.proj + '/' + recRel, old_string: '"v"', new_string: '"w"' }).code, 2);
  assert.equal(K.bash(kit, 'echo {} > ' + recRel).code, 2);
  assert.equal(K.bash(kit, 'rm -r docs/flow-stats').code, 2);
  assert.match(K.bash(kit, 'echo x >> "' + kit.L.statePath(kit.proj).replace(/\.json$/, '.timeline.jsonl') + '"').err, /the hooks' own records/);
  ok(K.explainPage(kit), 'explain page');
  assert.match(fs.readFileSync(kit.proj + '/.flow/explain.html', 'utf8'), /For you to decide \(not applied\): Change: skip the security lens/);

  // A record changed by hand (outside the hooks) is refused at close; the engine rewrites it from the timeline.
  const file = kit.proj + '/' + recRel; const good = fs.readFileSync(file, 'utf8');
  fs.writeFileSync(file, good.replace(/"real": 1/, '"real": 2'));
  assert.match(K.say(kit, 'it looks off').out, /./); // words at the explain stop: an escape signal (the user found something)
  const refused = K.say(kit, 'ok').out;
  assert.match(refused, /Nothing was approved: the flow stats record docs\/flow-stats\/.* was changed after the engine wrote it: its numbers come from the timeline only, never by hand\. Rewrite it from the timeline: .*stats --rewrite/);
  assert.equal(K.state(kit).active, true);
  ok(K.cli(kit, 'stats', '--rewrite'), 'rewrite'); ok(K.explainPage(kit), 'rebuilt');
  assert.match(K.say(kit, 'ok').out, /the result \(explain page\)/);
  const r = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepEqual([r.findings.real, r.findings.judged, r.escapes.reopened, r.escapes.total], [1, 2, 1, 1]);
  assert.deepEqual(r.files.sort(), ['src/_tests/login.test.js', 'src/login.js']);
});

test('Review fix 2: a hand-made wait event cannot inflate waiting time; records changed after close are not counted by stats', () => {
  const kit = K.install('repo'); toReview(kit);
  const tl = kit.L.statePath(kit.proj).replace(/\.json$/, '.timeline.jsonl');
  fs.appendFileSync(tl, JSON.stringify({ t: new Date().toISOString(), k: 'wait', from: new Date(Date.now() - 5 * 3600000).toISOString(), ms: 5 * 3600000, phase: 'build', stop: true }) + '\n');
  fs.appendFileSync(tl, JSON.stringify({ t: new Date(Date.now() + 86400000).toISOString(), k: 'run', what: 'verify test', cmd: 'x', ms: 1, ok: true }) + '\n');
  const sm = JSON.parse(ok(K.cli(kit, 'timeline', '--json'), 'timeline').out);
  assert.ok(sm.waitMs <= sm.totalMs && sm.waitMs < 60000, 'waiting is clamped to what the timeline allows: ' + sm.waitMs + ' of ' + sm.totalMs);
  assert.ok(sm.rejected >= 1, 'the event from the future is rejected: ' + sm.rejected);
  // Close a flow, then change its record outside the engine (a git checkout, a script): stats leave it out and name it.
  ok(K.write(kit, '.flow/REVIEW.md', K.sig('codebase-owner', 'code', K.hashOf(kit, 'code')) + 'RESULT: PASS\n## Fix\n## Skipped\n', 'codebase-owner-1'), 'review'); ok(K.cli(kit, 'next'), '→ retro');
  fs.writeFileSync(kit.proj + '/.flow/RETRO.md', '- a\n'); ok(K.cli(kit, 'decision', '--none', 'n'), 'decision'); ok(K.cli(kit, 'pace', '--none', 'tiny'), 'pace'); ok(K.cli(kit, 'verify'), 'verify'); ok(K.cli(kit, 'next'), '→ explain');
  ok(K.explainPage(kit), 'page'); assert.match(K.say(kit, 'ok').out, /the result \(explain page\)/);
  const dir = kit.proj + '/docs/flow-stats'; const f = dir + '/' + fs.readdirSync(dir)[0];
  assert.match(ok(K.cli(kit, 'stats'), 'stats').out, /^Flow stats: 1 flow/m);
  fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace(/"workMs": \d+/, '"workMs": 1'));
  fs.writeFileSync(dir + '/2026-01-01-made-up.json', JSON.stringify({ v: 1, type: 'feature', workMs: 1 }));
  const st = ok(K.cli(kit, 'stats'), 'stats').out;
  assert.match(st, /^No flow stats yet/m, 'both records are left out: ' + st);
  assert.match(st, /^Not counted: 2026-01-01-made-up\.json \(not in this machine's ledger\), \d{4}-\d{2}-\d{2}-add-login\.json \(changed after the engine wrote it\)$/m);
});

test('Review fix 3: a checklist line dropped in BUILD (before retro) blocks leaving retro until it is back or the user types "depth ok"', () => {
  const kit = K.install('repo'); toReview(kit);
  const rv = kit.claude + '/skills/flow/review.md'; const before = fs.readFileSync(rv, 'utf8');
  ok(K.write(kit, '.claude/skills/flow/review.md', before.replace(/^.*\[sec-input\].*\n/mg, '')), 'the main agent drops a check while building');
  ok(K.cli(kit, 'verify'), 'verify');
  ok(K.write(kit, '.flow/REVIEW.md', K.sig('codebase-owner', 'code', K.hashOf(kit, 'code')) + 'RESULT: PASS\n## Fix\n## Skipped\n', 'codebase-owner-1'), 'review'); ok(K.cli(kit, 'next'), '→ retro');
  fs.writeFileSync(kit.proj + '/.flow/RETRO.md', '- a\n'); ok(K.cli(kit, 'decision', '--none', 'n'), 'decision'); ok(K.cli(kit, 'pace', '--none', 'tiny'), 'pace');
  assert.match(K.cli(kit, 'next').err, /review checklist items were removed during this flow: \[sec-input\] \(\.claude\/skills\/flow\/review\.md\)/);
  assert.match(K.say(kit, 'depth ok').out, /The user accepted the lower review depth/);
  ok(K.cli(kit, 'verify'), 'verify'); ok(K.cli(kit, 'next'), '→ explain after the user\'s depth ok');
});

test('Re-check 1: "depth ok" typed at the questions stop is not taken as the answers to the questions page', () => {
  const kit = K.install('repo'); ok(K.cli(kit, 'start', 'feature', 'x'), 'start');
  fs.writeFileSync(kit.proj + '/.flow/questions.html', '<html>'); ok(K.cli(kit, 'asked'), 'asked');
  assert.match(K.say(kit, 'depth ok').out, /depth ok: no checklist item was removed\. Nothing changed\./);
  assert.equal(K.state(kit).answered, false, 'the questions still wait');
  assert.match(K.cli(kit, 'next').err, /the questions page waits for the user/);
});

test('Re-check 3 and 4: with a REAL install baseline, an id removed between flows is named at the next start and blocks the close; no baseline is said at start and by the doctor', () => {
  process.env.AGENTIO_NO_KIT_CACHE = '1'; let kit; try { kit = K.install('repo'); } finally { delete process.env.AGENTIO_NO_KIT_CACHE; }
  const P = require(kit.claude + '/hooks/flow-pace.js'); const base = P.baselinePath(kit.L, kit.root);
  assert.ok(JSON.parse(fs.readFileSync(base, 'utf8'))['.claude/skills/flow/review.md'].includes('sec-input'), 'the installer wrote the baseline');
  const rv = kit.claude + '/skills/flow/review.md'; fs.writeFileSync(rv, fs.readFileSync(rv, 'utf8').replace(/^.*\[sec-input\].*\n/mg, '')); // between flows: no flow open
  git(kit.root, 'add -A'); git(kit.root, 'commit -qm drop');
  const start = ok(K.cli(kit, 'start', 'feature', 'add login'), 'start').out;
  assert.match(start, /^Review checklist items removed since the install: \[sec-input\] \(\.claude\/skills\/flow\/review\.md\)\. This flow cannot close until they are back or the user types "depth ok"\.$/m);
  toReview(kit, true);
  ok(K.write(kit, '.flow/REVIEW.md', K.sig('codebase-owner', 'code', K.hashOf(kit, 'code')) + 'RESULT: PASS\n## Fix\n## Skipped\n', 'codebase-owner-1'), 'review'); ok(K.cli(kit, 'next'), '→ retro');
  fs.writeFileSync(kit.proj + '/.flow/RETRO.md', '- a\n'); ok(K.cli(kit, 'decision', '--none', 'n'), 'decision'); ok(K.cli(kit, 'pace', '--none', 'tiny'), 'pace');
  assert.match(K.cli(kit, 'next').err, /review checklist items were removed during this flow: \[sec-input\] \(\.claude\/skills\/flow\/review\.md\)/);
  // No baseline (a moved or re-cloned repo): said at start, and by the doctor.
  K.say(kit, '/flow stop'); fs.rmSync(base);
  assert.match(ok(K.cli(kit, 'start', 'bug', 'y'), 'start').out, /^No review-depth baseline for this kit \(moved, re-cloned or installed before it\): run the installer again to create one/m);
  const d = K.cp.spawnSync(process.execPath, [path.join(K.ROOT, 'install.js'), '--doctor', kit.root], { encoding: 'utf8', env: K.cleanEnv() });
  assert.match(d.stdout, /^\? review depth +no baseline \(moved, re-cloned or an older install\) — fix: node install\.js /m);
});

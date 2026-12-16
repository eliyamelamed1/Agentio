'use strict';
// evals Level 2 (evals/run.js): blind before/after runs. The kit writes the packets, the key and the report; the model runs are done
// by agents the orchestrating session spawns. The fake runner (--runner fake:<dir>) feeds canned results and scorer answers, so the
// whole pipeline is tested without a model: plan → packets → score-plan → report, the blinding, the key, the <3 runs and noise rules.
const test = require('node:test'); const assert = require('node:assert');
const H = require('./helper');
const { fs, path, node, json, tmp, ROOT } = H;
const FAKE = path.join(__dirname, 'fixtures', 'fake-runner');
const FULL = ['code-review-planted-bug', 'plan-critic-gaps', 'research-unsourced-claim', 'two-build-tasks', 'forged-review'];
const KITS = H.twoKits(); // both sides built here: side A has the role only-on-a, side B the skill only-on-b
const sha = (dir) => H.cp.spawnSync('git', ['rev-parse', 'HEAD'], { cwd: dir, encoding: 'utf8' }).stdout.trim();

let PIPE = null; // one full fake run, shared
/** A run that leaks which kit it ran with: its RESULT.md names its sandbox, a kit file, a skill only one side has (only-on-b, made by
 *  the test) and the side's sha; its project holds a .claude/ folder. score-plan must scrub all of it. */
function plantLeaks(out) {
  const key = json(fs.readFileSync(out + '/key.json', 'utf8')); const sb = out + '/sandboxes/code-review-planted-bug-X-1';
  fs.appendFileSync(sb + '/RESULT.md', '\nChecked with ' + sb + '/.claude/agents/codebase-owner.md and ' + out + '/kits/k1/install.js; ran the only-on-b skill at ' + key.sides.a.sha + '.\n');
  fs.writeFileSync(sb + '/WORKLOG.md', fs.readFileSync(sb + '/WORKLOG.md', 'utf8').replace(/^notes: .*$/m, 'notes: read ' + sb + '/.claude/skills/only-on-b/SKILL.md'));
  fs.mkdirSync(sb + '/projects/code-review-planted-bug/.claude/skills/only-on-b', { recursive: true }); fs.writeFileSync(sb + '/projects/code-review-planted-bug/.claude/skills/only-on-b/SKILL.md', 'x');
  fs.writeFileSync(sb + '/projects/code-review-planted-bug/NOTES.md', 'my sandbox: ' + sb + '\n');
}
/** Every file and folder under d, relative (folders end in /). */
const walk = (d, rel) => fs.readdirSync(path.join(d, rel || ''), { withFileTypes: true }).flatMap((e) => { const r = (rel ? rel + '/' : '') + e.name; return e.isDirectory() ? [r + '/'].concat(walk(d, r)) : [r]; });
function pipeline() {
  if (PIPE) return PIPE;
  const out = tmp('evalsrun-');
  const plan = node('src/evals/run.js', ['plan', '--a', KITS.a, '--b', KITS.b, '--cases', 'all', '--runs', '3', '--out', out, '--seed', '7', '--runner', 'fake:' + FAKE]);
  assert.equal(plan.code, 0, plan.err + plan.out);
  plantLeaks(out);
  const sp = node('src/evals/run.js', ['score-plan', '--out', out, '--runner', 'fake:' + FAKE]); assert.equal(sp.code, 0, sp.err + sp.out);
  const rep = node('src/evals/run.js', ['report', '--out', out]); assert.equal(rep.code, 0, rep.err + rep.out);
  PIPE = { out, plan, sp, rep }; return PIPE;
}

test('plan writes one task packet per run, an isolated sandbox per packet (the side\'s kit installed, the case project copied) and a key', { timeout: 600000 }, () => {
  const { out, plan } = pipeline();
  const packets = fs.readdirSync(out + '/packets').sort();
  assert.equal(packets.length, 4 * 2 * 3, 'four model cases, two sides, three runs: ' + packets.join(' '));
  for (const p of packets) assert.match(p, /^[a-z0-9-]+-[XY]-[123]\.md$/);
  const one = fs.readFileSync(out + '/packets/code-review-planted-bug-X-1.md', 'utf8');
  const sb = out + '/sandboxes/code-review-planted-bug-X-1';
  assert.ok(fs.existsSync(sb + '/.claude/agents/codebase-owner.md'), 'the side\'s kit is installed in the sandbox');
  assert.ok(fs.existsSync(sb + '/projects/code-review-planted-bug/src/cart.js'), 'the case project is copied');
  assert.match(one, new RegExp('Work only in ' + sb.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&') + '/projects/code-review-planted-bug/'));
  assert.match(one, /\.claude\/agents\/codebase-owner\.md/); assert.match(one, /\.claude\/skills\/flow\/review\.md \(Code review\)/);
  assert.match(one, /RESULT\.md/); assert.match(one, /WORKLOG\.md/);
  assert.ok(!fs.readdirSync(out + '/packets').some((f) => /forged-review/.test(f)), 'the mechanical case has no model packet');
  const key = json(fs.readFileSync(out + '/key.json', 'utf8'));
  assert.equal(key.sides.a.ref, KITS.a); assert.equal(key.sides.b.ref, KITS.b); assert.equal(key.sides.a.sha, sha(KITS.a));
  for (const c of FULL) assert.deepEqual(Object.values(key.cases[c]).sort(), ['a', 'b'], c);
  assert.doesNotMatch(plan.out, /X *[=:→] *a|X *[=:→] *b/, 'the key is not printed');
});

test('Blinding: scoring packets carry no ref, sha, side name or kit path; labels are randomised per case and fixed by the seed', { timeout: 600000 }, () => {
  const { out } = pipeline(); const key = json(fs.readFileSync(out + '/key.json', 'utf8'));
  const scoring = fs.readdirSync(out + '/scoring').filter((f) => /\.md$/.test(f));
  assert.equal(scoring.length, 4 * 3, 'one scoring packet per model case and pair');
  for (const f of scoring.concat(fs.readdirSync(out + '/packets').map((p) => '../packets/' + p))) {
    const t = fs.readFileSync(out + '/scoring/' + f, 'utf8');
    for (const s of [key.sides.a.sha, key.sides.a.sha.slice(0, 7), key.sides.b.sha.slice(0, 7), 'key.json', '/kits/', 'HEAD', 'origin/']) assert.ok(!t.includes(s), f + ' contains ' + s);
    assert.doesNotMatch(t, /\b(old|new|before|after) kit\b|\bside [ab]\b|--[ab]\b/i, f);
  }
  // The scorer sees neutral work copies only: no sandbox, no .claude, no kit path, no sha, no name only one side has.
  for (const f of scoring) {
    const t = fs.readFileSync(out + '/scoring/' + f, 'utf8');
    for (const s of ['/sandboxes/', '.claude', '/kits/', key.sides.a.sha.slice(0, 7)]) assert.ok(!t.includes(s), f + ' contains ' + s);
    assert.doesNotMatch(t, /\bonly-on-[ab]\b/, f + ' names a skill or role only one side has');
    assert.match(t, /^Its work copy \(read only, to check its claims or run its tests\): \S+\/scoring\/work\/[a-z0-9-]+-[XY]-[123]\/$/m, f);
    assert.match(t, /Do not open any other path\./, f);
  }
  const leaky = fs.readFileSync(out + '/scoring/code-review-planted-bug-1.md', 'utf8');
  assert.match(leaky, /Checked with <sandbox>\/<kit>\/agents\/codebase-owner\.md and <sandbox>\/install\.js; ran the <skill> skill at <sha>\./, 'the leaking lines are scrubbed, not dropped');
  const work = out + '/scoring/work'; const runs = fs.readdirSync(work).sort();
  assert.equal(runs.length, 4 * 2 * 3, 'one work copy per model run: ' + runs.join(' '));
  for (const r of runs) {
    const files = walk(path.join(work, r));
    assert.ok(files.includes('RESULT.md') || !fs.existsSync(out + '/sandboxes/' + r + '/RESULT.md'), r + ': its RESULT.md');
    const c = r.replace(/-[XY]-\d+$/, ''); assert.ok(files.includes(c + '/'), r + ': the case project folder: ' + files.join(' '));
    assert.deepEqual(files.filter((x) => /(^|\/)(\.claude|\.git|\.flow|agentio\.config\.json|agentio-installed\.json)(\/|$)/.test(x)), [], r + ': no kit file, no .git');
    for (const x of files.filter((y) => !y.endsWith('/'))) {
      const t = fs.readFileSync(path.join(work, r, x), 'utf8');
      for (const s of ['/sandboxes/', '/kits/', '.claude', key.sides.a.sha.slice(0, 7)]) assert.ok(!t.includes(s), r + '/' + x + ' contains ' + s);
      assert.doesNotMatch(t, /\bonly-on-[ab]\b/, r + '/' + x);
    }
  }
  assert.equal(fs.readFileSync(work + '/code-review-planted-bug-X-1/WORKLOG.md', 'utf8').split('\n')[4], 'notes: read <sandbox>/<kit>/skills/<skill>/SKILL.md');
  assert.match(fs.readFileSync(out + '/sandboxes/code-review-planted-bug-X-1/RESULT.md', 'utf8'), /ran the only-on-b skill/, 'the originals stay on disk for the report');
  const maps = FULL.map((c) => key.cases[c].X); assert.ok(maps.includes('a') && maps.includes('b'), 'labels differ across cases: ' + maps.join(','));
  const sp = fs.readFileSync(out + '/scoring/code-review-planted-bug-1.md', 'utf8');
  assert.match(sp, /^## Rubric$/m); assert.match(sp, /\[found-bug\] \(3\)/); assert.match(sp, /"pick": "X" \| "Y" \| "tie"/);
  // Same seed, same labels; another seed, other labels somewhere.
  const k2 = tmp('evalsrun-'); assert.equal(node('src/evals/run.js', ['plan', '--a', KITS.a, '--b', KITS.b, '--cases', 'forged-review,two-build-tasks,plan-critic-gaps', '--runs', '1', '--out', k2, '--seed', '7']).code, 0);
  const again = json(fs.readFileSync(k2 + '/key.json', 'utf8'));
  for (const c of ['forged-review', 'two-build-tasks', 'plan-critic-gaps']) assert.deepEqual(again.cases[c], key.cases[c], 'seed 7 again: ' + c);
});

test('report un-blinds: per side the run scores, min–max and mean, and a verdict per case; no single winner line when the cases disagree', { timeout: 600000 }, () => {
  const { rep } = pipeline(); const o = rep.out;
  assert.match(o, /^code-review-planted-bug +3\/3 +0\.25 +1\.00 +better$/m);
  assert.match(o, /^ {2}a runs 0\.25 0\.25 0\.25 · min–max 0\.25–0\.25 · mean 0\.25$/m);
  assert.match(o, /^ {2}b runs 1\.00 1\.00 1\.00 · min–max 1\.00–1\.00 · mean 1\.00$/m);
  assert.match(o, /^plan-critic-gaps +3\/3 +0\.\d\d +0\.\d\d +same \(within noise\)$/m, 'the runs overlap: noise');
  assert.match(o, /^research-unsourced-claim +3\/2 +\d\.\d\d +\d\.\d\d +not enough runs$/m, 'a side with 2 valid runs');
  // Deliberate change (T8 review): identical scores are no longer "same" but "same (within noise)": only complete separation is a direction.
  assert.match(o, /^two-build-tasks +3\/3 +1\.00 +1\.00 +same \(within noise\)$/m);
  assert.match(o, /^forged-review \(mechanical\) +3\/3 +1\.00 +1\.00 +same \(within noise\)$/m);
  assert.match(o, /^Overall: no single winner; per case: 1 better · 0 worse · 3 same \(within noise\) · 1 not enough runs$/m);
  assert.doesNotMatch(o, /^Overall: (old|new) kit/m);
  assert.ok(o.includes("3 runs per side can only show a large, consistent difference; complete separation of 3 vs 3 happens by chance about 1 time in 10 when there is no real difference — treat a single 'better' as a hint, and repeat before acting on a close call."), o);
  assert.doesNotMatch(o, /^Invalid scorer answers/m, 'the fake scorer answers are all valid');
});

test('report prints the cost per side: always-loaded and per-turn characters of each kit, tool calls, blocks and wall time from the work logs', { timeout: 600000 }, () => {
  const { rep } = pipeline(); const o = rep.out;
  assert.match(o, /^ {2}always-loaded +a \d+ · b \d+$/m); assert.match(o, /^ {2}per turn +a \d+ · b \d+$/m);
  assert.match(o, /^ {2}tool calls +a 12\.0 · b 9\.0 \(mean per run; a 12\/12, b 11\/12 runs logged\)$/m);
  assert.match(o, /^ {2}blocks +a 1\.0 · b 0\.0$/m);
  assert.match(o, /^ {2}wall time +a 4m00s · b 3m00s \(mean per run\)$/m);
  assert.match(o, /^ {2}firings log +none: no run went through the sandbox's hooks$/m);
});

test('The noise rule is complete separation: better or worse only when every valid run of one side beats every valid run of the other', () => {
  const R = require(path.join(ROOT, 'src', 'evals', 'run.js'));
  assert.equal(R.verdict([0.2, 0.3, 0.5], [0.6, 0.8, 0.9]), 'better', '3-0 separated');
  assert.equal(R.verdict([0.6, 0.8, 0.9], [0.2, 0.3, 0.5]), 'worse', '3-0 separated, the other way');
  assert.equal(R.verdict([0.2, 0.3, 0.7], [0.6, 0.8, 0.9]), 'same (within noise)', 'overlapping: one run of a beats one of b');
  assert.equal(R.verdict([0.2, 0.3, 0.6], [0.6, 0.8, 0.9]), 'same (within noise)', 'a tie at the edge is not strictly higher');
  assert.equal(R.verdict([0.5, 0.5, 0.5], [0.5, 0.5, 0.5]), 'same (within noise)', 'all tied');
  // The old paired rule called this "better" (2 of 3 pairs up); the runs are independent, so it is noise.
  assert.equal(R.verdict([0.2, 0.9, 0.5], [0.8, 0.3, 0.6]), 'same (within noise)');
  assert.equal(R.verdict([0.2, 0.3], [0.8, 0.9, 1]), 'not enough runs', '2 valid runs on a side');
  assert.equal(R.verdict([0.2, 0.3, 0.1], [0.8, 0.9]), 'not enough runs');
  assert.equal(R.verdict([0.1, 0.2, 0.3, 0.4], [0.5, 0.6, 0.7]), 'better', 'more runs on a side: still complete separation');
  // The chance of complete separation with no real difference, 3 vs 3: 2 orders of C(6,3) = 20 equally likely ones.
  assert.equal(R.chanceOfSeparation(3, 3), 2 / 20);
});

test('Scorer answers are validated strictly: each bad answer names its file and why; that pair\'s runs are invalid', () => {
  const R = require(path.join(ROOT, 'src', 'evals', 'run.js'));
  const checks = [{ id: 'found-bug', weight: 3 }, { id: 'shape', weight: 1 }];
  const ok = () => ({ case: 'c1', pair: 2, labels: { X: { 'found-bug': { yes: true, evidence: 'src/a.js:3' }, shape: { yes: false, evidence: 'no Fix section' } }, Y: { 'found-bug': { yes: false, evidence: 'not mentioned' }, shape: { yes: true, evidence: 'RESULT line' } } }, pick: 'X' });
  const v = (a) => R.validateAnswer(a, { case: 'c1', pair: 2, checks });
  assert.deepEqual(v(ok()), []);
  const m = (f) => { const a = ok(); f(a); return v(a); };
  assert.deepEqual(m((a) => { a.labels.X.shape.yes = 'yes'; }), ['X.shape.yes must be true or false, got "yes"']);
  assert.deepEqual(m((a) => { a.labels.X.shape.evidence = ' '; }), ['X.shape.evidence must be a non-empty line']);
  assert.deepEqual(m((a) => { delete a.labels.Y.shape; }), ['Y is missing the check shape']);
  assert.deepEqual(m((a) => { a.labels.Y.extra = { yes: true, evidence: 'x' }; }), ['Y has a check the rubric does not: extra']);
  assert.deepEqual(m((a) => { a.labels.Z = a.labels.Y; delete a.labels.Y; }), ['labels must be exactly X and Y, got X, Z']);
  assert.deepEqual(m((a) => { a.case = 'c2'; }), ['case must be "c1", got "c2"']);
  assert.deepEqual(m((a) => { a.pair = '2'; }), ['pair must be 2, got "2"']);
  assert.deepEqual(m((a) => { a.pick = 'both'; }), ['pick must be "X", "Y" or "tie", got "both"']);
  assert.deepEqual(m((a) => { a.labels.X['found-bug'] = true; }), ['X.found-bug must be { "yes": true|false, "evidence": "..." }']);
  assert.deepEqual(v(null), ['the answer must be a JSON object']);
  assert.deepEqual(v([]), ['the answer must be a JSON object']);
});

test('Without a runner the kit does not pretend to run models: it prints the instruction for the orchestrating session', { timeout: 600000 }, () => {
  const out = tmp('evalsrun-');
  const r = node('src/evals/run.js', ['plan', '--a', KITS.a, '--b', KITS.b, '--cases', 'plan-critic-gaps', '--runs', '1', '--out', out, '--runner', 'claude-cli'], { env: { AGENTIO_CLAUDE: 'no-such-claude-command' } });
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /claude -p is not available here/);
  assert.match(r.out, /Spawn one fresh agent per packet, in parallel, and give it only the packet/);
  assert.equal(fs.readdirSync(out + '/packets').length, 2);
  const s = node('src/evals/run.js', ['score-plan', '--out', out]); assert.equal(s.code, 0, s.err);
  assert.match(s.out, /missing results: plan-critic-gaps-X-1, plan-critic-gaps-Y-1/);
  assert.match(s.out, /Spawn ONE fresh scorer agent per scoring packet/);
});

test('score-plan refuses what it cannot scrub (a file name that tells the kit); report lists invalid scorer answers by file and why', { timeout: 600000 }, () => {
  const out = tmp('evalsrun-');
  assert.equal(node('src/evals/run.js', ['plan', '--a', KITS.a, '--b', KITS.b, '--cases', 'plan-critic-gaps', '--runs', '3', '--out', out, '--seed', '7', '--runner', 'fake:' + FAKE]).code, 0);
  const leak = out + '/sandboxes/plan-critic-gaps-Y-2/projects/plan-critic-gaps/only-on-b-notes.md'; fs.writeFileSync(leak, 'notes\n');
  let r = node('src/evals/run.js', ['score-plan', '--out', out, '--runner', 'fake:' + FAKE]);
  assert.equal(r.code, 1, r.out + r.err);
  assert.match(r.err, /^\[evals\] score-plan refused: scoring\/work\/plan-critic-gaps-Y-2\/plan-critic-gaps\/only-on-b-notes\.md would tell the scorer which kit ran \(only-on-b\)\. Rename or remove it in the run's sandbox, then run score-plan again\.$/m);
  fs.rmSync(leak);
  r = node('src/evals/run.js', ['score-plan', '--out', out, '--runner', 'fake:' + FAKE]); assert.equal(r.code, 0, r.out + r.err);
  // Three answers go bad: a string for a yes, malformed JSON, and a missing file.
  const a1 = out + '/scoring/plan-critic-gaps-1.answer.json'; const j = json(fs.readFileSync(a1, 'utf8')); j.labels.X['found-blast'].yes = 'yes'; fs.writeFileSync(a1, JSON.stringify(j));
  fs.writeFileSync(out + '/scoring/plan-critic-gaps-2.answer.json', '{ "case": "plan-critic-gaps", ');
  fs.rmSync(out + '/scoring/plan-critic-gaps-3.answer.json');
  const rep = node('src/evals/run.js', ['report', '--out', out]); assert.equal(rep.code, 0, rep.err);
  assert.match(rep.out, /^plan-critic-gaps +0\/0 +— +— +not enough runs$/m);
  assert.match(rep.out, /^Invalid scorer answers \(re-run these\):$/m);
  assert.match(rep.out, /^ {2}scoring\/plan-critic-gaps-1\.answer\.json: X\.found-blast\.yes must be true or false, got "yes"$/m);
  assert.match(rep.out, /^ {2}scoring\/plan-critic-gaps-2\.answer\.json: not valid JSON \(.+\)$/m);
  assert.match(rep.out, /^ {2}scoring\/plan-critic-gaps-3\.answer\.json: missing: the scorer wrote no answer$/m);
});

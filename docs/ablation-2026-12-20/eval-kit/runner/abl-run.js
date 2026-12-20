'use strict';
// The runs of the three-way eval (evals/tri.md): Agentio, a peer kit and plain Claude on the same tasks. It calls a signed-in
// `claude -p` (the tests set TRI_CLAUDE to a stand-in script and run `check`, `run`, `results` and `report` on a fixture).
// node src/evals/tri-run.js check [--cases <dir>] [--tasks a,b] hidden tests fail on each start and pass on its reference (and follow-up)
//   node src/evals/tri-run.js run     --out <dir> --peer <checkout> --peer-hook <script> [--peer-parts a,b]
//                                     [--tasks a,b] [--sides agentio,peer,plain]
//                                     one task at a time, its sides at the same time; stops on a broken run or the plan's usage limit
//   node src/evals/tri-run.js steps   --out <dir>    the hidden tests on each Agentio step snapshot (how much each step added)
//   node src/evals/tri-run.js judge   --out <dir>    blind pairwise judges: every pair, both orders, every judge model
//   node src/evals/tri-run.js catches --out <dir>    is each defect Agentio's critic and reviewers found also in the other sides' code?
//   node src/evals/tri-run.js results --out <dir>    <dir>/results.json and the verdict (tri.js decide)
//   node src/evals/tri-run.js report  --out <dir>    the owner's page (Markdown) on stdout
// <dir> is a scratch folder outside the repo. Each run is <dir>/runs/<task>-<side>/: repo-*/ (the copy), calls/*.json (every claude
// answer), snaps/ (Agentio: the work as the flow left each phase), flow/ (Agentio: its .flow records), run.json (the numbers).
// A finished run (run.json) is never run again: after a stop, `run` goes on with what is left.
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');
const T = require('./tri.js');
const ROOT = path.resolve(__dirname, '..', '..', 'Agentio'); // the Agentio checkout (read only: its install.js)
const EVAL = path.resolve(__dirname, '..');
const SPEC = JSON.parse(fs.readFileSync(path.join(__dirname, 'tri-spec.json'), 'utf8'));
const TOOLS = ['Read', 'Edit', 'Write', 'Grep', 'Glob', 'Agent', 'Skill', 'TodoWrite'].concat(['node', 'npm', 'npx', 'pnpm', 'tsc', 'biome', 'git', 'ls', 'cat', 'cd', 'mkdir', 'find', 'grep', 'head', 'tail', 'wc',
  'rm', 'mv', 'cp', 'sed', 'echo', 'touch', 'diff', 'sort', 'pwd'].map((c) => 'Bash(' + c + ':*)')).join(',');
const RO_REVIEW = '## 4. One final read-only review\n\nSpawn ONE agent, `code-reviewer`, with the task text. It only READS the code (it cannot run anything or edit) and reports the bugs, missing cases and risks it sees, each with the file and line. Then YOU decide which findings are real, fix them, add a test for each, and run the whole suite again.\n';
const SELF_REVIEW = '## 4. A second pass on your own code\n\nDo not spawn an agent. Yourself, in this same context: run the whole suite, then write and run probes for edge and boundary inputs, bad input and timing at scale (large data, many calls). FIX what you find, add a test for each fix, and run the whole suite again.\n';
const ALL = ['agentio', 'plain', 'lean', 'leanr', 'peer', 'skills', 'agentio-nd', 'leanro', 'leand', 'tier0'];
const PEER_PARTS = '.claude,CLAUDE.md,AGENTS.md,scripts';
const PEER_EVENTS = { UserPromptSubmit: null, SessionStart: null, Stop: 60, PreToolUse: 120 };
const SNAP_EVERY_MS = 15000;

const argv = process.argv.slice(2);
const cmd = argv[0];
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const OUT = opt('--out') && path.resolve(opt('--out'));
const CASES = path.resolve(opt('--cases', path.join(EVAL, 'cases')));
const sh = (file, args, o) => cp.spawnSync(file, args, Object.assign({ encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }, o));
const git = (cwd, ...a) => { const r = sh('git', ['-c', 'user.email=eval@example.com', '-c', 'user.name=eval', '-c', 'core.hooksPath=/dev/null'].concat(a), { cwd }); if (r.status !== 0) throw new Error('git ' + a.join(' ') + ': ' + r.stderr); return r.stdout; };
const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const want = () => (opt('--tasks') ? opt('--tasks').split(',') : null);
const SAFE_ID = /^[a-z0-9][a-z0-9-]*$/; // ids and sides name folders the runner deletes: no path parts
const caseIds = () => { const all = fs.readdirSync(CASES).filter((d) => fs.existsSync(path.join(CASES, d, 'case.json')));
  const unknown = (want() || []).filter((id) => !all.includes(id));
  if (unknown.length) throw new Error('--tasks: no task ' + unknown.join(', ') + ' (there are ' + all.join(', ') + ')');
  return all.filter((d) => !want() || want().includes(d)); };
const cases = () => caseIds()
  .sort((a, b) => order(a) - order(b)).map((id) => { const dir = path.join(CASES, id); const c = readJson(path.join(dir, 'case.json'));
    if (c.id !== id || !SAFE_ID.test(id)) throw new Error(id + ': case.json id must equal its folder name (a-z, 0-9, -)');
    return Object.assign(c, { dir, task: fs.readFileSync(path.join(dir, 'task.md'), 'utf8').trim(), rubric: read(path.join(dir, 'rubric.md')),
      followText: c.followUp ? fs.readFileSync(path.join(dir, c.followUp.task), 'utf8').trim() : null }); });
const order = (id) => { const i = SPEC.tasks.indexOf(id); return i < 0 ? 99 : i; };
const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch (e) { return ''; } };
const copyDir = (from, to, skip) => fs.cpSync(from, to, { recursive: true, filter: (f) => !skip || !skip.includes(path.basename(f)) });

/** A fresh git repository at `to`: the template, the start, and for `ref` the reference over it, for `ref2` the follow-up's too. */
function materialize(c, to, which) {
  fs.mkdirSync(to, { recursive: true });
  if (c.template) copyDir(path.join(CASES, c.template), to);
  copyDir(path.join(c.dir, c.project), to);
  if (which !== 'start') copyDir(path.join(c.dir, c.reference), to);
  if (which === 'ref2') copyDir(path.join(c.dir, c.followUp.reference), to);
  git(to, 'init', '-q', '-b', 'main');
  git(to, 'add', '-A');
  git(to, 'commit', '-qm', 'start', '--allow-empty');
  return git(to, 'rev-parse', 'HEAD').trim();
}
/** The hidden tests of one phase, copied into a copy of the work (never into the run's repo, which a later call could read). */
function hiddenTests(c, hidden, repo, modulesFrom = repo) {
  const cut = fs.mkdtempSync(path.join(os.tmpdir(), 'trihidden-'));
  copyDir(repo, cut, ['.git', 'node_modules']);
  // The packages the side installed are linked, not copied: a side that added a package must not score 0 for it.
  if (fs.existsSync(path.join(modulesFrom, 'node_modules'))) fs.symlinkSync(path.join(modulesFrom, 'node_modules'), path.join(cut, 'node_modules'), 'junction');
  const files = Object.entries(hidden).map(([from, to]) => { fs.mkdirSync(path.dirname(path.join(cut, to)), { recursive: true }); fs.copyFileSync(path.join(c.dir, from), path.join(cut, to)); return to; });
  const env = Object.assign({}, process.env);
  delete env.NODE_TEST_CONTEXT;
  delete env.CLAUDE_PROJECT_DIR;
  const r = sh(process.execPath, ['--test', '--test-reporter=tap'].concat(files), { cwd: cut, env, timeout: 300000 });
  fs.rmSync(cut, { recursive: true, force: true });
  const num = (k) => { const m = new RegExp('^# ' + k + ' (\\d+)', 'm').exec(r.stdout || ''); return m ? Number(m[1]) : 0; };
  return { passed: num('pass'), total: num('tests'), out: (r.stdout || '') + (r.stderr || '') };
}

function check() {
  let bad = 0;
  const line = (name, s, f) => { const ok = s.passed < s.total && f.total > 0 && f.passed === f.total; if (!ok) bad++;
    console.log((ok ? '✓ ' : '✗ ') + name + '  start ' + s.passed + '/' + s.total + ' · reference ' + f.passed + '/' + f.total);
    if (!ok) console.log(f.out.split('\n').filter((l) => /^not ok|Error/.test(l)).slice(0, 8).join('\n')); };
  for (const c of cases()) {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'tricheck-'));
    const at = (w) => { const d = path.join(base, w); materialize(c, d, w); return d; };
    const start = at('start');
    const ref = at('ref');
    line(c.id, hiddenTests(c, c.hidden, start), hiddenTests(c, c.hidden, ref));
    if (c.stress) { const st = hiddenTests(c, c.stress, ref); const bs = hiddenTests(c, c.stress, start); const ok = st.total > 0; console.log((st.passed === st.total ? '✓ ' : '~ ') + c.id + ' stress on reference ' + st.passed + '/' + st.total + ' (start ' + bs.passed + '/' + bs.total + ')' + (ok ? '' : '\n' + st.out.split('\n').filter((l) => /not ok|Error|took/.test(l)).slice(0, 8).join('\n'))); }
    if (c.followUp) line(c.id + ' follow-up', hiddenTests(c, c.followUp.hidden, ref), hiddenTests(c, c.followUp.hidden, at('ref2')));
    fs.rmSync(base, { recursive: true, force: true });
  }
  process.exit(bad ? 1 : 0);
}

/** One claude -p call; its JSON answer kept as calls/<n>.json. Killed at `deadline` (a run's minutes). The prompt goes on stdin:
 * a judge prompt holds two diffs, and one argument over 128 KiB is refused by the system. */
function claude(cwd, callsDir, n, prompt, o) {
  const args = ['-p', '--model', o.model || SPEC.models.run, '--output-format', 'json', '--strict-mcp-config'].concat(o.bare
    ? ['--tools', '', '--setting-sources', '']
    : ['--allowedTools', TOOLS, '--setting-sources', 'project,local', '--max-turns', '400'], o.resume ? ['--resume', o.resume] : []);
  const env = Object.assign({}, process.env);
  delete env.CLAUDE_PROJECT_DIR;
  delete env.CLAUDECODE;
  delete env.NODE_TEST_CONTEXT;
  return new Promise((resolve) => {
    let out = '';
    let err = '';
    let killed = false;
    let done = false;
    let timer = null;
    const end = (j) => { if (done) return; done = true; clearTimeout(timer);
      if (callsDir) fs.writeFileSync(path.join(callsDir, n + '.json'), JSON.stringify(j, null, 2));
      resolve(j); };
    const failed = (e) => end({ is_error: true, result: 'claude did not start: ' + e.message });
    let child;
    try { // TRI_CLAUDE: a node script that stands in for claude (the runner's tests).
      child = env.TRI_CLAUDE ? cp.spawn(process.execPath, [env.TRI_CLAUDE].concat(args), { cwd, env, stdio: ['pipe', 'pipe', 'pipe'] })
        : cp.spawn('claude', args, { cwd, env, stdio: ['pipe', 'pipe', 'pipe'] });
    } catch (e) { failed(e);
    return; }
    timer = setTimeout(() => { killed = true; child.kill('SIGTERM'); }, Math.max(1000, (o.deadline || Date.now() + 900000) - Date.now()));
    child.on('error', failed);
    child.stdin.on('error', () => {}); // a child that exits before reading its prompt: its answer (or none) still ends the call
    child.stdin.end(prompt);
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('close', (code) => {
      try { end(JSON.parse(out)); } catch (e) {
        end(Object.assign({ is_error: true, result: (killed ? 'timed out' : 'no JSON') + ' (exit ' + code + '): ' + (out + err).slice(-2000) }, killed ? { timedOut: true } : {})); }
    });
  });
}
const tokensOf = (j) => { const u = j && j.modelUsage ? Object.values(j.modelUsage) : []; return u.reduce((n, m) => n + (m.inputTokens || 0) + (m.outputTokens || 0) + (m.cacheReadInputTokens || 0) + (m.cacheCreationInputTokens || 0), 0); };
class Stop extends Error {}

/** Each side's setup in its copy, committed before the work starts, so the diff holds only the work. */
function setUp(side, repo) {
  if (side === 'skills' || side === 'agentio-nd') { // skills-only: plain prompt + Agentio's domain skills, no hooks; agentio-nd: full Agentio minus the domain skills
    const PROC = ['flow','task-definition','readable-plans','ship-pr','factory','board','evals','claude-md','weekly-check','system-guide','bug-learning','checking-claims','research'];
    if (side === 'skills') copyDir(path.join(ROOT, '.claude', 'skills'), path.join(repo, '.claude', 'skills'));
    else { const r = sh(process.execPath, [path.join(ROOT, 'install.js'), repo], { cwd: repo }); if (r.status !== 0) throw new Error('install: ' + r.stderr); fs.writeFileSync(path.join(repo, '.claude', 'package.json'), '{"type":"commonjs"}\n'); for (const s of fs.readdirSync(path.join(repo, '.claude', 'skills'))) if (!PROC.includes(s)) fs.rmSync(path.join(repo, '.claude', 'skills', s), { recursive: true, force: true }); }
    if (side === 'skills') for (const s of PROC) fs.rmSync(path.join(repo, '.claude', 'skills', s), { recursive: true, force: true });
  }
  if (side === 'agentio') { const r = sh(process.execPath, [path.join(ROOT, 'install.js'), repo], { cwd: repo }); if (r.status !== 0) throw new Error('install: ' + r.stderr); fs.writeFileSync(path.join(repo, '.claude', 'package.json'), '{"type":"commonjs"}\n'); }
  if (side === 'lean' || side === 'leanr' || side === 'leanro' || side === 'leand') { // the simplified kit: skill + two agents, no hooks (kits/lean)
    const kit = path.join(EVAL, 'kits', 'lean');
    copyDir(path.join(kit, 'agents'), path.join(repo, '.claude', 'agents'));
    const skill = read(path.join(kit, 'SKILL.md')).replace(/<!--REVIEW-->([\s\S]*?)<!--\/REVIEW-->/, (m, body) => (side === 'leanr' ? body : side === 'leanro' ? RO_REVIEW : side === 'leand' ? SELF_REVIEW : ''));
    fs.mkdirSync(path.join(repo, '.claude', 'skills', 'lean'), { recursive: true });
    fs.writeFileSync(path.join(repo, '.claude', 'skills', 'lean', 'SKILL.md'), skill);
    if (side === 'lean' || side === 'leand') fs.rmSync(path.join(repo, '.claude', 'agents', 'code-reviewer.md'), { force: true });
    if (side === 'leanro') { const f = path.join(repo, '.claude', 'agents', 'code-reviewer.md'); fs.writeFileSync(f, read(f).replace(/^tools:.*$/m, 'tools: Read, Grep, Glob').replace('and you fix what you find', 'and you only read it and report: you run nothing and edit nothing')); }
  }
  if (opt('--context') && side !== 'peer') fs.writeFileSync(path.join(repo, 'CLAUDE.md'), read(path.resolve(opt('--context')))); // the retro test: lessons from an earlier task, as project context
  if (side === 'peer') {
    const peerDir = path.resolve(opt('--peer') || '');
    const script = opt('--peer-hook') || '';
    const outside = (p) => !p || path.isAbsolute(p) || p.split(/[\\/]/).includes('..');
    if (outside(script) || !fs.existsSync(path.join(peerDir, script))) throw new Stop('--peer must name a checkout and --peer-hook its rule-hook script, a path inside it');
    for (const p of opt('--peer-parts', PEER_PARTS).split(',')) {
      if (outside(p)) throw new Stop('--peer-parts: ' + p + ' is not a path inside the checkout');
      if (fs.existsSync(path.join(peerDir, p))) copyDir(path.join(peerDir, p), path.join(repo, p), ['node_modules', 'settings.local.json']);
    }
    if (!fs.existsSync(path.join(repo, script))) throw new Stop('--peer-hook ' + script + ' is not in the copied parts (add its folder to --peer-parts)');
    // Its rule hooks load from the machine's settings in its own threads; a run loads project settings only, so they are wired in here.
    const hook = (t) => ({ type: 'command', command: 'node ' + JSON.stringify(script), ...(t ? { timeout: t } : {}) });
    const hooks = Object.fromEntries(Object.entries(PEER_EVENTS).map(([e, t]) => [e, [Object.assign(e === 'PreToolUse' ? { matcher: '.*' } : {}, { hooks: [hook(t)] })]]));
    fs.writeFileSync(path.join(repo, '.claude', 'settings.local.json'), JSON.stringify({ hooks }, null, 2) + '\n');
  }
  if (fs.existsSync(path.join(repo, 'package.json'))) { const r = sh('pnpm', ['install', '--prefer-offline'], { cwd: repo, shell: process.platform === 'win32' }); if (r.status !== 0) throw new Error('pnpm install: ' + r.stderr.slice(-500)); }
  git(repo, 'add', '-A');
  git(repo, 'commit', '-qm', 'setup ' + side, '--allow-empty');
  return git(repo, 'rev-parse', 'HEAD').trim();
}

/** The work as Agentio's flow leaves each phase, copied while it runs. */
function snapshotter(repo, dir) {
  let last = null;
  let n = 0;
  const snap = (name) => copyDir(repo, path.join(dir, 'snaps', String(++n).padStart(2, '0') + '-' + name), ['.git', 'node_modules', '.flow', '.claude']);
  const tick = () => { let ph = null; try { ph = readJson(path.join(repo, '.flow', 'state.json')).phase; } catch (e) { return; }
    if (ph && ph !== last) { if (last) snap(last); last = ph; } };
  const t = setInterval(tick, SNAP_EVERY_MS);
  return () => { clearInterval(t); tick(); if (last) snap(last + '-end'); };
}

/** One phase of one side: the first prompt, then the stand-in owner answers until the side is done, 10 replies, or the minutes run out. */
async function phase(c, side, repo, dir, text, tag) {
  const calls = path.join(dir, 'calls');
  fs.mkdirSync(calls, { recursive: true });
  const deadline = Date.now() + SPEC.limits.minutesPerRun * 60000;
  const answers = [];
  const n = () => tag + '-' + String(answers.length + 1).padStart(2, '0');
  let sid = null;
  const call = async (prompt) => { let j = await claude(repo, calls, n(), prompt, { resume: sid, deadline });
    if (T.outcome(j) === 'broken' && Date.now() < deadline) j = await claude(repo, calls, n() + '-retry', prompt, { resume: sid, deadline });
    answers.push(j);
    sid = j.session_id || sid;
    const o = T.outcome(j);
    if (o === 'limit') throw new Stop('the plan\'s usage limit: ' + String(j.result).slice(0, 200));
    return o; };
  if (await call(T.sidePrompt(side, text)) === 'broken' && !sid) throw new Stop(c.id + ' ' + side + ': no session after a retry: ' + String(answers[0].result).slice(0, 300));
  let replies = 0;
  while (replies < SPEC.limits.standInReplies && Date.now() < deadline && sid) {
    const ask = () => claude(os.tmpdir(), null, 0, T.standInPrompt(text, answers[answers.length - 1].result), { bare: true, model: SPEC.models.standIn });
    let ans = await ask();
    if (T.outcome(ans) === 'broken') ans = await ask();
    if (T.outcome(ans) === 'limit') throw new Stop('the plan\'s usage limit (stand-in)');
    // A stand-in that still gave no answer must not send its error text to the side as the owner's words.
    const s = T.parseStandIn(T.outcome(ans) === 'ok' ? ans.result : '');
    if (s.done) break;
    replies++;
    fs.appendFileSync(path.join(dir, 'stand-in.txt'), '--- ' + tag + ' reply ' + replies + '\n' + s.reply + '\n');
    await call(s.reply);
  }
  return { answers, replies, timedOut: Date.now() >= deadline };
}

async function runSide(c, side) {
  const dir = path.join(OUT, 'runs', c.id + '-' + side);
  if (fs.existsSync(path.join(dir, 'run.json'))) return readJson(path.join(dir, 'run.json'));
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  // A fresh folder name per attempt: Agentio keeps its flow state outside the repo, by the folder's path.
  const repo = path.join(dir, 'repo-' + Date.now().toString(36));
  materialize(c, repo, 'start');
  const base = setUp(side, repo);
  const t0 = Date.now();
  const stopSnaps = side === 'agentio' || side === 'agentio-nd' ? snapshotter(repo, dir) : () => {};
  const phases = [];
  try {
    phases.push(await phase(c, side, repo, dir, c.task, 'main'));
    git(repo, 'add', '-A');
    git(repo, 'commit', '-qm', 'main work', '--allow-empty');
    const mid = git(repo, 'rev-parse', 'HEAD').trim();
    if (c.followUp) { phases.push(await phase(c, side, repo, dir, c.followText, 'follow')); phases[1].base = mid; }
  } finally { stopSnaps();
  if (fs.existsSync(path.join(repo, '.flow'))) copyDir(path.join(repo, '.flow'), path.join(dir, 'flow')); }
  return finish(c, side, { dir, repo, base, phases, ms: Date.now() - t0 });
}
/** A run's numbers: the hidden tests of each phase, the work in src/ and test/ (what the judges read), usage of every call. */
function finish(c, side, r) {
  const { dir, repo, base, phases, ms } = r;
  git(repo, 'add', '-A');
  const diff = (from, paths) => git(repo, 'diff', '--cached', from, '--', ...paths);
  const code = ['src', 'test'];
  const work = diff(base, code);
  fs.writeFileSync(path.join(dir, 'work.diff'), work);
  const lines = (from) => git(repo, 'diff', '--cached', '--numstat', from, '--', ...code).trim().split('\n').filter(Boolean).reduce((n, l) => n + (Number(l.split('\t')[0]) || 0) + (Number(l.split('\t')[1]) || 0), 0);
  const main = hiddenTests(c, c.hidden, repo);
  fs.writeFileSync(path.join(dir, 'hidden-main.txt'), main.out);
  const stress = c.stress ? hiddenTests(c, c.stress, repo) : null;
  if (stress) fs.writeFileSync(path.join(dir, 'stress.txt'), stress.out);
  const follow = c.followUp ? hiddenTests(c, c.followUp.hidden, repo) : null;
  if (follow) fs.writeFileSync(path.join(dir, 'hidden-follow.txt'), follow.out);
  // A resumed call reports the session's totals so far: per phase the largest answer is that phase's usage.
  const usage = (ph, f) => Math.max(0, ...ph.answers.map(f));
  const run = { task: c.id, side, base, repo: path.basename(repo), ms, lines: lines(base), followLines: phases[1] ? lines(phases[1].base) : null,
    testsPassed: main.passed + (follow ? follow.passed : 0), testsTotal: main.total + (follow ? follow.total : 0), stress: stress ? [stress.passed, stress.total] : null, main: [main.passed, main.total], follow: follow ? [follow.passed, follow.total] : null,
    tokens: phases.reduce((n, ph) => n + usage(ph, tokensOf), 0), costUsd: Math.round(phases.reduce((n, ph) => n + usage(ph, (a) => a.total_cost_usd || 0), 0) * 100) / 100,
    calls: phases.reduce((n, ph) => n + ph.answers.length, 0), standInReplies: phases.reduce((n, ph) => n + ph.replies, 0), timedOut: phases.some((ph) => ph.timedOut),
    models: Array.from(new Set(phases.flatMap((ph) => ph.answers.flatMap((a) => Object.keys(a.modelUsage || {}))))), last: String(phases[phases.length - 1].answers.slice(-1)[0].result || '').slice(-600) };
  fs.writeFileSync(path.join(dir, 'run.json'), JSON.stringify(run, null, 2));
  console.log(c.id + ' ' + side + ': ' + run.testsPassed + '/' + run.testsTotal + ' hidden, ' + run.lines + ' lines, ' + Math.round(ms / 60000) + ' min, ' + run.tokens + ' tokens, $' + run.costUsd);
  return run;
}

async function runAll() {
  if (!OUT) throw new Error('--out <dir> is needed');
  fs.mkdirSync(OUT, { recursive: true });
  fs.rmSync(path.join(OUT, 'stopped.json'), { force: true });
  const sides = (opt('--sides') || 'agentio,plain,lean,leanr').split(',');
  const unknown = sides.filter((s) => !ALL.includes(s));
  if (unknown.length) throw new Error('--sides: ' + unknown.join(', ') + ' is not one of ' + ALL.join(', '));
  for (const c of cases()) {
    console.log('== ' + c.id + ' (' + sides.join(', ') + ' at the same time)');
    const got = await Promise.allSettled(sides.map((s) => runSide(c, s)));
    const bad = got.map((g, i) => [sides[i], g]).filter(([, g]) => g.status === 'rejected');
    if (bad.length) { // a broken run or the plan's limit: stop before the next task, keep what finished
      const why = bad.map(([s, g]) => s + ': ' + (g.reason && g.reason.message)).join('; ');
      fs.writeFileSync(path.join(OUT, 'stopped.json'), JSON.stringify({ task: c.id, why, at: new Date().toISOString() }, null, 2));
      console.log('STOPPED at ' + c.id + ': ' + why);
      process.exitCode = 1;
      return;
    }
  }
  console.log('all runs done');
}

const runOf = (id, side) => { const f = path.join(OUT, 'runs', id + '-' + side, 'run.json'); return fs.existsSync(f) ? readJson(f) : null; };
const diffOf = (id, side) => read(path.join(OUT, 'runs', id + '-' + side, 'work.diff'));

/** Stress tests (timing at scale, edge behaviour) on the final code of every finished run: <run>/stress.json. */
function stressCmd() {
  for (const c of cases()) {
    if (!c.stress) continue;
    for (const side of ALL) {
      const run = runOf(c.id, side);
      if (!run) continue;
      const dir = path.join(OUT, 'runs', c.id + '-' + side);
      const f = path.join(dir, 'stress.json');
      if (fs.existsSync(f) && !argv.includes('--again')) continue;
      const t = hiddenTests(c, c.stress, path.join(dir, run.repo));
      const tests = [];
      const re = /^(\s*)(not ok|ok) \d+ - (.*)\n[\s\S]*?duration_ms: ([\d.]+)/gm;
      for (let m; (m = re.exec(t.out));) tests.push({ name: m[3], ok: m[2] === 'ok', ms: Math.round(Number(m[4])) });
      fs.writeFileSync(f, JSON.stringify({ passed: t.passed, total: t.total, tests: tests.filter((x) => /^stress:/.test(x.name)) }, null, 2));
      console.log(c.id + ' ' + side + ': stress ' + t.passed + '/' + t.total + ' ' + tests.filter((x) => /^stress:/.test(x.name)).map((x) => x.ms + 'ms').join(' '));
    }
  }
}

const RETRO_PROMPT = 'Short retro for this task, at most 6 lines, nothing else. Write only: (1) project insights: facts about this codebase, its tools or conventions that a LATER task in the same project would need and that were not obvious; '
  + '(2) mistakes you made, or that a test or reviewer caught, during this task that could happen again, each as a rule for next time. No praise, no summary of what you built. Answer with the lines only.';
/** A short retro of a finished run: the same session is asked for it, so the lessons come from what really went wrong. <run>/retro.md. */
async function retroCmd() {
  const side = opt('--side', 'leanr');
  for (const c of cases()) {
    const dir = path.join(OUT, 'runs', c.id + '-' + side);
    const run = runOf(c.id, side);
    if (!run || fs.existsSync(path.join(dir, 'retro.md'))) continue;
    const first = fs.readdirSync(path.join(dir, 'calls')).sort()[0];
    const sid = readJson(path.join(dir, 'calls', first)).session_id;
    const j = await claude(path.join(dir, run.repo), path.join(dir, 'calls'), 'retro', RETRO_PROMPT, { resume: sid, deadline: Date.now() + 600000 });
    if (T.outcome(j) === 'limit') { console.log('STOPPED: usage limit'); process.exitCode = 1; return; }
    fs.writeFileSync(path.join(dir, 'retro.md'), '# Lessons from an earlier task (' + c.id + ')\n\n' + String(j.result || '').trim() + '\n');
    console.log(c.id + ' ' + side + ' retro: ' + tokensOf(j) + ' tokens\n' + String(j.result || '').trim());
  }
}

/** Score the finished runs again with the current hidden tests (after a hidden test was fixed): updates run.json. */
function rescore() {
  for (const c of cases()) for (const side of ALL) {
    const run = runOf(c.id, side);
    if (!run) continue;
    const dir = path.join(OUT, 'runs', c.id + '-' + side);
    const repo = path.join(dir, run.repo);
    const main = hiddenTests(c, c.hidden, repo);
    const follow = c.followUp ? hiddenTests(c, c.followUp.hidden, repo) : null;
    const next = Object.assign({}, run, { testsPassed: main.passed + (follow ? follow.passed : 0), testsTotal: main.total + (follow ? follow.total : 0), main: [main.passed, main.total], follow: follow ? [follow.passed, follow.total] : null, rescored: true });
    if (next.testsPassed !== run.testsPassed) console.log(c.id + ' ' + side + ': ' + run.testsPassed + ' -> ' + next.testsPassed + ' of ' + next.testsTotal);
    fs.writeFileSync(path.join(dir, 'hidden-main.txt'), main.out);
    fs.writeFileSync(path.join(dir, 'run.json'), JSON.stringify(next, null, 2));
  }
}

function steps() {
  for (const c of cases()) {
    const dir = path.join(OUT, 'runs', c.id + '-agentio', 'snaps');
    if (!fs.existsSync(dir)) continue;
    // Snapshots skip node_modules: the run's own repo lends its installed packages (as the final score had them).
    const run = runOf(c.id, 'agentio');
    const repo = run ? path.join(OUT, 'runs', c.id + '-agentio', run.repo) : dir;
    const snaps = fs.readdirSync(dir).sort().map((d) => { const t = hiddenTests(c, Object.assign({}, c.hidden, c.followUp ? c.followUp.hidden : {}), path.join(dir, d), repo); return { phase: d.replace(/^\d+-/, ''), passed: t.passed }; });
    fs.writeFileSync(path.join(OUT, 'runs', c.id + '-agentio', 'steps.json'), JSON.stringify(T.stepValues(snaps), null, 2));
    console.log(c.id + ': ' + snaps.map((s) => s.phase + ' ' + s.passed).join(' → '));
  }
}

const pairs = () => (opt('--pairs') || 'lean-plain,leanr-plain,leanr-lean,agentio-plain,agentio-leanr').split(',').map((p) => p.split('-'));
async function judge() {
  for (const c of cases()) {
    const f = path.join(OUT, 'judge', c.id + '.json');
    if (fs.existsSync(f)) continue;
    if (pairs().flat().some((s) => !runOf(c.id, s))) { console.log(c.id + ': runs missing'); continue; }
    const text = c.task + (c.followText ? '\n\nThen, as a second request on top:\n\n' + c.followText : '');
    const verdicts = [];
    let unread = 0;
    for (const model of (opt('--judges') ? opt('--judges').split(',') : SPEC.models.judges)) for (const pair of pairs()) for (const ord of ['ab', 'ba']) {
      const [x, y] = ord === 'ab' ? pair : [pair[1], pair[0]];
      const ask = () => claude(os.tmpdir(), null, 0, T.judgePrompt(text, c.rubric, diffOf(c.id, x), diffOf(c.id, y)), { bare: true, model });
      let j = await ask();
      if (T.outcome(j) !== 'limit' && T.judgedWinner(j.result, x, y) === null) j = await ask();
      if (T.outcome(j) === 'limit') { console.log('STOPPED: the plan\'s usage limit'); process.exitCode = 1; return; }
      const winner = T.judgedWinner(j.result, x, y);
      if (winner === null) unread++;
      else verdicts.push({ model, pair, order: ord, winner, why: String(j.result || '').slice(-400), tokens: tokensOf(j) });
    }
    // An unread answer is not a tie: the task's verdicts are not kept, so `judge` again redoes them.
    if (unread) { console.log(c.id + ': ' + unread + ' judge answers unread after a retry; not saved, run judge again'); process.exitCode = 1; continue; }
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, JSON.stringify(verdicts, null, 2));
    console.log(c.id + ': ' + JSON.stringify(T.tallyJudges(verdicts)));
  }
}

/** Findings of Agentio's own critic and reviewers: each line with a severity tag in its kept records. */
const findingsOf = (id) => { const d = path.join(OUT, 'runs', id + '-agentio', 'flow'); if (!fs.existsSync(d)) return [];
  return fs.readdirSync(d).filter((f) => /^(PLAN-CRITIC|REVIEW)/.test(f)).flatMap((f) => read(path.join(d, f)).split('\n').filter((l) => /^\s*(?:-|\d+\.) .*\[(high|medium)\]/.test(l)).map((l) => ({ file: f, text: l.trim().slice(0, 600) }))); };
async function catches() {
  for (const c of cases()) {
    const f = path.join(OUT, 'runs', c.id + '-agentio', 'catches.json');
    if (fs.existsSync(f)) continue;
    const out = [];
    let unread = 0;
    for (const fd of findingsOf(c.id)) { const row = Object.assign({}, fd);
      for (const s of ['peer', 'plain']) {
        const ask = () => claude(os.tmpdir(), null, 0, T.catchPrompt(fd.text, diffOf(c.id, s)), { bare: true, model: SPEC.models.catch });
        let j = await ask();
        if (T.outcome(j) !== 'limit' && T.parseCatch(j.result) === null) j = await ask();
        if (T.outcome(j) === 'limit') { console.log('STOPPED: the plan\'s usage limit'); process.exitCode = 1; return; }
        row[s] = T.parseCatch(j.result);
        if (row[s] === null) unread++;
      }
      out.push(row); }
    if (unread) { console.log(c.id + ': ' + unread + ' answers unread after a retry; not saved, run catches again'); process.exitCode = 1; continue; }
    fs.writeFileSync(f, JSON.stringify(out, null, 2));
    console.log(c.id + ': ' + out.length + ' findings, unique against peer ' + out.filter((x) => x.peer).length + ', against plain ' + out.filter((x) => x.plain).length);
  }
}

function results() {
  const res = {};
  const judges = {};
  for (const c of cases()) { res[c.id] = Object.fromEntries(T.SIDES.map((s) => [s, runOf(c.id, s)]).filter(([, r]) => r));
    const f = path.join(OUT, 'judge', c.id + '.json');
    judges[c.id] = fs.existsSync(f) ? readJson(f) : []; }
  const verdict = T.decide(res, judges, cases().map((c) => c.id));
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ results: res, judges, verdict }, null, 2));
  console.log(JSON.stringify(verdict, null, 2));
}

function report() {
  const R = readJson(path.join(OUT, 'results.json'));
  const v = R.verdict;
  const m = (x) => Math.round(x / 60000) + ' min';
  const k = (x) => (x / 1e6).toFixed(2) + 'M';
  const cell = (r, f) => (r ? f(r) : '—');
  const task = (id) => (v.perTask || []).find((t) => t.id === id);
  const wonBy = (id) => (task(id) ? task(id).winner || 'tie' : '—');
  // The blind judges per pair: the side every model picked in both orders, or tie.
  const judgedCell = (id) => (task(id) && Object.keys(task(id).judges).length ? Object.entries(task(id).judges).map(([k, w]) => k + ': ' + w).join(', ') : '—');
  const pref = (o) => (v.judges && v.judges[o] ? v.judges[o].wins + '-' + v.judges[o].losses + '-' + v.judges[o].ties : '?');
  const rows = Object.entries(R.results).map(([id, r]) => '| ' + id + ' | ' + T.SIDES.map((s) => cell(r[s], (x) => x.testsPassed + '/' + x.testsTotal)).join(' · ')
    + ' | ' + T.SIDES.map((s) => cell(r[s], (x) => k(x.tokens))).join(' · ') + ' | ' + T.SIDES.map((s) => cell(r[s], (x) => m(x.ms))).join(' · ') + ' | ' + T.SIDES.map((s) => cell(r[s], (x) => String(x.lines))).join(' · ')
    + ' | ' + judgedCell(id) + ' | ' + wonBy(id) + ' |');
  const steps = Object.keys(R.results).map((id) => { const f = path.join(OUT, 'runs', id + '-agentio', 'steps.json'); return fs.existsSync(f) ? '- **' + id + '**: ' + readJson(f).map((s) => s.phase + ' +' + s.gained).join(', ') : null; }).filter(Boolean);
  const caught = Object.keys(R.results).map((id) => { const f = path.join(OUT, 'runs', id + '-agentio', 'catches.json'); if (!fs.existsSync(f)) return null; const x = readJson(f);
    return '- **' + id + '**: ' + x.length + ' found by Agentio\'s critic and reviewers; also in peer\'s final code: ' + x.filter((y) => y.peer).length + ', in plain\'s: ' + x.filter((y) => y.plain).length; }).filter(Boolean);
  console.log(['| Task | Hidden tests (agentio · peer · plain) | Tokens | Wall time | Changed lines | Blind judges | Task won by |', '|---|---|---|---|---|---|---|'].concat(rows, ['',
    '**Verdict:** ' + v.verdict + (v.why && v.why.length ? ': ' + v.why.join('; ') : '') + '. Tokens: Agentio ' + (v.tokenRatio ? v.tokenRatio.plain + '× plain, ' + v.tokenRatio.peer + '× peer' : '?') + '.',
    '**Blind judges** (tasks won-lost-tied): Agentio over peer ' + pref('peer') + ', over plain ' + pref('plain') + '.',
    '**peer against plain:** ' + (v.peerVsPlain ? v.peerVsPlain.verdict + (v.peerVsPlain.why.length ? ': ' + v.peerVsPlain.why.join('; ') : '') : '?') + '.',
    'One run per side per task: one bad run can decide a task.', '', '## What each Agentio step added (hidden tests)', ''], steps, ['', '## What Agentio caught', ''], caught).join('\n'));
}

if (require.main === module) {
  if (!OUT && cmd !== 'check') { console.error('--out <dir> is needed'); process.exit(2); }
  // Inside the checkout the sides would also read its CLAUDE.md and kit, and skew the result.
  const rel = OUT ? path.relative(ROOT, OUT) : '..';
  if (rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))) { console.error('--out must be outside this checkout'); process.exit(2); }
  const go = { check, rescore, retro: retroCmd, run: runAll, stress: stressCmd, steps, judge, catches, results, report }[cmd];
  if (!go) { console.error('usage: node src/evals/tri-run.js check | run | steps | judge | catches | results | report'); process.exit(2); }
  Promise.resolve(go()).catch((e) => { console.error(e.message); process.exit(1); });
}

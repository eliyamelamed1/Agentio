'use strict';
// The runs of the flow-against-a-plain-prompt eval (evals/compare.md). It calls a signed-in `claude -p`; nothing here runs in the tests.
//   node evals/compare-run.js check  --out <dir>                    each task's hidden tests fail on its start and pass on its fix
//   node evals/compare-run.js run    --out <dir> [--tasks a,b] [--sides A,B] [--round 1] [--jobs 5]
//                                                                   one headless run per task and side, then its diff and hidden tests
//   node evals/compare-run.js judge  --out <dir> [--seed n]         one fresh blind judge per task: two diffs labelled X and Y
//   node evals/compare-run.js results --out <dir>                   <dir>/results.json and the verdict (evals/compare.js)
// Usage: a resumed call reports the session's totals so far, so a run's tokens and cost are its last call's (the largest).
// <dir> is outside the repo (a scratch folder). Each run is <dir>/runs/<task>-<side>-<round>/: repo/ (the copy), calls/*.json (each
// claude call's answer), run.json (the numbers). Judges: <dir>/judge/<task>.prompt.md, .answer.json, .key.json (the labels).
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const ROOT = path.resolve(__dirname, '..'); const CASES = path.join(__dirname, 'cases', 'compare');
const SPEC = JSON.parse(fs.readFileSync(path.join(__dirname, 'compare-spec.json'), 'utf8'));
const TOOLS = 'Read,Edit,Write,Grep,Glob,Agent,Skill,TodoWrite,Bash(node:*),Bash(npm:*),Bash(git:*),Bash(ls:*),Bash(cat:*),Bash(cd:*),Bash(mkdir:*),Bash(find:*),Bash(grep:*),Bash(head:*),Bash(wc:*)';
// The kit's own files: left out of the diff the judge reads (they would tell the side) and of the changed lines.
const KIT_PATHS = ['.claude', '.flow', 'agentio.config.json', 'modules.json', 'docs/flow-stats', 'docs/flow-reports', 'docs/decisions', 'docs/guide.html', 'docs/overview.html', 'CLAUDE.md', 'AGENTS.md'];
const STAND_IN_CALLS = 6;

const argv = process.argv.slice(2); const cmd = argv[0];
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const OUT = opt('--out') && path.resolve(opt('--out'));
const sh = (file, args, o) => cp.spawnSync(file, args, Object.assign({ encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }, o));
const git = (cwd, ...a) => { const r = sh('git', ['-c', 'user.email=eval@example.com', '-c', 'user.name=eval'].concat(a), { cwd }); if (r.status !== 0) throw new Error('git ' + a.join(' ') + ': ' + r.stderr); return r.stdout; };
const cases = () => fs.readdirSync(CASES).filter((d) => fs.existsSync(path.join(CASES, d, 'case.json'))).sort()
  .map((id) => Object.assign(JSON.parse(fs.readFileSync(path.join(CASES, id, 'case.json'), 'utf8')), { dir: path.join(CASES, id), task: fs.readFileSync(path.join(CASES, id, 'task.md'), 'utf8').trim() }));
const copyDir = (from, to) => fs.cpSync(from, to, { recursive: true });

/** A fresh git repository at `to` holding the task's start (or its fix: the merged commit, or the reference files over the start). */
function materialize(c, to, which) {
  fs.mkdirSync(to, { recursive: true });
  if (c.commit) { const r = sh('sh', ['-c', 'git archive "$1" | tar -x -C "$2"', 'x', which === 'fix' ? c.fix : c.commit, to], { cwd: ROOT }); if (r.status !== 0) throw new Error(r.stderr); }
  else { copyDir(path.join(c.dir, c.project), to); if (which === 'fix') copyDir(path.join(c.dir, c.reference), to); }
  git(to, 'init', '-q', '-b', 'main'); git(to, 'add', '-A'); git(to, 'commit', '-qm', 'start'); return git(to, 'rev-parse', 'HEAD').trim();
}
/** The hidden tests copied in and run with the ones the task names (alsoRun): { passed, total, out }. */
function hiddenTests(c, repo) {
  const files = []; for (const [from, to] of Object.entries(c.hidden)) { fs.mkdirSync(path.dirname(path.join(repo, to)), { recursive: true }); fs.copyFileSync(path.join(c.dir, from), path.join(repo, to)); files.push(to); }
  const env = Object.assign({}, process.env); delete env.NODE_TEST_CONTEXT; delete env.CLAUDE_PROJECT_DIR;
  const r = sh(process.execPath, ['--test', '--test-reporter=tap'].concat(files, (c.alsoRun || []).filter((f) => fs.existsSync(path.join(repo, f)))), { cwd: repo, env, timeout: 600000 });
  const num = (k) => { const m = new RegExp('^# ' + k + ' (\\d+)', 'm').exec(r.stdout || ''); return m ? Number(m[1]) : 0; };
  return { passed: num('pass'), total: num('tests'), out: (r.stdout || '') + (r.stderr || '') };
}

function check() {
  let bad = 0;
  for (const c of cases()) {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'cmpcheck-'));
    const start = path.join(base, 'start'); materialize(c, start, 'start'); const s = hiddenTests(c, start);
    const fix = path.join(base, 'fix'); materialize(c, fix, 'fix'); const f = hiddenTests(c, fix);
    const ok = s.passed < s.total && f.total > 0 && f.passed === f.total; if (!ok) bad++;
    console.log((ok ? '✓ ' : '✗ ') + c.id + '  start ' + s.passed + '/' + s.total + ' · fix ' + f.passed + '/' + f.total);
    if (!ok) console.log(f.out.split('\n').filter((l) => /^not ok|Error/.test(l)).slice(0, 10).join('\n'));
    fs.rmSync(base, { recursive: true, force: true });
  }
  process.exit(bad ? 1 : 0);
}

/** One claude -p call in `repo`, its JSON answer kept as calls/<n>.json; a promise of the answer. */
function claude(repo, callsDir, n, prompt, resume) {
  const args = ['-p', prompt, '--model', SPEC.models.run, '--output-format', 'json', '--allowedTools', TOOLS, '--setting-sources', 'project,local', '--strict-mcp-config', '--max-turns', '200'].concat(resume ? ['--resume', resume] : []);
  const env = Object.assign({}, process.env); delete env.CLAUDE_PROJECT_DIR; delete env.CLAUDECODE; delete env.NODE_TEST_CONTEXT;
  return new Promise((resolve) => {
    const child = cp.spawn('claude', args, { cwd: repo, env, stdio: ['ignore', 'pipe', 'pipe'] }); let out = ''; let err = '';
    const timer = setTimeout(() => child.kill('SIGTERM'), 90 * 60 * 1000);
    child.stdout.on('data', (d) => { out += d; }); child.stderr.on('data', (d) => { err += d; });
    child.on('close', (code) => {
      clearTimeout(timer); let j = null; try { j = JSON.parse(out); } catch (e) { j = { is_error: true, result: 'no JSON (exit ' + code + '): ' + (out + err).slice(-2000) }; }
      fs.writeFileSync(path.join(callsDir, n + '.json'), JSON.stringify(j, null, 2)); resolve(j);
    });
  });
}
/** The stand-in owner: what it answers when the flow stops for its owner. Approves; questions get "decide yourself". */
function standIn(result) {
  const t = String(result || '');
  if (/🔴 Need you/.test(t)) return /question|read-back|interview/i.test(t) && !/plan page|explain page/i.test(t) ? 'Yes, the read-back is right. Decide every open question yourself, as you think best, and go on.' : '/flow ok';
  return null;
}
const flowOpen = (repo) => { try { const s = JSON.parse(fs.readFileSync(path.join(repo, '.flow', 'state.json'), 'utf8')); return !!s.active; } catch (e) { return false; } };
const tokensOf = (j) => { const u = j.modelUsage ? Object.values(j.modelUsage) : []; if (u.length) return u.reduce((n, m) => n + (m.inputTokens || 0) + (m.outputTokens || 0) + (m.cacheReadInputTokens || 0) + (m.cacheCreationInputTokens || 0), 0);
  const x = j.usage || {}; return (x.input_tokens || 0) + (x.output_tokens || 0) + (x.cache_read_input_tokens || 0) + (x.cache_creation_input_tokens || 0); };

async function runOne(c, side, round) {
  const dir = path.join(OUT, 'runs', c.id + '-' + side + '-' + round); const repo = path.join(dir, 'repo'); const calls = path.join(dir, 'calls');
  if (fs.existsSync(path.join(dir, 'run.json'))) return JSON.parse(fs.readFileSync(path.join(dir, 'run.json'), 'utf8'));
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(calls, { recursive: true });
  const start = materialize(c, repo, 'start');
  // Both sides start from a copy without any kit; side A then gets today's kit (this checkout's sources), committed as the start.
  for (const p of ['.claude', 'agentio.config.json', 'CLAUDE.md', 'AGENTS.md']) fs.rmSync(path.join(repo, p), { recursive: true, force: true });
  git(repo, 'add', '-A'); git(repo, 'commit', '-qm', 'no kit', '--allow-empty');
  if (side === 'A') { const r = sh(process.execPath, [path.join(ROOT, 'install.js'), repo], { cwd: repo }); if (r.status !== 0) throw new Error('install: ' + r.stderr); git(repo, 'add', '-A'); git(repo, 'commit', '-qm', 'kit'); }
  const base = git(repo, 'rev-parse', 'HEAD').trim(); const t0 = Date.now();
  const prompt = side === 'A' ? '/flow ' + c.task : c.task + '\n\nTest it.';
  const answers = []; let j = await claude(repo, calls, 1, prompt, null); answers.push(j);
  for (let n = 2; side === 'A' && n <= STAND_IN_CALLS && j.session_id; n++) {
    if (!flowOpen(repo)) break; // closed: the owner's last ok was given (a "Need you" after it asks only to commit or push)
    const say = standIn(j.result) || 'Go on to the end.';
    j = await claude(repo, calls, n, say, j.session_id); answers.push(j);
  }
  const ms = Date.now() - t0;
  git(repo, 'add', '-A'); const ex = KIT_PATHS.map((p) => ':!' + p);
  const diff = git(repo, 'diff', '--cached', base, '--', '.', ...ex);
  const stat = git(repo, 'diff', '--cached', '--numstat', base, '--', '.', ...ex).trim().split('\n').filter(Boolean);
  const lines = stat.reduce((n, l) => n + (Number(l.split('\t')[0]) || 0) + (Number(l.split('\t')[1]) || 0), 0);
  fs.writeFileSync(path.join(dir, 'work.diff'), diff);
  const t = hiddenTests(c, repo); fs.writeFileSync(path.join(dir, 'hidden-tests.txt'), t.out);
  const run = { task: c.id, side, round, start, calls: answers.length, ms, tokens: Math.max(0, ...answers.map(tokensOf)), costUsd: Math.round(Math.max(0, ...answers.map((a) => a.total_cost_usd || 0)) * 10000) / 10000,
    models: Object.keys(answers[answers.length - 1].modelUsage || {}),
    turns: answers.reduce((n, a) => n + (a.num_turns || 0), 0), errors: answers.filter((a) => a.is_error).length, lines, testsPassed: t.passed, testsTotal: t.total, flowOpenAtEnd: side === 'A' ? flowOpen(repo) : null, last: String(j.result || '').slice(-600) };
  fs.writeFileSync(path.join(dir, 'run.json'), JSON.stringify(run, null, 2)); console.log(c.id + ' ' + side + ': ' + run.testsPassed + '/' + run.testsTotal + ' tests, ' + run.lines + ' lines, ' + Math.round(ms / 60000) + ' min, ' + run.tokens + ' tokens, $' + run.costUsd);
  return run;
}
async function runAll() {
  const want = opt('--tasks') ? opt('--tasks').split(',') : null; const sides = (opt('--sides') || 'A,B').split(','); const round = Number(opt('--round') || 1);
  const jobs = []; for (const c of cases().filter((x) => !want || want.includes(x.id))) for (const s of sides) jobs.push([c, s]);
  let i = 0; const worker = async () => { while (i < jobs.length) { const [c, s] = jobs[i++]; try { await runOne(c, s, round); } catch (e) { console.log(c.id + ' ' + s + ': FAILED ' + e.message); } } };
  await Promise.all(Array.from({ length: Number(opt('--jobs') || 5) }, worker));
}

const JUDGE = (c, X, Y) => `You are judging two attempts at the same programming task. You did not write either. Score each from 0 to 10 against the rubric.
Judge only the change itself (the diff). Do not guess how either was made, and do not reward length.

## The task, as both attempts were given it

${c.task}

## The rubric

${fs.readFileSync(path.join(c.dir, 'rubric.md'), 'utf8').trim()}

## Attempt X (diff against the start)

\`\`\`diff
${X || '(no change)'}
\`\`\`

## Attempt Y (diff against the start)

\`\`\`diff
${Y || '(no change)'}
\`\`\`

Answer with ONE JSON object and nothing else: {"X": <0-10>, "Y": <0-10>, "why": "<two or three sentences: what decided each score>"}`;
const rnd = (seed) => () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };

function judge() {
  const round = Number(opt('--round') || 1); const r = rnd(Number(opt('--seed') || Date.now() % 100000)); const jd = path.join(OUT, 'judge'); fs.mkdirSync(jd, { recursive: true });
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'cmpjudge-')); // a folder with no project and no kit: the judge reads only its prompt
  for (const c of cases()) {
    const diff = (s) => { const f = path.join(OUT, 'runs', c.id + '-' + s + '-' + round, 'work.diff'); return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null; };
    if (diff('A') === null || diff('B') === null) { console.log(c.id + ': runs missing'); continue; }
    const name = c.id + '-' + round; if (fs.existsSync(path.join(jd, name + '.answer.json'))) continue;
    const key = r() < 0.5 ? { X: 'A', Y: 'B' } : { X: 'B', Y: 'A' }; const prompt = JUDGE(c, diff(key.X), diff(key.Y));
    fs.writeFileSync(path.join(jd, name + '.prompt.md'), prompt); fs.writeFileSync(path.join(jd, name + '.key.json'), JSON.stringify(key));
    const env = Object.assign({}, process.env); delete env.CLAUDE_PROJECT_DIR; delete env.CLAUDECODE;
    const res = sh('claude', ['-p', '--model', SPEC.models.judge, '--output-format', 'json', '--tools', '', '--setting-sources', '', '--strict-mcp-config'], { cwd: empty, env, input: prompt, timeout: 900000 });
    let j = null; try { j = JSON.parse(res.stdout); } catch (e) { console.log(c.id + ': judge gave no JSON ' + res.stderr); continue; }
    const m = /\{[\s\S]*\}/.exec(String(j.result || '')); let a = null; try { a = JSON.parse(m[0]); } catch (e) { /* below */ }
    if (!a || typeof a.X !== 'number' || typeof a.Y !== 'number') { console.log(c.id + ': unreadable answer: ' + j.result); continue; }
    fs.writeFileSync(path.join(jd, name + '.answer.json'), JSON.stringify(Object.assign(a, { tokens: tokensOf(j), costUsd: j.total_cost_usd }), null, 2));
    console.log(c.id + ': X ' + a.X + ', Y ' + a.Y);
  }
  fs.rmSync(empty, { recursive: true, force: true });
}

function results() {
  const out = {}; const judges = [];
  for (const c of cases()) {
    out[c.id] = { A: [], B: [] };
    for (const d of fs.readdirSync(path.join(OUT, 'runs')).filter((x) => x.startsWith(c.id + '-'))) {
      const run = JSON.parse(fs.readFileSync(path.join(OUT, 'runs', d, 'run.json'), 'utf8')); const name = c.id + '-' + run.round;
      const ans = path.join(OUT, 'judge', name + '.answer.json'); if (!fs.existsSync(ans)) continue;
      const a = JSON.parse(fs.readFileSync(ans, 'utf8')); const key = JSON.parse(fs.readFileSync(path.join(OUT, 'judge', name + '.key.json'), 'utf8'));
      const label = key.X === run.side ? 'X' : 'Y'; out[c.id][run.side].push(Object.assign({ score: a[label] }, run));
      if (run.side === 'A') judges.push({ task: c.id, round: run.round, key, X: a.X, Y: a.Y, why: a.why, tokens: a.tokens, costUsd: a.costUsd });
    }
  }
  const verdict = require('./compare.js').decide(SPEC, out);
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ results: out, judges, verdict }, null, 2)); console.log(JSON.stringify(verdict, null, 2));
}

if (!OUT && cmd !== 'check') { console.error('--out <dir> is needed'); process.exit(2); }
if (cmd === 'check') check();
else if (cmd === 'run') runAll();
else if (cmd === 'judge') judge();
else if (cmd === 'results') results();
else { console.error('usage: node evals/compare-run.js check | run | judge | results --out <dir>'); process.exit(2); }

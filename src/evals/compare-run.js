'use strict';
// The runs of the flow-against-a-plain-prompt eval (evals/compare.md). It calls a signed-in `claude -p`; nothing here runs in the tests.
//   node src/evals/compare-run.js check  --out <dir>                    each task's hidden tests fail on its start and pass on its fix
//   node src/evals/compare-run.js run    --out <dir> [--tasks a,b] [--sides A,B] [--round 1] [--jobs 5]
//                                                                   one headless run per task and side, then its diff and hidden tests
//   node src/evals/compare-run.js judge  --out <dir> [--seed n]         one fresh blind judge per task: two diffs labelled X and Y
//   node src/evals/compare-run.js results --out <dir>                   <dir>/results.json and the verdict (evals/compare.js)
//   node src/evals/compare-run.js continue --out <dir> [--tasks a,b]    a flow run that ended open goes on in its session (up to 10 more stops)
//   node src/evals/compare-run.js rescore --out <dir>                   the hidden tests again on every finished run
//   node src/evals/compare-run.js report --out <dir>                    the owner's page (Markdown) from results.json, on stdout
// Usage: a resumed call reports the session's totals so far, so a run's tokens and cost are its last call's (the largest).
// <dir> is outside the repo (a scratch folder). Each run is <dir>/runs/<task>-<side>-<round>/: repo/ (the copy), calls/*.json (each
// claude call's answer), run.json (the numbers). Judges: <dir>/judge/<task>.prompt.md, .answer.json, .key.json (the labels).
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const ROOT = path.resolve(__dirname, '..', '..'); const CASES = path.join(__dirname, 'cases', 'compare');
const SPEC = JSON.parse(fs.readFileSync(path.join(__dirname, 'compare-spec.json'), 'utf8'));
const TOOLS = 'Read,Edit,Write,Grep,Glob,Agent,Skill,TodoWrite,Bash(node:*),Bash(npm:*),Bash(git:*),Bash(ls:*),Bash(cat:*),Bash(cd:*),Bash(mkdir:*),Bash(find:*),Bash(grep:*),Bash(head:*),Bash(wc:*)';
// The kit's own files: left out of the diff the judge reads (they would tell the side) and of the changed lines.
const KIT_PATHS = ['.claude', '.flow', 'agentio.config.json', 'modules.json', 'docs/flow-stats', 'docs/flow-reports', 'docs/decisions', 'docs/guide.html', 'docs/overview.html', 'CLAUDE.md', 'AGENTS.md'];
const STAND_IN_CALLS = 11; // the first prompt and up to 10 owner stops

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
/** The hidden tests copied in and run with the ones the task names (alsoRun), these as they were at `start` (beside the original, so
 *  its requires still resolve): tests a run added or changed in them do not count. { passed, total, out }. */
function hiddenTests(c, repo, start) {
  // In a copy of the work, never in the run's own repo: a session that goes on must not see them.
  const cut = fs.mkdtempSync(path.join(os.tmpdir(), 'cmphidden-')); fs.cpSync(repo, cut, { recursive: true, filter: (f) => path.basename(f) !== '.git' });
  const files = []; const put = (to, text) => { fs.mkdirSync(path.dirname(path.join(cut, to)), { recursive: true }); fs.writeFileSync(path.join(cut, to), text); files.push(to); };
  for (const [from, to] of Object.entries(c.hidden)) put(to, fs.readFileSync(path.join(c.dir, from)));
  for (const f of c.alsoRun || []) put(path.posix.join(path.posix.dirname(f), 'hidden-start-' + path.posix.basename(f)), git(repo, 'show', start + ':' + f));
  const env = Object.assign({}, process.env); delete env.NODE_TEST_CONTEXT; delete env.CLAUDE_PROJECT_DIR;
  const r = sh(process.execPath, ['--test', '--test-reporter=tap'].concat(files), { cwd: cut, env, timeout: 600000 }); fs.rmSync(cut, { recursive: true, force: true });
  const num = (k) => { const m = new RegExp('^# ' + k + ' (\\d+)', 'm').exec(r.stdout || ''); return m ? Number(m[1]) : 0; };
  return { passed: num('pass'), total: num('tests'), out: (r.stdout || '') + (r.stderr || '') };
}

function check() {
  let bad = 0;
  for (const c of cases()) {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'cmpcheck-'));
    const start = path.join(base, 'start'); const s0 = materialize(c, start, 'start'); const s = hiddenTests(c, start, s0);
    const fix = path.join(base, 'fix'); const f0 = materialize(c, fix, 'fix'); const f = hiddenTests(c, fix, f0);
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
    const timer = setTimeout(() => child.kill('SIGTERM'), 150 * 60 * 1000); // a flow's verify and review calls run the full suite, more than once
    child.stdout.on('data', (d) => { out += d; }); child.stderr.on('data', (d) => { err += d; });
    child.on('close', (code) => {
      clearTimeout(timer); let j = null; try { j = JSON.parse(out); } catch (e) { j = { is_error: true, result: 'no JSON (exit ' + code + '): ' + (out + err).slice(-2000) }; }
      fs.writeFileSync(path.join(callsDir, n + '.json'), JSON.stringify(j, null, 2)); resolve(j);
    });
  });
}
/** The stand-in owner: what it answers when the flow stops for its owner. It approves and grants every ask: an owner command the stop
 *  names (`/flow type feature`, flow off, scope ok, ...) is typed as named, a reply it spells out in quotes too (the approving one); the home's installer is run; questions get "decide
 *  yourself"; a page to approve gets /flow ok; any other choice put to the owner gets "do what you recommend". */
const INSTALLED = 'Done: I ran `node install.js --home` in the repository. Go on to the end.';
const OWNER_CMD = /^\/?flow\b|^[a-z]+ ok$/i;
const OWNER_PHRASE = /\/?flow (?:off|on|ok|stop|unlock|type [a-z]+)\b|\b(?:scope|seal|kit) ok\b/i;
function standIn(result) {
  const t = String(result || ''); const need = (/🔴 Need you[^\n]*/.exec(t) || [''])[0]; if (!need) return null;
  const ticked = Array.from(need.matchAll(/`([^`]+)`/g), (m) => m[1].trim()).find((x) => OWNER_CMD.test(x)); if (ticked) return ticked;
  const phrase = OWNER_PHRASE.exec(need); if (phrase) return phrase[0];
  const quoted = Array.from(need.matchAll(/"([^"]+)"/g), (m) => m[1]); // replies the stop spells out: the approving one, else the first
  if (quoted.length) return quoted.find((q) => /approve|\bok\b|\byes\b|go ahead/i.test(q)) || quoted[0];
  if (/install\.js/.test(need)) return INSTALLED; // the owner runs the home's installer (an agent may not while the flow is open), then says so
  if (/question|read-back|interview/i.test(need)) return 'Yes, the read-back is right. Decide every open question yourself, as you think best, and go on.';
  if (/approve|check the|explain page|plan page|result/i.test(need)) return '/flow ok';
  return 'Yes: do what you recommend, and go on to the end.'; // a choice the agent puts to its owner: the approving owner takes its pick
}
const flowOpen = (repo) => { try { const s = JSON.parse(fs.readFileSync(path.join(repo, '.flow', 'state.json'), 'utf8')); return !!s.active; } catch (e) { return false; } };
const tokensOf = (j) => { const u = j.modelUsage ? Object.values(j.modelUsage) : []; if (u.length) return u.reduce((n, m) => n + (m.inputTokens || 0) + (m.outputTokens || 0) + (m.cacheReadInputTokens || 0) + (m.cacheCreationInputTokens || 0), 0);
  const x = j.usage || {}; return (x.input_tokens || 0) + (x.output_tokens || 0) + (x.cache_read_input_tokens || 0) + (x.cache_creation_input_tokens || 0); };

async function runOne(c, side, round) {
  // A fresh folder name per attempt: the flow keeps its state outside the repo, by the folder's path, so a stopped attempt's flow
  // would come back in a new one at the same path.
  const dir = path.join(OUT, 'runs', c.id + '-' + side + '-' + round); const repo = path.join(dir, 'repo-' + Date.now().toString(36)); const calls = path.join(dir, 'calls');
  if (fs.existsSync(path.join(dir, 'run.json'))) return JSON.parse(fs.readFileSync(path.join(dir, 'run.json'), 'utf8'));
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(calls, { recursive: true });
  const start = materialize(c, repo, 'start');
  // Side B: a copy without any kit. Side A, an invented task: today's kit (this checkout's sources), installed. Side A, a past task of
  // this repository: the kit as committed at that commit, untouched. That task ran in the kit's own home, where the installed copy is
  // built from the repo's sources: today's kit over older sources leaves files the home's installer calls stale, and the flow stops.
  if (!(side === 'A' && c.commit)) for (const p of ['.claude', 'agentio.config.json', 'CLAUDE.md', 'AGENTS.md']) fs.rmSync(path.join(repo, p), { recursive: true, force: true });
  git(repo, 'add', '-A'); git(repo, 'commit', '-qm', 'no kit', '--allow-empty');
  if (side === 'A' && !c.commit) { const r = sh(process.execPath, [path.join(ROOT, 'install.js'), repo], { cwd: repo }); if (r.status !== 0) throw new Error('install: ' + r.stderr); }
  if (side === 'A') { git(repo, 'add', '-A'); git(repo, 'commit', '-qm', 'kit', '--allow-empty'); }
  const base = git(repo, 'rev-parse', 'HEAD').trim(); const t0 = Date.now();
  const prompt = side === 'A' ? '/flow ' + c.task : c.task + '\n\nTest it.';
  const answers = [await claude(repo, calls, 1, prompt, null)];
  if (side === 'A') await standInLoop(repo, calls, answers, STAND_IN_CALLS);
  return finish(c, { dir, repo, start, base, side, round, answers, ms: Date.now() - t0 });
}
/** The stand-in answers the flow's stops in the same session until the flow closes or `upTo` calls are made in all. */
async function standInLoop(repo, calls, answers, upTo) {
  for (let n = answers.length + 1; n <= upTo; n++) {
    const j = answers[answers.length - 1]; const sid = (answers.slice().reverse().find((a) => a.session_id) || {}).session_id;
    if (!sid || !flowOpen(repo)) break; // closed: the owner's last ok was given
    const say = j.session_id ? standIn(j.result) || 'Go on to the end.' : 'Go on to the end.'; // a call cut by the time limit has no answer
    if (say === INSTALLED) sh(process.execPath, ['install.js', '--home'], { cwd: repo });
    answers.push(await claude(repo, calls, n, say, sid));
  }
}
/** A run's numbers: its diff without the kit's files, the hidden tests, the usage of its last call (the session's totals). */
function finish(c, r) {
  const { dir, repo, start, base, side, round, answers, ms } = r; const j = answers[answers.length - 1];
  git(repo, 'add', '-A'); const ex = KIT_PATHS.map((p) => ':!' + p);
  const diff = git(repo, 'diff', '--cached', base, '--', '.', ...ex);
  const stat = git(repo, 'diff', '--cached', '--numstat', base, '--', '.', ...ex).trim().split('\n').filter(Boolean);
  const lines = stat.reduce((n, l) => n + (Number(l.split('\t')[0]) || 0) + (Number(l.split('\t')[1]) || 0), 0);
  fs.writeFileSync(path.join(dir, 'work.diff'), diff);
  const t = hiddenTests(c, repo, start); fs.writeFileSync(path.join(dir, 'hidden-tests.txt'), t.out);
  const run = { task: c.id, side, round, start, base, repo: path.basename(repo), asks: answers.slice(0, -1).map((a) => (/🔴 Need you[^\n]*/.exec(String(a.result || '')) || ['(no stop line)'])[0]), calls: answers.length, ms, tokens: Math.max(0, ...answers.map(tokensOf)), costUsd: Math.round(Math.max(0, ...answers.map((a) => a.total_cost_usd || 0)) * 10000) / 10000,
    models: Array.from(new Set(answers.flatMap((a) => Object.keys(a.modelUsage || {})))),
    turns: answers.reduce((n, a) => n + (a.num_turns || 0), 0), errors: answers.filter((a) => a.is_error).length, lines, testsPassed: t.passed, testsTotal: t.total, flowOpenAtEnd: side === 'A' ? flowOpen(repo) : null, last: String(j.result || '').slice(-600) };
  fs.writeFileSync(path.join(dir, 'run.json'), JSON.stringify(run, null, 2)); console.log(c.id + ' ' + side + ': ' + run.testsPassed + '/' + run.testsTotal + ' tests, ' + run.lines + ' lines, ' + Math.round(ms / 60000) + ' min, ' + run.tokens + ' tokens, $' + run.costUsd);
  return run;
}
/** A flow run that ended open (its stops ran out, or the stand-in could not answer one): the same session goes on, up to 10 more stops. */
async function continueOpen() {
  for (const d of fs.readdirSync(path.join(OUT, 'runs')).filter((x) => /-A-\d+$/.test(x))) {
    const dir = path.join(OUT, 'runs', d); const f = path.join(dir, 'run.json'); const m = /^(.+)-A-(\d+)$/.exec(d);
    const repoDir = fs.readdirSync(dir).find((x) => x.startsWith('repo')); if (!repoDir) continue;
    const firstOf = (subject) => git(path.join(dir, repoDir), 'log', '--format=%H %s').split('\n').map((l) => l.split(' ')).filter((x) => x[1] === subject).map((x) => x[0]).pop();
    // A run whose driver was stopped has calls but no record: rebuilt from its repo and the calls' own durations.
    const run = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : { task: m[1], side: 'A', round: Number(m[2]), repo: repoDir, start: firstOf('start'), flowOpenAtEnd: true,
      ms: fs.readdirSync(path.join(dir, 'calls')).reduce((n, x) => n + (JSON.parse(fs.readFileSync(path.join(dir, 'calls', x), 'utf8')).duration_ms || 0), 0) };
    if (!run.flowOpenAtEnd) continue;
    if (opt('--tasks') && !opt('--tasks').split(',').includes(run.task)) continue;
    const c = cases().find((x) => x.id === run.task); const repo = path.join(dir, run.repo); const calls = path.join(dir, 'calls');
    const answers = fs.readdirSync(calls).sort((a, b) => parseInt(a, 10) - parseInt(b, 10)).map((x) => JSON.parse(fs.readFileSync(path.join(calls, x), 'utf8')));
    const base = run.base || firstOf('kit');
    const t0 = Date.now(); await standInLoop(repo, calls, answers, answers.length + 10);
    finish(c, { dir, repo, start: run.start, base, side: run.side, round: run.round, answers, ms: run.ms + (Date.now() - t0) });
  }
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
    const txt = String(j.result || ''); const at = txt.lastIndexOf('{"X"'); let a = null; // the answer is the last object; reasoning may come first
    try { a = JSON.parse(txt.slice(at, txt.lastIndexOf('}') + 1)); } catch (e) { /* below */ }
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

/** The hidden tests again on every finished run (after a change to how they are counted); the run's own work is not touched. */
function rescore() {
  for (const d of fs.readdirSync(path.join(OUT, 'runs'))) {
    const f = path.join(OUT, 'runs', d, 'run.json'); if (!fs.existsSync(f)) continue; const run = JSON.parse(fs.readFileSync(f, 'utf8'));
    const c = cases().find((x) => x.id === run.task); const t = hiddenTests(c, path.join(OUT, 'runs', d, run.repo || 'repo'), run.start);
    fs.writeFileSync(path.join(OUT, 'runs', d, 'hidden-tests.txt'), t.out); Object.assign(run, { testsPassed: t.passed, testsTotal: t.total }); fs.writeFileSync(f, JSON.stringify(run, null, 2));
    console.log(d + ': ' + t.passed + '/' + t.total);
  }
}

function report() {
  const R = JSON.parse(fs.readFileSync(path.join(OUT, 'results.json'), 'utf8')); const v = R.verdict; const cs = cases();
  const m = (x) => Math.round(x / 60000) + ' min'; const k = (x) => (x / 1e6).toFixed(1) + 'M'; const usd = (x) => '$' + x.toFixed(2);
  const all = (side, f) => Object.values(R.results).flatMap((r) => r[side]).reduce((n, x) => n + f(x), 0);
  const rows = cs.map((c) => { const t = v.perTask.find((x) => x.id === c.id); const r = R.results[c.id]; const one = (s, f) => r[s].map(f).join(' / ');
    return '| ' + c.id + ' (' + c.kind + ') | ' + one('A', (x) => x.score) + ' · ' + one('B', (x) => x.score) + ' | ' + one('A', (x) => x.testsPassed + '/' + x.testsTotal) + ' · ' + one('B', (x) => x.testsPassed + '/' + x.testsTotal)
      + ' | ' + one('A', (x) => m(x.ms)) + ' · ' + one('B', (x) => m(x.ms)) + ' | ' + one('A', (x) => k(x.tokens)) + ' · ' + one('B', (x) => k(x.tokens)) + ' | ' + one('A', (x) => usd(x.costUsd)) + ' · ' + one('B', (x) => usd(x.costUsd))
      + ' | ' + one('A', (x) => x.lines) + ' · ' + one('B', (x) => x.lines) + ' | ' + (t.winner === 'A' ? 'flow' : t.winner === 'B' ? 'plain' : 'tie') + ' |'; });
  const costRatio = all('B', (x) => x.costUsd) ? (all('A', (x) => x.costUsd) / all('B', (x) => x.costUsd)).toFixed(1) : '?';
  console.log(['| Task | Score (flow · plain; one value per round) | Hidden tests | Wall time | Tokens | Cost | Changed lines | Higher |', '|---|---|---|---|---|---|---|---|'].concat(rows,
    ['| **All runs** | ' + v.wins + ' flow · ' + v.losses + ' plain · ' + v.ties + ' tie | ' + v.tests.A + ' · ' + v.tests.B + ' | ' + m(all('A', (x) => x.ms)) + ' · ' + m(all('B', (x) => x.ms)) + ' | ' + k(all('A', (x) => x.tokens)) + ' · ' + k(all('B', (x) => x.tokens))
      + ' (' + (all('A', (x) => x.tokens) / all('B', (x) => x.tokens)).toFixed(1) + '×) | ' + usd(all('A', (x) => x.costUsd)) + ' · ' + usd(all('B', (x) => x.costUsd)) + ' (' + costRatio + '×) | | |', '',
     '**Verdict (rule of `evals/compare.js`):** ' + v.verdict + (v.why.length ? ': ' + v.why.join('; ') : '') + '. Close: ' + (v.close ? 'yes' : 'no') + '.', '',
     '## What the judge said', ''], R.judges.map((j) => '- **' + j.task + '**, round ' + j.round + ' (X was ' + (j.key.X === 'A' ? 'the flow' : 'plain') + '): X ' + j.X + ', Y ' + j.Y + '. ' + j.why)).join('\n'));
}

if (!OUT && cmd !== 'check') { console.error('--out <dir> is needed'); process.exit(2); }
if (cmd === 'check') check();
else if (cmd === 'run') runAll();
else if (cmd === 'judge') judge();
else if (cmd === 'results') results();
else if (cmd === 'report') report();
else if (cmd === 'rescore') rescore();
else if (cmd === 'continue') continueOpen();
else { console.error('usage: node src/evals/compare-run.js check | run | judge | results | report --out <dir>'); process.exit(2); }

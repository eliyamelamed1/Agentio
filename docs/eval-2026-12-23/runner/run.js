'use strict';
// Three-way eval runner: core | aidlc | plain. Adapted from the 2026-12-20 ablation runner (abl-run.js / tri.js).
// usage: node run.js run --out <dir> --kit <dir with eval-kit> --core <repo checkout> --aidlc <aidlc dist/claude dir> --tasks a,b [--sides core,aidlc,plain]
//        node run.js check|judge|results --out <dir> --kit <eval-kit>
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const argv = process.argv.slice(2); const cmd = argv[0];
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const KIT = path.resolve(opt('--kit')); const OUT = path.resolve(opt('--out', '.'));
const T = require(path.join(KIT, 'runner', 'tri.js'));
const CASES = path.join(KIT, 'cases');
const MINUTES = 60, REPLIES = 25, MODEL = 'sonnet';
const TOOLS = ['Read', 'Edit', 'Write', 'Grep', 'Glob', 'Agent', 'Skill', 'TodoWrite'].concat(['node', 'npm', 'npx', 'pnpm', 'tsc', 'biome', 'git', 'ls', 'cat', 'cd', 'mkdir', 'find', 'grep', 'head', 'tail', 'wc', 'rm', 'mv', 'cp', 'sed', 'echo', 'touch', 'diff', 'sort', 'pwd'].map((c) => 'Bash(' + c + ':*)')).join(',');
const REP = opt('--rep', '1'); // repeat number, part of the run dir name
const SCOPE = { 's-cart-total': 'bugfix' }; // AI-DLC scope per task; default express
const sh = (f, a, o) => cp.spawnSync(f, a, Object.assign({ encoding: 'utf8', maxBuffer: 256 << 20 }, o));
const git = (cwd, ...a) => { const r = sh('git', ['-c', 'user.email=e@x', '-c', 'user.name=eval', '-c', 'core.hooksPath=/dev/null'].concat(a), { cwd }); if (r.status) throw new Error('git ' + a.join(' ') + ': ' + r.stderr); return r.stdout; };
const rj = (f) => JSON.parse(fs.readFileSync(f, 'utf8')); const rd = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch (e) { return ''; } };
const copy = (a, b, skip) => fs.cpSync(a, b, { recursive: true, filter: (f) => !skip || !skip.includes(path.basename(f)) });
const caseOf = (id) => { const dir = path.join(CASES, id); return Object.assign(rj(path.join(dir, 'case.json')), { dir, task: rd(path.join(dir, 'task.md')).trim(), rubric: rd(path.join(dir, 'rubric.md')) }); };

// Stripped environment for every claude child: no GitHub / AWS / GCP tokens, only proxy + CA + the model endpoint.
const KEEP = /^(PATH|HOME|LANG|https?_proxy|HTTPS?_PROXY|no_proxy|NO_PROXY|SSL_CERT_FILE|NODE_EXTRA_CA_CERTS|REQUESTS_CA_BUNDLE|ANTHROPIC_[A-Z_]*|CLAUDE_CODE_PROVIDER_MANAGED_BY_HOST|CLAUDE_CODE_PROXY_RESOLVES_HOSTS|CCR_[A-Z_]*PROXY[A-Z_]*|GLOBAL_AGENT_[A-Z_]*|BUN_TLS_EXTRA_DISTRUSTED_KEYS)$/;
const cleanEnv = () => { const e = {}; for (const [k, v] of Object.entries(process.env)) if (KEEP.test(k)) e[k] = v; e.PATH = '/root/.bun/bin:' + e.PATH; e.TERM = 'dumb'; return e; };

function materialize(c, to) {
  fs.mkdirSync(to, { recursive: true }); copy(path.join(CASES, c.template), to); copy(path.join(c.dir, c.project), to);
  git(to, 'init', '-q', '-b', 'main'); git(to, 'add', '-A'); git(to, 'commit', '-qm', 'start', '--allow-empty');
}
function setUp(side, repo, c) {
  if (side === 'core') { // this repo's new core: hooks, settings, skills, agents
    const R = path.resolve(opt('--core'));
    fs.mkdirSync(path.join(repo, '.claude'), { recursive: true });
    for (const p of ['settings.json', 'skills', 'agents']) if (fs.existsSync(path.join(R, '.claude', p))) copy(path.join(R, '.claude', p), path.join(repo, '.claude', p));
    copy(path.join(R, 'src', 'core'), path.join(repo, 'src', 'core'), ['test']);
    copy(path.join(R, 'src', 'guards'), path.join(repo, 'src', 'guards')); // safety.js requires ../guards/secrets
    fs.writeFileSync(path.join(repo, 'src', 'guards', 'package.json'), '{"type":"commonjs"}\n');
    // ADAPTATION: the case project is "type":"module"; the core hook uses require(), so mark its folder CommonJS.
    fs.writeFileSync(path.join(repo, 'src', 'core', 'package.json'), '{"type":"commonjs"}\n');
  }
  if (side === 'aidlc') { // AI-DLC claude harness, built from the clone with its own packager (bun scripts/package.ts claude)
    const D = path.resolve(opt('--aidlc'));
    copy(path.join(D, '.claude'), path.join(repo, '.claude')); copy(path.join(D, 'aidlc'), path.join(repo, 'aidlc'));
    fs.appendFileSync(path.join(repo, '.gitignore'), rd(path.join(D, '.gitignore')));
  }
  if (fs.existsSync(path.join(repo, 'package.json'))) { const r = sh('pnpm', ['install', '--prefer-offline'], { cwd: repo, env: Object.assign(cleanEnv(), { pnpm_config_strict_dep_builds: 'false' }) }); if (r.status) throw new Error('pnpm install: ' + r.stderr.slice(-400)); }
  git(repo, 'add', '-A'); git(repo, 'commit', '-qm', 'setup ' + side, '--allow-empty'); return git(repo, 'rev-parse', 'HEAD').trim();
}
function claude(cwd, callsDir, n, prompt, o) {
  // ADAPTATION (aidlc only): its settings.json pre-approves `bun .claude/tools/aidlc.ts engine *` but its skill runs `bun --config=... --no-env-file ...`, which that rule does not match; headless -p cannot answer a permission prompt, so bun is added to the tool list.
  const args = ['-p', '--model', o.model || MODEL, '--output-format', 'json', '--strict-mcp-config'].concat(o.bare ? ['--tools', '', '--setting-sources', ''] : ['--allowedTools', TOOLS + (o.bun ? ',Bash(bun:*)' : ''), '--setting-sources', 'project,local', '--max-turns', '400'], o.resume ? ['--resume', o.resume] : []);
  return new Promise((resolve) => {
    let out = '', err = '', killed = false, done = false;
    const end = (j) => { if (done) return; done = true; clearTimeout(timer); if (callsDir) fs.writeFileSync(path.join(callsDir, n + '.json'), JSON.stringify(j, null, 2)); resolve(j); };
    const child = cp.spawn('claude', args, { cwd, env: cleanEnv(), stdio: ['pipe', 'pipe', 'pipe'] });
    const timer = setTimeout(() => { killed = true; child.kill('SIGTERM'); }, Math.max(1000, o.deadline - Date.now()));
    child.on('error', (e) => end({ is_error: true, result: 'claude did not start: ' + e.message }));
    child.stdin.on('error', () => {}); child.stdin.end(prompt);
    child.stdout.on('data', (d) => { out += d; }); child.stderr.on('data', (d) => { err += d; });
    child.on('close', (code) => { try { end(JSON.parse(out)); } catch (e) { end(Object.assign({ is_error: true, result: (killed ? 'timed out' : 'no JSON') + ' (exit ' + code + '): ' + (out + err).slice(-1500) }, killed ? { timedOut: true } : {})); } });
  });
}
const tokensOf = (j) => Object.values((j && j.modelUsage) || {}).reduce((n, m) => n + (m.inputTokens || 0) + (m.outputTokens || 0) + (m.cacheReadInputTokens || 0) + (m.cacheCreationInputTokens || 0), 0);
const HINT = { core: '\nThe approval word for this assistant is exactly: go (the whole message). Send exactly "go" when it shows a plan and waits for approval.', aidlc: '\nWhen it asks you to approve a stage or gate, approve it (say "approve" or pick the approve/continue option). When it asks questions, answer with your own choices. Never request extra scope.', plain: '' };
function firstPrompt(side, c) {
  if (side === 'core') return '/flow ' + c.task;
  if (side === 'aidlc') return '/aidlc --scope ' + (SCOPE[c.id] || 'express') + ' ' + c.task;
  return c.task + '\n\n' + T.PLAIN_TEXT;
}
async function runSide(c, side) {
  const dir = path.join(OUT, 'runs', c.id + '-' + side + '-r' + REP); if (fs.existsSync(path.join(dir, 'run.json'))) return;
  fs.rmSync(dir, { recursive: true, force: true }); const calls = path.join(dir, 'calls'); fs.mkdirSync(calls, { recursive: true });
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'eval3-' + c.id + '-' + side + '-')); // new empty temp dir outside the repo
  materialize(c, repo); const base = setUp(side, repo, c);
  const t0 = Date.now(), deadline = t0 + MINUTES * 60000, answers = []; let sid = null, replies = 0, stopped = null;
  const call = async (p) => { const n = String(answers.length + 1).padStart(2, '0'); let j = await claude(repo, calls, n, p, { resume: sid, deadline, bun: side === 'aidlc' });
    if (T.outcome(j) === 'broken' && Date.now() < deadline) j = await claude(repo, calls, n + 'r', p, { resume: sid, deadline, bun: side === 'aidlc' });
    answers.push(j); sid = j.session_id || sid; return T.outcome(j); };
  let o = await call(firstPrompt(side, c));
  while (o !== 'limit' && o !== 'timeout' && sid && replies < REPLIES && Date.now() < deadline) {
    const last = String(answers[answers.length - 1].result || '');
    let ans = await claude(os.tmpdir(), null, 0, T.standInPrompt(c.task, last) + HINT[side], { bare: true, model: MODEL, deadline: Date.now() + 300000 });
    if (T.outcome(ans) !== 'ok') ans = await claude(os.tmpdir(), null, 0, T.standInPrompt(c.task, last) + HINT[side], { bare: true, model: MODEL, deadline: Date.now() + 300000 });
    if (T.outcome(ans) === 'limit') { o = 'limit'; break; }
    const s = T.parseStandIn(T.outcome(ans) === 'ok' ? ans.result : ''); if (s.done) break;
    replies++; fs.appendFileSync(path.join(dir, 'stand-in.txt'), '--- reply ' + replies + '\n' + s.reply + '\n'); o = await call(s.reply);
  }
  const ms = Date.now() - t0; if (o === 'limit') stopped = 'usage limit'; else if (o === 'timeout' || Date.now() >= deadline) stopped = 'time cap (' + MINUTES + ' min)'; else if (replies >= REPLIES) stopped = 'reply cap (' + REPLIES + ')';
  git(repo, 'add', '-A'); const code = ['src', 'test']; const work = git(repo, 'diff', '--cached', base, '--', ...code); fs.writeFileSync(path.join(dir, 'work.diff'), work);
  if (side === 'core') { // the core's own src/core must not count as work
    fs.writeFileSync(path.join(dir, 'work.diff'), git(repo, 'diff', '--cached', base, '--', 'src', 'test', ':!src/core', ':!src/guards'));
  }
  const numstat = git(repo, 'diff', '--cached', '--numstat', base, '--', ...code, ...(side === 'core' ? [':!src/core', ':!src/guards'] : [])).trim().split('\n').filter(Boolean).reduce((n, l) => n + (Number(l.split('\t')[0]) || 0) + (Number(l.split('\t')[1]) || 0), 0);
  const hid = hidden(c, c.hidden, repo); fs.writeFileSync(path.join(dir, 'hidden.txt'), hid.out);
  const st = c.stress ? hidden(c, c.stress, repo) : null;
  const last = answers[answers.length - 1]; // a resumed call reports session totals: the last call
  const mx = (f) => Math.max(0, ...answers.map(f));
  const run = { task: c.id, side, rep: REP, repo, scope: side === 'aidlc' ? (SCOPE[c.id] || 'express') : null, passed: hid.passed, total: hid.total, stress: st ? [st.passed, st.total] : null, minutes: Math.round(ms / 6000) / 10, tokens: mx(tokensOf), costUsd: Math.round(mx((a) => a.total_cost_usd || 0) * 100) / 100, calls: answers.length, standInReplies: replies, changedLines: numstat, stopped, turns: mx((a) => a.num_turns || 0), last: String((last && last.result) || '').slice(-500) };
  if (side === 'aidlc') { run.aidlc = aidlcStats(repo); copy(path.join(repo, 'aidlc'), path.join(dir, 'aidlc-state'), ['node_modules']); }
  if (side === 'core' && fs.existsSync(path.join(repo, '.agentio'))) copy(path.join(repo, '.agentio'), path.join(dir, 'agentio-state'));
  fs.writeFileSync(path.join(dir, 'run.json'), JSON.stringify(run, null, 2)); console.log(c.id, side, JSON.stringify({ p: run.passed + '/' + run.total, min: run.minutes, tok: run.tokens, usd: run.costUsd, stopped }));
}
/** AI-DLC: stage and gate counts from its audit trail (best effort: counts of event names). */
function aidlcStats(repo) {
  const files = []; const walk = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) { if (f.name !== 'node_modules' && f.name !== '.git') walk(p); } else if (/audit|events|state/i.test(f.name) && /\.(jsonl|json|md)$/.test(f.name)) files.push(p); } };
  try { walk(path.join(repo, 'aidlc')); } catch (e) { return { error: 'no aidlc dir' }; }
  const txt = files.map((f) => rd(f)).join('\n'); const count = (re) => (txt.match(re) || []).length;
  return { files: files.length, stageCompleted: count(/STAGE_COMPLETE/g), gateApproved: count(/GATE_APPROVED|APPROVED/g), gatePresented: count(/GATE_PRESENTED|APPROVAL_REQUESTED/g) };
}
function hidden(c, map, repo) {
  const cut = fs.mkdtempSync(path.join(os.tmpdir(), 'evhid-')); copy(repo, cut, ['.git', 'node_modules']);
  if (fs.existsSync(path.join(repo, 'node_modules'))) fs.symlinkSync(path.join(repo, 'node_modules'), path.join(cut, 'node_modules'));
  const files = Object.entries(map).map(([f, t]) => { fs.mkdirSync(path.dirname(path.join(cut, t)), { recursive: true }); fs.copyFileSync(path.join(c.dir, f), path.join(cut, t)); return t; });
  const r = sh(process.execPath, ['--test', '--test-reporter=tap'].concat(files), { cwd: cut, env: cleanEnv(), timeout: 300000 }); fs.rmSync(cut, { recursive: true, force: true });
  const num = (k) => { const m = new RegExp('^# ' + k + ' (\\d+)', 'm').exec(r.stdout || ''); return m ? Number(m[1]) : 0; };
  return { passed: num('pass'), total: num('tests'), out: (r.stdout || '') + (r.stderr || '') };
}
async function runCmd() {
  const tasks = opt('--tasks').split(','), sides = opt('--sides', 'core,aidlc,plain').split(',');
  for (const id of tasks) for (const s of sides) await runSide(caseOf(id), s).catch((e) => console.log('ERROR', id, s, e.message)); // sequential: budget order
}
const LABELS = ['X', 'Y', 'Z'];
async function judgeCmd() {
  for (const id of opt('--tasks').split(',')) {
    const c = caseOf(id); const f = path.join(OUT, 'runs', id + '-judge.json'); if (fs.existsSync(f)) continue;
    const sides = ['core', 'aidlc', 'plain'].filter((s) => fs.existsSync(path.join(OUT, 'runs', id + '-' + s + '-r1', 'run.json')));
    const order = sides.slice().sort(() => Math.random() - 0.5); const map = Object.fromEntries(order.map((s, i) => [LABELS[i], s]));
    const diffs = order.map((s, i) => '## Attempt ' + LABELS[i] + '\n\n```diff\n' + (rd(path.join(OUT, 'runs', id + '-' + s + '-r1', 'work.diff')) || '(no change)') + '\n```').join('\n\n');
    const prompt = 'You are judging ' + order.length + ' attempts at the same programming task. You did not write any. Judge only the code and tests in the diffs against the rubric. Do not reward length.\n\n## The task\n\n' + c.task + '\n\n## The rubric\n\n' + c.rubric.trim() + '\n\n' + diffs + '\n\nScore each attempt 0-10 against the rubric. Answer with ONE JSON object and nothing else: {"scores": {"X": n, "Y": n, "Z": n}, "why": "<three sentences>"}';
    const j = await claude(os.tmpdir(), null, 0, prompt, { bare: true, model: MODEL, deadline: Date.now() + 600000 }); const p = T.lastJson(j.result);
    const out = { map, raw: String(j.result).slice(-800), scores: p && p.scores ? Object.fromEntries(Object.entries(p.scores).map(([l, v]) => [map[l], v])) : null, why: p && p.why };
    fs.writeFileSync(f, JSON.stringify(out, null, 2)); console.log(id, JSON.stringify(out.scores));
  }
}
if (cmd === 'run') runCmd(); else if (cmd === 'judge') judgeCmd(); else console.log('run | judge');

#!/usr/bin/env node
'use strict';
// evals Level 2: blind before/after runs of whole tasks (evals/README.md). The kit cannot call a model: it writes the packets, keeps
// the key, scores and reports; the runs are done by fresh agents the orchestrating session spawns, or by a signed-in `claude -p`.
//   node src/evals/run.js plan --a <git-ref> --b <git-ref|folder> --cases <ids|all> --runs 3 --out <dir> [--seed <n>] [--project <dir>] [--runner <r>]
//   node src/evals/run.js run --out <dir> --runner <r>            execute the task packets (claude-cli, or fake:<dir> in tests)
//   node src/evals/run.js score-plan --out <dir> [--runner <r>]   one scoring packet per case and pair, blind labels in random order
//   node src/evals/run.js report --out <dir>                      un-blind: runs, scores and a verdict per case, the cost per side
// <out>/key.json maps the blind labels (X, Y) to the sides (a, b): never give it to an agent.
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process'); const crypto = require('crypto');
const E = require('./lib');

const MIN_RUNS = 3;
const REAL_HOME = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE }; // claude -p needs the user's sign-in; installs never get it
const claudeEnv = () => Object.assign({}, process.env, REAL_HOME);
const CLAUDE = process.env.AGENTIO_CLAUDE || 'claude'; // the CLI's command (a test names one that does not exist)
const SPAWN = 'Spawn one fresh agent per packet, in parallel, and give it only the packet (the text of the file, nothing else).';
const SPAWN_SCORER = 'Spawn ONE fresh scorer agent per scoring packet, in parallel, and give it only that packet. Never show it key.json.';

/** The noise rule and the 3-runs rule. a, b: the scores (0 to 1) of the valid runs of each side. Run n of one side and run n of the
 *  other are independent, so there are no pairs: "better" (b over a) or "worse" only on complete separation, every valid run of one side
 *  strictly above every valid run of the other; otherwise "same (within noise)". A side with fewer than `min` valid runs: "not enough runs". */
function verdict(a, b, min) {
  if (a.length < (min || MIN_RUNS) || b.length < (min || MIN_RUNS)) return 'not enough runs';
  const r = (x) => Math.round(x * 1e9);
  if (r(Math.min(...b)) > r(Math.max(...a))) return 'better';
  if (r(Math.min(...a)) > r(Math.max(...b))) return 'worse';
  return 'same (within noise)';
}
/** How often complete separation happens by chance with no real difference: 2 of the C(n+m, n) equally likely orders. */
function chanceOfSeparation(n, m) { let c = 1; for (let i = 1; i <= n; i++) c = (c * (m + i)) / i; return 2 / c; }
const NOISE_NOTE = "3 runs per side can only show a large, consistent difference; complete separation of 3 vs 3 happens by chance about 1 time in 10 when there is no real difference — treat a single 'better' as a hint, and repeat before acting on a close call.";
/** What is wrong with one scorer answer (an empty list: valid). want: { case, pair, checks: [{ id }] }. Strict: the case id and pair
 *  number match, the labels are exactly X and Y, every rubric check is there and no other, each { yes: boolean, evidence: non-empty }. */
function validateAnswer(ans, want) {
  if (!ans || typeof ans !== 'object' || Array.isArray(ans)) return ['the answer must be a JSON object'];
  const out = []; const q = (x) => JSON.stringify(x);
  if (ans.case !== want.case) out.push('case must be ' + q(want.case) + ', got ' + q(ans.case));
  if (ans.pair !== want.pair) out.push('pair must be ' + want.pair + ', got ' + q(ans.pair));
  const labels = ans.labels && typeof ans.labels === 'object' && !Array.isArray(ans.labels) ? Object.keys(ans.labels).sort() : null;
  if (!labels || labels.join() !== 'X,Y') out.push('labels must be exactly X and Y, got ' + (labels ? labels.join(', ') || 'none' : q(ans.labels)));
  else for (const L of labels) {
    const got = ans.labels[L]; if (!got || typeof got !== 'object' || Array.isArray(got)) { out.push(L + ' must be an object of checks'); continue; }
    for (const k of want.checks) {
      const v = got[k.id];
      if (v === undefined) { out.push(L + ' is missing the check ' + k.id); continue; }
      if (!v || typeof v !== 'object' || Array.isArray(v)) { out.push(L + '.' + k.id + ' must be { "yes": true|false, "evidence": "..." }'); continue; }
      if (typeof v.yes !== 'boolean') out.push(L + '.' + k.id + '.yes must be true or false, got ' + q(v.yes));
      if (typeof v.evidence !== 'string' || !v.evidence.trim()) out.push(L + '.' + k.id + '.evidence must be a non-empty line');
    }
    const extra = Object.keys(got).filter((id) => !want.checks.some((k) => k.id === id)); if (extra.length) out.push(L + ' has a check the rubric does not: ' + extra.join(', '));
  }
  if (!['X', 'Y', 'tie'].includes(ans.pick)) out.push('pick must be "X", "Y" or "tie", got ' + q(ans.pick));
  return out;
}
/** A small seeded random (mulberry32): the same seed gives the same labels and orders (tests pass --seed). */
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const seedOf = (...parts) => parseInt(E.sha1(parts.join('|')).slice(0, 8), 16);
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } };
const write = (f, t) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };
const die = (m) => { process.stderr.write('[evals] ' + m + '\n'); process.exit(1); };
const say = (s) => process.stdout.write(s + '\n');
const gitc = (d, args) => cp.spawnSync('git', ['-c', 'user.email=evals@example.invalid', '-c', 'user.name=evals', '-c', 'init.defaultBranch=main'].concat(args), { cwd: d, encoding: 'utf8' });
const copyDir = (from, to) => { for (const e of fs.readdirSync(from, { withFileTypes: true })) { const a = path.join(from, e.name); const b = path.join(to, e.name); if (e.isDirectory()) { fs.mkdirSync(b, { recursive: true }); copyDir(a, b); } else { fs.mkdirSync(to, { recursive: true }); fs.copyFileSync(a, b); } } };
const runId = (c, label, n) => c + '-' + label + '-' + n;

// ---- runners ----
/** Whether `claude -p` answers here: a dry probe. { ok, why }. */
function probeClaude() {
  const v = cp.spawnSync(CLAUDE, ['--version'], { encoding: 'utf8', timeout: 20000, env: claudeEnv() });
  if (v.error || v.status !== 0) return { ok: false, why: 'no claude command' };
  const p = cp.spawnSync(CLAUDE, ['-p', 'Reply with the single word OK.'], { encoding: 'utf8', timeout: 90000, env: claudeEnv() });
  return /\bOK\b/.test(p.stdout || '') ? { ok: true } : { ok: false, why: 'claude -p gave no answer: not signed in?' };
}
/** The runner named by --runner: { kind: 'none' | 'claude-cli' | 'fake', dir }. */
function runnerOf(r) { if (!r) return { kind: 'none' }; if (r === 'claude-cli') return { kind: 'claude-cli' }; if (r.startsWith('fake:')) return { kind: 'fake', dir: path.resolve(r.slice(5)) }; die('unknown runner ' + r + ': use claude-cli or fake:<dir>'); }

// ---- plan ----
function planCmd(o) {
  const out = path.resolve(o.out || die('give --out <dir>')); if (fs.existsSync(path.join(out, 'key.json'))) die(out + ' already holds a plan (key.json). Use a new folder.');
  if (!o.a || !o.b) die('give --a <git-ref> and --b <git-ref|folder>');
  const runs = Number(o.runs || MIN_RUNS); if (!Number.isInteger(runs) || runs < 1) die('--runs must be a whole number');
  const seed = o.seed !== undefined ? Number(o.seed) : crypto.randomBytes(4).readUInt32BE(0);
  const all = E.loadCases(o.project); if (all.problems.length) die('bad case files:\n' + all.problems.map((p) => '  ' + p.file + ': ' + p.why).join('\n'));
  const want = o.cases === 'all' || !o.cases ? all.full : String(o.cases).split(',').map((id) => all.full.find((c) => c.id === id.trim()) || die('no full case ' + id + '. Cases: ' + all.full.map((c) => c.id).join(', ')));
  fs.mkdirSync(out, { recursive: true });
  const R = rng(seed);
  // The two kits, under neutral folder names in random order.
  const names = R() < 0.5 ? ['k1', 'k2'] : ['k2', 'k1']; const sides = {};
  for (const [i, s] of ['a', 'b'].entries()) {
    const spec = o[s]; const dir = path.join(out, 'kits', names[i]); const asDir = fs.existsSync(path.resolve(spec)) && fs.statSync(path.resolve(spec)).isDirectory();
    if (asDir) E.exportTree(path.resolve(spec), null, dir); else { if (!E.shaOf(E.KIT, spec)) die('unknown git ref ' + spec); E.exportTree(E.KIT, spec, dir); }
    sides[s] = { ref: spec, sha: asDir ? E.shaOf(path.resolve(spec), 'HEAD') : E.shaOf(E.KIT, spec), worktree: asDir, kit: 'kits/' + names[i], cost: costOf(dir, out) };
  }
  const key = { _help: 'The blind key: which label (X, Y) is which side (a = --a, b = --b) per case. Never give it to an agent; report reads it.', seed, created: new Date().toISOString(), sides, cases: {} };
  const plan = { _help: 'What the packets are; no side names. node src/evals/run.js score-plan and report read it.', created: key.created, runs, orderSeed: crypto.randomBytes(4).readUInt32BE(0), cases: [], packets: [] };
  const M = want.some((c) => c.mechanical) ? require('./mechanics') : null;
  for (const c of want) {
    const xIsA = rng(seedOf(seed, c.id))() < 0.5; key.cases[c.id] = { X: xIsA ? 'a' : 'b', Y: xIsA ? 'b' : 'a' };
    plan.cases.push({ id: c.id, title: c.title, mechanical: !!c.mechanical, class: c.class, dir: c.dir });
    for (const label of ['X', 'Y']) {
      const kit = path.join(out, sides[key.cases[c.id][label]].kit);
      for (let n = 1; n <= runs; n++) {
        const id = runId(c.id, label, n);
        if (c.mechanical) { // scored by the kit: the mechanics case on that side's kit
          const mc = all.mechanics.find((m) => m.id === c.mechanical) || die('case ' + c.id + ' names mechanics case ' + c.mechanical + ', which does not exist');
          write(path.join(out, 'mechanical', id + '.json'), JSON.stringify(M.runCase(mc, kit), null, 2) + '\n'); continue;
        }
        plan.packets.push(Object.assign({ id, case: c.id, label, n }, packet(out, c, label, n, kit)));
      }
    }
  }
  write(path.join(out, 'key.json'), JSON.stringify(key, null, 2) + '\n'); write(path.join(out, 'plan.json'), JSON.stringify(plan, null, 2) + '\n');
  const mech = want.filter((c) => c.mechanical).length * 2 * runs;
  say('Level 2 plan in ' + E.norm(out) + ': ' + want.length + ' case' + (want.length === 1 ? '' : 's') + ', ' + runs + ' run' + (runs === 1 ? '' : 's') + ' per side, ' + plan.packets.length + ' task packets' + (mech ? ', ' + mech + ' mechanical runs (scored by the kit, done)' : '') + '.');
  say('Packets: ' + E.norm(path.join(out, 'packets')) + '/  ·  sandboxes: ' + E.norm(path.join(out, 'sandboxes')) + '/');
  say('The key (key.json) maps the blind labels to the kit versions: never give it to an agent.');
  execute(out, plan, runnerOf(o.runner), 'task');
}
/** Install a side's kit (home mode, a throwaway HOME) and measure what loads on every turn. */
function installKit(kit, into, home) {
  fs.mkdirSync(home, { recursive: true }); fs.mkdirSync(into, { recursive: true });
  const env = Object.assign({}, process.env, { HOME: home, USERPROFILE: home }); delete env.CLAUDE_PROJECT_DIR; delete env.FLOW_HOOK;
  const r = cp.spawnSync(process.execPath, [path.join(kit, 'install.js'), '--home', into], { encoding: 'utf8', env });
  if (r.status !== 0) die('install of ' + kit + ' failed: ' + r.stderr);
}
function costOf(kit, out) {
  const d = E.tmp('evalscost-'); installKit(kit, d, path.join(d, '.home'));
  const was = process.env.HOME; process.env.HOME = process.env.USERPROFILE = path.join(d, '.home');
  try { const c = E.cost(d); return { alwaysLoaded: c.alwaysLoaded, perTurn: c.perTurn, budget: c.budget, over: c.over }; } finally { process.env.HOME = process.env.USERPROFILE = was; fs.rmSync(d, { recursive: true, force: true }); }
}
/** One task packet: a sandbox with that side's kit installed and the case's project copied, and the text a fresh agent gets. */
function packet(out, c, label, n, kit) {
  const id = runId(c.id, label, n); const sb = path.join(out, 'sandboxes', id); const proj = path.join(sb, 'projects', c.id);
  installKit(kit, sb, path.join(out, 'homes', id));
  copyDir(path.join(c.dir, 'project'), proj); gitc(proj, ['init', '-q']); gitc(proj, ['add', '-A']); gitc(proj, ['commit', '-qm', 'the case as given']);
  const claude = path.join(sb, '.claude');
  const b = c.class === 'build' ? E.bundle(claude, 'code', null, 'writes') : E.bundle(claude, c.class, c.lens);
  const files = b.files.map((f) => { const [file, sec] = f.label.split('#'); return E.norm(path.join(sb, file)) + (sec ? ' (' + sec + ')' : ''); });
  const task = E.read(path.join(c.dir, 'task.md')).trim(); const S = E.norm(sb);
  const text = ['# Task packet ' + id, '',
    'You are a fresh agent. This packet is all you get: do not look for other packets, sandboxes, scores or keys.', '',
    '## Your instructions', '', 'Read these files first and follow them as your instructions' + (b.roles.length ? ' (you act as ' + b.roles.join(', ') + ')' : '') + '. Where a section is named, that section is your prompt:', '',
    ...files.map((f) => '- ' + f), '',
    '## The task', '', task, '',
    '## Where you work', '', 'Work only in ' + E.norm(proj) + '/. Read and write nothing outside ' + S + '/.', '',
    '## What you hand back', '',
    '1. Your result: ' + S + '/RESULT.md (the shape the task asks for).',
    '2. A short work log: ' + S + '/WORKLOG.md, these lines:', '', '```', 'started: <ISO time when you began>', 'ended: <ISO time when you finished>', 'tool_calls: <how many tool calls you made>', 'blocks: <how many tool calls a hook refused>', 'notes: <one line>', '```', ''].join('\n');
  write(path.join(out, 'packets', id + '.md'), text);
  return { sandbox: S, project: E.norm(proj) };
}

// ---- executing packets ----
/** Runs the packets with the runner, or prints what the orchestrating session must do. kind: 'task' or 'score'. */
function execute(out, plan, runner, kind) {
  const files = kind === 'task' ? plan.packets.map((p) => path.join(out, 'packets', p.id + '.md')) : listScoring(out).map((s) => path.join(out, 'scoring', s.file));
  if (!files.length) return;
  if (runner.kind === 'fake') return kind === 'task' ? fakeTasks(out, plan, runner.dir) : fakeScores(out, plan, runner.dir);
  if (runner.kind === 'claude-cli') {
    const p = probeClaude();
    if (p.ok) {
      for (const f of files) {
        const pk = kind === 'task' ? plan.packets.find((x) => f.endsWith(x.id + '.md')) : null;
        const r = cp.spawnSync(CLAUDE, ['-p', fs.readFileSync(f, 'utf8'), '--permission-mode', 'acceptEdits', '--allowedTools', 'Read,Write,Edit,Glob,Grep,Bash(node:*),Bash(git diff:*),Bash(git status:*)'].concat(pk ? ['--add-dir', pk.sandbox] : []), { cwd: pk ? pk.project : path.join(out, 'scoring'), encoding: 'utf8', timeout: 30 * 60 * 1000, env: claudeEnv() });
        say((r.status === 0 ? 'ran ' : 'FAILED ') + E.norm(path.relative(out, f)));
      }
      return say(kind === 'task' ? 'Next: node src/evals/run.js score-plan --out ' + E.norm(out) : 'Next: node src/evals/run.js report --out ' + E.norm(out));
    }
    say('claude -p is not available here (' + p.why + '): the kit does not run models itself.');
  }
  say(kind === 'task' ? SPAWN : SPAWN_SCORER);
  say(kind === 'task' ? 'Then: node src/evals/run.js score-plan --out ' + E.norm(out) : 'Each scorer writes the JSON answer to the path its packet names. Then: node src/evals/run.js report --out ' + E.norm(out));
}
/** The fake runner (tests): canned results and work logs per side, from <fixture>/results/<case>/<side>[-<n>].md and worklog/<side>.md. */
function fakeTasks(out, plan, fx) {
  const key = readJson(path.join(out, 'key.json')); const missing = readJson(path.join(fx, 'missing.json')) || {};
  for (const p of plan.packets) {
    const side = key.cases[p.case][p.label]; if (((missing[p.case] || {})[side] || []).includes(p.n)) continue;
    const res = [path.join(fx, 'results', p.case, side + '-' + p.n + '.md'), path.join(fx, 'results', p.case, side + '.md')].find((f) => fs.existsSync(f));
    if (res) fs.copyFileSync(res, path.join(p.sandbox, 'RESULT.md'));
    const log = path.join(fx, 'worklog', side + '.md'); if (fs.existsSync(log)) fs.copyFileSync(log, path.join(p.sandbox, 'WORKLOG.md'));
  }
  say('fake runner: canned results written for ' + plan.packets.length + ' packets.');
}
/** The fake scorer: <fixture>/scores/<case>.json { side: [answer per pair] }, written under the blind labels. */
function fakeScores(out, plan, fx) {
  const key = readJson(path.join(out, 'key.json'));
  for (const s of listScoring(out)) {
    const sc = readJson(path.join(fx, 'scores', s.case + '.json')); if (!sc) continue;
    const labels = {}; for (const L of ['X', 'Y']) { const a = (sc[key.cases[s.case][L]] || [])[s.n - 1] || {}; labels[L] = Object.fromEntries(Object.entries(a).map(([k, v]) => [k, { yes: !!v, evidence: 'fake runner' }])); }
    write(path.join(out, 'scoring', s.answer), JSON.stringify({ case: s.case, pair: s.n, labels, pick: 'tie' }, null, 2) + '\n');
  }
  say('fake runner: canned scorer answers written.');
}

// ---- scoring ----
const listScoring = (out) => { const p = readJson(path.join(out, 'plan.json')); if (!p) return []; const o = []; for (const c of p.cases.filter((x) => !x.mechanical)) for (let n = 1; n <= p.runs; n++) o.push({ case: c.id, n, file: c.id + '-' + n + '.md', answer: c.id + '-' + n + '.answer.json' }); return o; };
// ---- blinding: the scorer sees neutral copies, never a sandbox ----
// A sandbox tells which kit ran there (its .claude/ differs between the sides: a skill or a role only one side has). So score-plan copies,
// per run, only the case project as the agent left it and its RESULT.md and WORKLOG.md to <out>/scoring/work/<run>/, without any kit
// file or .git; it scrubs, in every text it copies, the sandbox and kit paths (<sandbox>), ".claude" (<kit>), the sides' shas (<sha>)
// and refs (<ref>), and each role or skill name that exists in only one kit (<role>, <skill>). The originals stay on disk for the report.
const NOT_COPIED = new Set(['.git', '.claude', '.flow', 'node_modules', 'agentio.config.json', 'agentio-installed.json', 'CLAUDE.md', 'AGENTS.md']);
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
const word = (w) => new RegExp('(?<![A-Za-z0-9_])' + esc(w) + '(?![A-Za-z0-9_])', 'g');
/** The role and skill names of the kit installed in a sandbox. */
function kitNames(sb) {
  const c = path.join(sb, '.claude'); const ls = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }); } catch (e) { return []; } };
  const roles = new Set(E.roles(c).map((r) => r.name)); for (const x of ls(path.join(c, 'agents'))) if (x.isFile() && x.name.endsWith('.md')) roles.add(x.name.slice(0, -3));
  return { roles, skills: new Set(ls(path.join(c, 'skills')).filter((x) => x.isDirectory()).map((x) => x.name)) };
}
/** The names in exactly one of two kits, longest first: [{ name, token }]. A name both kits have tells nothing. */
function oneSided(x, y) {
  const out = []; const diff = (p, q, token) => { for (const n of p) if (!q.has(n)) out.push({ name: n, token }); };
  diff(x.roles, y.roles, '<role>'); diff(y.roles, x.roles, '<role>'); diff(x.skills, y.skills, '<skill>'); diff(y.skills, x.skills, '<skill>');
  return out.filter((n, i) => out.findIndex((m) => m.name === n.name) === i).sort((a, b) => b.name.length - a.name.length);
}
/** What to scrub for one case: the paths of every sandbox, kit, home and source folder, the shas and refs of both sides, the one-sided names. */
function blindOf(out, plan, key, caseId) {
  const first = (L) => plan.packets.find((p) => p.case === caseId && p.label === L);
  const x = first('X'); const y = first('Y');
  const names = x && y ? oneSided(kitNames(x.sandbox), kitNames(y.sandbox)) : [];
  const sub = (d) => { try { return fs.readdirSync(path.join(out, d)).map((n) => path.join(out, d, n)); } catch (e) { return []; } };
  const paths = plan.packets.map((p) => p.sandbox).concat(sub('kits'), sub('homes'), [path.join(out, 'kits'), path.join(out, 'homes'), path.join(out, 'sandboxes'), E.KIT]);
  const shas = []; const refs = [];
  for (const s of Object.values(key.sides || {})) {
    if (s.sha) shas.push(s.sha);
    // A folder side was resolved where plan ran; its path is only known when absolute (the kit's own folder is E.KIT, above).
    if (s.worktree) { if (path.isAbsolute(s.ref || '')) paths.push(s.ref); } else if (s.ref && s.ref.length > 1) refs.push(s.ref);
  }
  const outN = E.norm(out);
  const all = Array.from(new Set(paths.map((p) => E.norm(p).replace(/\/+$/, '')))).filter((p) => p.split('/').filter(Boolean).length >= 2 && !outN.startsWith(p + '/') && outN !== p).sort((a, b) => b.length - a.length); // a folder the out dir sits in stays: the packet names the out dir
  return { paths: all, shas: Array.from(new Set(shas)), refs: Array.from(new Set(refs)), names };
}
function scrub(text, b) {
  let s = String(text);
  for (const p of b.paths) s = s.split(p).join('<sandbox>').split(p.replace(/\//g, '\\')).join('<sandbox>');
  s = s.replace(/\.claude(?![A-Za-z0-9_])/g, '<kit>');
  for (const h of b.shas) s = s.replace(new RegExp(h.slice(0, 7) + '[0-9a-f]*', 'g'), '<sha>');
  for (const r of b.refs) s = s.replace(word(r), '<ref>');
  for (const n of b.names) s = s.replace(word(n.name), n.token);
  return s;
}
/** The first thing in a text (or a file name) that would tell the scorer which kit ran, or null. */
function leakIn(text, b) {
  const s = String(text);
  for (const p of b.paths) if (s.includes(p)) return p;
  for (const k of ['/sandboxes/', '/kits/', '.claude']) if (s.includes(k)) return k;
  for (const h of b.shas) if (s.includes(h.slice(0, 7))) return h.slice(0, 7);
  for (const r of b.refs) if (word(r).test(s)) return r;
  for (const n of b.names) if (word(n.name).test(s)) return n.name;
  return null;
}
/** Builds the neutral work copy of one run; returns [{ rel, leak }] for what could not be scrubbed (a file name). */
function workCopy(out, p, b) {
  const dest = path.join(out, 'scoring', 'work', p.id); fs.rmSync(dest, { recursive: true, force: true }); fs.mkdirSync(dest, { recursive: true });
  const bad = []; const relOut = (f) => E.norm(path.relative(out, f));
  const put = (from, to) => {
    const leak = leakIn(E.norm(path.relative(dest, to)), b); if (leak) bad.push({ rel: relOut(to), leak });
    const buf = fs.readFileSync(from); fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.writeFileSync(to, buf.includes(0) ? buf : scrub(buf.toString('utf8'), b));
  };
  (function walk(from, to) {
    for (const e of fs.readdirSync(from, { withFileTypes: true })) {
      if (NOT_COPIED.has(e.name)) continue;
      if (e.isDirectory()) walk(path.join(from, e.name), path.join(to, e.name)); else if (e.isFile()) put(path.join(from, e.name), path.join(to, e.name));
    }
  })(p.project, path.join(dest, p.case));
  for (const f of ['RESULT.md', 'WORKLOG.md']) if (fs.existsSync(path.join(p.sandbox, f))) put(path.join(p.sandbox, f), path.join(dest, f));
  return { dir: E.norm(dest), bad };
}

function scorePlanCmd(o) {
  const out = path.resolve(o.out || die('give --out <dir>')); const plan = readJson(path.join(out, 'plan.json')) || die('no plan.json in ' + out + ': run plan first');
  const key = readJson(path.join(out, 'key.json')) || die('no key.json in ' + out + ': run plan first');
  const missing = plan.packets.filter((p) => !fs.existsSync(path.join(p.sandbox, 'RESULT.md'))).map((p) => p.id);
  // The work copies first, all of them: nothing is written for the scorer while one of them would still tell the kit.
  const work = {}; const bad = []; const blinds = {};
  for (const c of plan.cases.filter((x) => !x.mechanical)) blinds[c.id] = blindOf(out, plan, key, c.id);
  for (const p of plan.packets) { const w = workCopy(out, p, blinds[p.case]); work[p.id] = w.dir; bad.push(...w.bad); }
  if (bad.length) die(bad.map((x) => 'score-plan refused: ' + x.rel + ' would tell the scorer which kit ran (' + x.leak + "). Rename or remove it in the run's sandbox, then run score-plan again.").join('\n[evals] '));
  const texts = [];
  for (const s of listScoring(out)) {
    const c = plan.cases.find((x) => x.id === s.case); const checks = E.rubric(E.read(path.join(c.dir, 'rubric.md')));
    const order = rng(seedOf(plan.orderSeed, s.case, s.n))() < 0.5 ? ['X', 'Y'] : ['Y', 'X'];
    const part = (L) => { const p = plan.packets.find((x) => x.case === s.case && x.label === L && x.n === s.n); const r = E.read(path.join(work[p.id], 'RESULT.md'));
      return ['## Result ' + L, '', 'Its work copy (read only, to check its claims or run its tests): ' + work[p.id] + '/', '', r === null ? '(no result: this run left none)' : r.trim(), ''].join('\n'); };
    const ans = { case: s.case, pair: s.n, labels: Object.fromEntries(order.map((L) => [L, Object.fromEntries(checks.map((k) => [k.id, { yes: true, evidence: '<one line>' }]))])), pick: '__PICK__' };
    const text = ['# Scoring packet ' + s.case + ' · pair ' + s.n, '',
      'You score two anonymous results of the same task, labelled ' + order.join(' and ') + '. You do not know which version of the instructions produced which, and you must not try to find out: open nothing but the two work copies named below. Do not open any other path.', '',
      '## The task both were given', '', E.read(path.join(c.dir, 'task.md')).trim(), '',
      '## Rubric', '', 'Answer each check yes or no for each result, with one line of evidence (a quote or a file:line). The number is the weight. "yes" is true or false, never a string; an answer that skips a check, or has another one, is thrown away.', '', checks.map((k) => '- [' + k.id + '] (' + k.weight + ') ' + k.text).join('\n'), '',
      ...order.map(part),
      '## Your answer', '', 'Write ONLY this JSON, filled in, to ' + E.norm(path.join(out, 'scoring', s.answer)) + ':', '',
      '```json', JSON.stringify(ans, null, 2).replace('"__PICK__"', '"X" | "Y" | "tie"'), '```', '',
      '"pick" is the better result overall, or "tie". Judge only what is written and what you can check in the two work copies.', ''].join('\n');
    const leak = ['/sandboxes/', '/kits/', '.claude'].find((k) => text.includes(k)) || blinds[s.case].paths.find((p) => text.includes(p)) || blinds[s.case].shas.map((h) => h.slice(0, 7)).find((h) => text.includes(h));
    if (leak) die('score-plan refused: the scoring packet ' + s.file + ' would tell the scorer which kit ran (' + leak + ').');
    texts.push([path.join(out, 'scoring', s.file), text]);
  }
  for (const [file, text] of texts) write(file, text);
  say('Scoring packets: ' + listScoring(out).length + ' in ' + E.norm(path.join(out, 'scoring')) + '/, each pointing only at neutral work copies in ' + E.norm(path.join(out, 'scoring', 'work')) + '/' + (missing.length ? ' (missing results: ' + missing.join(', ') + ')' : ''));
  execute(out, plan, runnerOf(o.runner), 'score');
}

// ---- report ----
const parseLog = (t) => { const g = (k) => (new RegExp('^' + k + ':\\s*(.+)$', 'm').exec(t || '') || [])[1]; const s = Date.parse(g('started')); const e = Date.parse(g('ended')); return { tools: Number(g('tool_calls')), blocks: Number(g('blocks')), secs: s && e && e >= s ? (e - s) / 1000 : NaN }; };
const mean = (a) => (a.length ? a.reduce((n, x) => n + x, 0) / a.length : NaN);
const f2 = (x) => (Number.isFinite(x) ? x.toFixed(2) : '—'); const f1 = (x) => (Number.isFinite(x) ? x.toFixed(1) : '—');
const mins = (s) => (Number.isFinite(s) ? Math.floor(s / 60) + 'm' + String(Math.round(s % 60)).padStart(2, '0') + 's' : '—');
function reportCmd(o) {
  const out = path.resolve(o.out || die('give --out <dir>')); const plan = readJson(path.join(out, 'plan.json')); const key = readJson(path.join(out, 'key.json'));
  if (!plan || !key) die('no plan.json or key.json in ' + out);
  const rows = []; const logs = { a: [], b: [] }; const expected = { a: 0, b: 0 }; const invalid = [];
  for (const c of plan.cases) {
    const labelOf = { a: key.cases[c.id].X === 'a' ? 'X' : 'Y', b: key.cases[c.id].X === 'b' ? 'X' : 'Y' }; const runs = { a: {}, b: {} };
    if (c.mechanical) for (const s of ['a', 'b']) for (let n = 1; n <= plan.runs; n++) { const r = readJson(path.join(out, 'mechanical', runId(c.id, labelOf[s], n) + '.json')); if (r) runs[s][n] = r.pass ? 1 : 0; }
    else {
      const checks = E.rubric(E.read(path.join(c.dir, 'rubric.md'))); const total = checks.reduce((n, k) => n + k.weight, 0);
      for (let n = 1; n <= plan.runs; n++) {
        // A scorer answer that is missing, not JSON or not exactly the asked shape makes both runs of that pair invalid, by name.
        const file = c.id + '-' + n + '.answer.json'; const text = E.read(path.join(out, 'scoring', file)); let ans = null; let why = [];
        if (text === null) why = ['missing: the scorer wrote no answer'];
        else { try { ans = JSON.parse(text); why = validateAnswer(ans, { case: c.id, pair: n, checks }); } catch (e) { why = ['not valid JSON (' + e.message + ')']; } }
        if (why.length) invalid.push('scoring/' + file + ': ' + why.join('; '));
        for (const s of ['a', 'b']) {
          const p = plan.packets.find((x) => x.case === c.id && x.label === labelOf[s] && x.n === n); expected[s]++;
          const log = E.read(path.join(p.sandbox, 'WORKLOG.md')); if (log !== null) logs[s].push(parseLog(log));
          if (why.length || !fs.existsSync(path.join(p.sandbox, 'RESULT.md'))) continue;
          const got = ans.labels[labelOf[s]]; runs[s][n] = checks.filter((k) => got[k.id].yes).reduce((m, k) => m + k.weight, 0) / total;
        }
      }
    }
    const va = Object.values(runs.a); const vb = Object.values(runs.b);
    rows.push({ name: c.id + (c.mechanical ? ' (mechanical)' : ''), runs: va.length + '/' + vb.length, a: mean(va), b: mean(vb), va, vb, v: verdict(va, vb) });
  }
  const L = []; const w = Math.max(28, ...rows.map((r) => r.name.length + 2));
  const side = (s) => key.sides[s].ref + ' (' + String(key.sides[s].sha || 'no git').slice(0, 7) + (key.sides[s].worktree ? ', working tree' : '') + ')';
  L.push('evals Level 2 report · ' + E.norm(out)); L.push('Old kit (a): ' + side('a') + ' · New kit (b): ' + side('b')); L.push('');
  L.push('case'.padEnd(w) + 'runs a/b'.padEnd(10) + 'score a'.padEnd(9) + 'score b'.padEnd(9) + 'verdict');
  const spread = (s, v) => '  ' + s + ' runs ' + (v.length ? v.map(f2).join(' ') + ' · min–max ' + f2(Math.min(...v)) + '–' + f2(Math.max(...v)) + ' · mean ' + f2(mean(v)) : 'none valid');
  for (const r of rows) { L.push(r.name.padEnd(w) + r.runs.padEnd(10) + f2(r.a).padEnd(9) + f2(r.b).padEnd(9) + r.v); L.push(spread('a', r.va)); L.push(spread('b', r.vb)); }
  L.push('', 'A case with fewer than ' + MIN_RUNS + ' valid runs on a side is "not enough runs"; better or worse needs complete separation: every valid run of one side scores strictly higher than every valid run of the other.');
  L.push(NOISE_NOTE);
  if (invalid.length) { L.push('', 'Invalid scorer answers (re-run these):'); for (const x of invalid) L.push('  ' + x); }
  L.push('', 'Cost per side:');
  L.push('  ' + 'always-loaded'.padEnd(15) + 'a ' + key.sides.a.cost.alwaysLoaded + ' · b ' + key.sides.b.cost.alwaysLoaded);
  L.push('  ' + 'per turn'.padEnd(15) + 'a ' + key.sides.a.cost.perTurn + ' · b ' + key.sides.b.cost.perTurn);
  const m = (s, k) => mean(logs[s].map((x) => x[k]).filter(Number.isFinite));
  L.push('  ' + 'tool calls'.padEnd(15) + 'a ' + f1(m('a', 'tools')) + ' · b ' + f1(m('b', 'tools')) + ' (mean per run; a ' + logs.a.length + '/' + expected.a + ', b ' + logs.b.length + '/' + expected.b + ' runs logged)');
  L.push('  ' + 'blocks'.padEnd(15) + 'a ' + f1(m('a', 'blocks')) + ' · b ' + f1(m('b', 'blocks')));
  L.push('  ' + 'wall time'.padEnd(15) + 'a ' + mins(m('a', 'secs')) + ' · b ' + mins(m('b', 'secs')) + ' (mean per run)');
  const fire = { a: { n: 0, blocked: 0 }, b: { n: 0, blocked: 0 } };
  for (const p of plan.packets) { const s = key.cases[p.case][p.label]; const d = path.join(out, 'homes', p.id, '.claude', 'flow-state'); for (const f of fs.existsSync(d) ? fs.readdirSync(d).filter((x) => x.endsWith('.firings.jsonl')) : []) for (const l of fs.readFileSync(path.join(d, f), 'utf8').split('\n').filter(Boolean)) { fire[s].n++; try { if (JSON.parse(l).outcome === 'blocked') fire[s].blocked++; } catch (e) { /* a torn line */ } } }
  L.push('  ' + 'firings log'.padEnd(15) + (fire.a.n + fire.b.n ? 'a ' + fire.a.n + ' (' + fire.a.blocked + ' blocked) · b ' + fire.b.n + ' (' + fire.b.blocked + ' blocked)' : "none: no run went through the sandbox's hooks"));
  // One winner line only when every case with enough runs points the same way; otherwise the cases are the answer.
  const count = (v) => rows.filter((r) => r.v === v).length; const decided = rows.filter((r) => r.v !== 'not enough runs');
  const one = decided.length && decided.every((r) => r.v === decided[0].v) && decided[0].v !== 'same (within noise)' ? decided[0].v : null;
  L.push('', one ? 'Overall: the new kit (b) did ' + one + ' in every case with enough runs (' + decided.length + ')' + (count('not enough runs') ? '; ' + count('not enough runs') + ' with not enough runs' : '')
    : 'Overall: no single winner; per case: ' + count('better') + ' better · ' + count('worse') + ' worse · ' + count('same (within noise)') + ' same (within noise) · ' + count('not enough runs') + ' not enough runs');
  L.push('A scorer can be wrong: spot-check one scoring answer per case against its packet before you trust a verdict.');
  say(L.join('\n'));
}

module.exports = { verdict, chanceOfSeparation, validateAnswer, scrub, leakIn, oneSided, rng, MIN_RUNS, NOISE_NOTE };
if (require.main === module) {
  const [cmd, ...rest] = process.argv.slice(2); const o = {};
  for (let i = 0; i < rest.length; i++) if (rest[i].startsWith('--')) { o[rest[i].slice(2)] = rest[i + 1] !== undefined && !rest[i + 1].startsWith('--') ? rest[++i] : true; }
  // Installs and measures run with a throwaway HOME, never the real one.
  const h = E.tmp('evalsrunhome-'); process.env.HOME = h; process.env.USERPROFILE = h;
  if (cmd === 'plan') planCmd(o); else if (cmd === 'run') { const out = path.resolve(o.out || die('give --out <dir>')); execute(out, readJson(path.join(out, 'plan.json')) || die('no plan.json'), runnerOf(o.runner), 'task'); }
  else if (cmd === 'score-plan') scorePlanCmd(o); else if (cmd === 'report') reportCmd(o);
  else die('usage: node src/evals/run.js plan --a <ref> --b <ref|folder> --cases <ids|all> --runs 3 --out <dir> [--seed n] [--runner claude-cli|fake:<dir>] | run --out <dir> --runner <r> | score-plan --out <dir> [--runner <r>] | report --out <dir>');
}

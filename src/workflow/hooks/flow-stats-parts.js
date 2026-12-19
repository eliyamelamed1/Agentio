'use strict';
// Parts of a flow's record (flow-stats.js build): its stats folder, the agents' models, the kit's version, the planner's estimate,
// the project's kind, the texts, how each page felt (comfort), the setup, and what the flow gave against what it cost (value).
// Moved here from flow-stats.js, which still exports relDir, value, texts and projectOf.
const fs = require('fs'); const path = require('path'); const crypto = require('crypto'); const cp = require('child_process');
const L = require('./flow-lib'); const T = require('./flow-timeline');
const LINE_MAX = 220; const LINES_MAX = 20;
/** The project's stats folder, relative: paths.flowStats (own, else the home's), else docs/flow-stats; never outside the project. */
function relDir(dir) {
  const v = L.setting(dir, 'paths.flowStats'); const p = v ? v.trim().replace(/\\/g, '/').replace(/\/+$/, '') : 'docs/flow-stats';
  return /^\/|^[A-Za-z]:|(^|\/)\.\.(\/|$)/.test(p) ? 'docs/flow-stats' : p;
}
/** An agent type's role file (.claude/agents/<type>.md): its model: and effort: lines, each 'unknown' when it has none; found: the file exists. */
function roleOf(root, type) {
  let t = null;
  if (type) try { t = fs.readFileSync(path.join(root, '.claude', 'agents', String(type).replace(/[^\w-]/g, '') + '.md'), 'utf8'); } catch (e) { /* no role file */ }
  const line = (k) => ((new RegExp('^' + k + ':\\s*(\\S+)', 'm').exec(t || '') || [])[1] || 'unknown');
  return { model: line('model'), effort: line('effort'), found: t !== null };
}
/** Each step's numbers beside its minutes (#86): tokens (null: no session file noted, unknown), the model that wrote most of the step
 *  ('unknown' when none did), and its helpers counted by "type · model · effort": a builder by the plan line of the task running when it
 *  started (the planned pair, what it was passed), any other by its role file. Returns step => { tokens, model, helpers }. */
function stepsOf(dir, root, usage, events) {
  const plan = L.readJson(L.flowDir(dir) + '/plan.json', null);
  const planned = require('./flow-usage').planned;
  const ev = (events || []).filter((e) => Number.isFinite(Date.parse(e.t)));
  const taskAt = (t) => { let id = null; for (const e of ev) if (e.k === 'task' && Date.parse(e.t) <= t) id = e.id; return id; };
  const helpers = {};
  for (const e of ev) {
    if (e.k !== 'agent' || !e.phase) continue;
    const m = e.type === 'builder' ? planned(plan, taskAt(Date.parse(e.t))) : roleOf(root, e.type);
    const key = (e.type || 'unknown') + ' · ' + m.model + ' · ' + m.effort;
    const h = helpers[e.phase] = helpers[e.phase] || {};
    h[key] = (h[key] || 0) + 1;
  }
  return (p) => {
    const out = {};
    if (usage) for (const r of usage.rows) if (r.step === p) out[r.model] = (out[r.model] || 0) + r.output;
    const top = Object.entries(out).sort((a, b) => b[1] - a[1])[0];
    return { tokens: usage ? usage.byStep[p] || { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } : null, model: top && top[1] > 0 ? top[0] : 'unknown', helpers: helpers[p] || {} };
  };
}
/** The model an agent type runs on: the model: line of its .claude/agents/<type>.md, else "passed at spawn" (the builder). */
function modelOf(root, type) {
  const r = roleOf(root, type);
  return r.model !== 'unknown' ? r.model : r.found ? 'passed at spawn' : 'unknown';
}
/** The kit's version: its git sha when the kit is a git checkout here, and a short hash of the installed kit files (state.kitBase). */
function kitVersion(root, state) {
  const g = cp.spawnSync('git', ['rev-parse', '--short=12', 'HEAD'], { cwd: root, encoding: 'utf8' });
  const own = fs.existsSync(path.join(root, 'src', 'evals', 'gate.js')) && g.status === 0 ? g.stdout.trim() : null;
  return { sha: own, files: crypto.createHash('sha1').update(JSON.stringify(state.kitBase || {})).digest('hex').slice(0, 12) };
}
/** True when a failing test run was recorded for the task (task.redAt, set by flow-state.js red) before the first write to one of its code files (the guard's authors log). */
function redFirst(t, writes) {
  const re = (g) => new RegExp('^(?:.*/)?' + String(g).replace(/\\/g, '/').replace(/^\.\//, '').replace(/[.+^$(){}|[\]]/g, '\\$&').replace(/\*\*/g, '\u0000').replace(/\*/g, '[^/]*').replace(/\u0000/g, '.*') + '$');
  const pats = (t.files || []).map(re); const first = (writes || []).filter((w) => !L.isTestFile(w.file) && pats.some((p) => p.test(String(w.file).replace(/\\/g, '/')))).map((w) => Date.parse(w.at)).filter(Number.isFinite).sort((a, b) => a - b)[0];
  if (first === undefined) return null; // no recorded write to the task's files: nothing to compare, left out of the share
  return !!t.redAt && Date.parse(t.redAt) <= first;
}
/** The planner's estimate against the actual work time, per task and in all (minutes). Missing estimates are null, never 0. */
function estimateOf(state, s, writes) {
  const num = (x) => (typeof x === 'number' && Number.isFinite(x) && x > 0 ? x : null); const tasks = (state.tasks || []).map((t) => ({ id: t.id, estimateMin: num(t.estimate), actualMin: Math.round(((s.taskMs || {})[t.id] || 0) / 60000), redFirst: redFirst(t, writes) }));
  const sum = tasks.length && tasks.every((t) => t.estimateMin !== null) ? tasks.reduce((n, t) => n + t.estimateMin, 0) : null;
  return { totalMin: num(state.estimateTotal) || sum, actualMin: Math.round((s.workMs || 0) / 60000), tasks, missing: tasks.filter((t) => t.estimateMin === null).length };
}
/** The project's kind: flow.projectKind of its own agentio.config.json when it is one of KINDS, else read from its files; its main
 *  languages (top 3 by file count, from the fixed list LANGS) and its size in files. The kit's own .claude/ is not counted. */
const KINDS = ['game', 'web app', 'mobile app', 'tool', 'library', 'other'];
const LANGS = { js: 'JavaScript', mjs: 'JavaScript', cjs: 'JavaScript', jsx: 'JavaScript', ts: 'TypeScript', tsx: 'TypeScript', py: 'Python', rb: 'Ruby', go: 'Go', rs: 'Rust', java: 'Java', kt: 'Kotlin', swift: 'Swift', c: 'C', h: 'C', cpp: 'C++', cc: 'C++', hpp: 'C++', cs: 'C#', php: 'PHP', dart: 'Dart', lua: 'Lua', gd: 'GDScript', scala: 'Scala', ex: 'Elixir', exs: 'Elixir', sh: 'Shell', ps1: 'PowerShell', vue: 'Vue', svelte: 'Svelte', html: 'HTML', css: 'CSS', scss: 'CSS', sql: 'SQL' };
/** The project's files for its kind and size, inside a hook with a time limit: stops at SCAN_FILES files or SCAN_MS (so 2000 files read
 *  as "large"), and skips the folders that are never the project's own work (build output, packages, engine caches, a virtual
 *  environment) and the folders .gitignore names on a line of their own ("out/", "/cache/"). The kit's .claude/ is not counted. */
const SCAN_FILES = 2000; const SCAN_MS = 1500;
const HEAVY = ['node_modules', '.git', '.flow', 'dist', 'build', 'coverage', 'Library', 'venv', '.venv', 'target'];
function scanFiles(dir, opts) {
  const max = (opts && opts.max) || SCAN_FILES; const until = Date.now() + (opts && typeof opts.ms === 'number' ? opts.ms : SCAN_MS);
  const skip = new Set(HEAVY); let ignore = ''; try { ignore = fs.readFileSync(path.join(dir, '.gitignore'), 'utf8'); } catch (e) { /* no .gitignore */ }
  for (const l of ignore.split(/\r?\n/)) { const m = /^\/?([\w.-]+)\/$/.exec(l.trim()); if (m) skip.add(m[1]); }
  const out = []; const queue = ['']; // breadth first: the files nearest the root (project.godot, index.html) are in before any cap
  while (queue.length && out.length < max && Date.now() <= until) {
    const rel = queue.shift(); let entries = []; try { entries = fs.readdirSync(rel ? dir + '/' + rel : dir, { withFileTypes: true }); } catch (e) { continue; }
    for (const e of entries) {
      const r = rel ? rel + '/' + e.name : e.name;
      if (e.isDirectory()) { if (!skip.has(e.name) && r !== '.claude') queue.push(r); } else if (out.length < max) out.push(r);
    }
  }
  return out;
}
function projectOf(dir) {
  const files = scanFiles(dir); const has = (re) => files.some((f) => re.test(f));
  const cfg = L.readJson(dir + '/agentio.config.json', null); const set = cfg && cfg.flow && typeof cfg.flow.projectKind === 'string' ? cfg.flow.projectKind.trim().toLowerCase() : '';
  const pkg = L.readJson(dir + '/package.json', null) || {}; const deps = Object.keys(Object.assign({}, pkg.dependencies, pkg.devDependencies)); const dep = (re) => deps.some((d) => re.test(d));
  const kind = KINDS.includes(set) ? set
    : has(/(^|\/)project\.godot$|^ProjectSettings\/ProjectVersion\.txt$|\.uproject$/) || dep(/^(phaser|pixi\.js|kaboom|excalibur|@babylonjs\/core)$/) ? 'game'
    : has(/(^|\/)(pubspec\.yaml|AndroidManifest\.xml)$|\.xcodeproj\//) || dep(/^(react-native|expo|@capacitor\/core)$/) ? 'mobile app'
    : has(/^(public\/)?index\.html$/) || dep(/^(react|react-dom|vue|next|nuxt|svelte|@sveltejs\/kit|@angular\/core|vite|astro|solid-js)$/) ? 'web app'
    : pkg.bin || has(/^src\/main\.rs$|^cmd\/[^/]+\/main\.go$/) ? 'tool'
    : pkg.main || pkg.exports || has(/^(setup\.py|pyproject\.toml|src\/lib\.rs)$|\.gemspec$/) ? 'library' : 'other';
  const n = {}; for (const f of files) { const l = LANGS[((/\.([^./]+)$/.exec(f) || [])[1] || '').toLowerCase()]; if (l) n[l] = (n[l] || 0) + 1; }
  return { kind, kindFrom: KINDS.includes(set) ? 'config' : 'files', languages: Object.entries(n).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 3).map((x) => x[0]), files: files.length };
}
/** The texts to learn from, read from .flow/ each time the record is built: the one function for the final page and the copy.
 *  A missing file gives an empty list, never a guess; after "decision --none" there is no decision text. */
function texts(dir, state) {
  const fd = L.flowDir(dir); const md = (f) => { try { return fs.readFileSync(fd + '/' + f, 'utf8'); } catch (e) { return ''; } };
  const cap = (x) => String(x == null ? '' : x).replace(/\s+/g, ' ').trim().slice(0, LINE_MAX); const capped = (a) => [].concat(a || []).map(cap).filter(Boolean).slice(0, LINES_MAX);
  const items = (t) => t.split(/\r?\n/).filter((l) => /^\s*(?:[-*]|\d+[.)])\s+\S/.test(l)).map((l) => l.replace(/^\s*(?:[-*]|\d+[.)])\s+/, '')).filter((l) => !/^none:/i.test(l));
  const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
  const plan = obj(L.readJson(fd + '/plan.json', null)); const spec = obj(plan.spec); const d = state.decision && state.decision.none ? {} : obj(L.readJson(fd + '/decision.json', null));
  const im = obj(L.readJson(fd + '/explain.json', null)).improve; const changes = (/^## Changes[ \t]*$([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(md('PACE.md')) || [, ''])[1];
  const cf = T.summarize(T.read(dir), Date.now(), []).comfort; // the user's page marks (their words, by page) and the interview's unclear notes
  return { task: cap(state.task), plan: capped([spec.title || plan.title, spec.why, spec.how]), agreed: capped(spec.agreed),
    decision: capped([].concat(d.title, d.decisions, d.why ? 'Why: ' + d.why : [], [].concat(d.rejected || []).map((x) => 'Rejected: ' + x))),
    advice: capped(Array.isArray(im) ? im : []), lessons: capped(items(md('RETRO.md'))), pace: capped(items(changes)),
    marks: cf ? capped(T.PAGES.filter((p) => cf.words[p]).map((p) => p + ' page, ' + cf.pages[p].mark + ': ' + cf.words[p])) : [], unclear: cf ? capped(cf.unclear) : [] };
}
// ---- How each page felt to the user (comfort) and the setup the flow ran on (T9) ----
const PAGE_FILE = { questions: ['questions.json', 'questions'], plan: ['plan.json', 'tasks'], result: ['explain.json', 'changes'] };
/** A page's size from its own .flow/<kind>.json: its items (questions, tasks, changes) and the words of its texts. null: no page. */
function sizeOf(dir, page) {
  const [f, list] = PAGE_FILE[page]; const j = L.readJson(L.flowDir(dir) + '/' + f, null); if (!j || typeof j !== 'object' || Array.isArray(j)) return null;
  let words = 0; const walk = (x) => { if (typeof x === 'string') words += (x.match(/\S+/g) || []).length; else if (x && typeof x === 'object') for (const v of Object.values(x)) walk(v); };
  walk(j); return { items: Array.isArray(j[list]) ? j[list].length : 0, words };
}
/** The comfort part: per page the mark ("not marked" when none), its size, the wait at its stop (a hint: a break counts too), the
 *  changes asked there; the interview's rounds and how many unclear notes (their words are in texts). 'unknown': not counted. */
function comfortOf(dir, cf) {
  if (!cf) return 'unknown';
  return { pages: Object.fromEntries(T.PAGES.map((p) => [p, { mark: cf.pages[p].mark, size: sizeOf(dir, p), waitMs: cf.pages[p].waitMs, changes: cf.pages[p].changes }])), rounds: cf.rounds, unclear: cf.unclear.length };
}
const SYSTEMS = { win32: 'windows', darwin: 'mac', linux: 'linux' };
const CC_VERSION = /^\d{1,3}\.\d{1,3}\.\d{1,4}(?:-[\w.]{1,20})?$/;
/** The Claude Code version from the head of the flow's last main session file (its entries carry "version"); 'unknown' otherwise. */
function claudeVersion(dir) {
  const f = T.read(dir).filter((e) => e.k === 'file' && e.who === 'main' && typeof e.path === 'string').map((e) => e.path).pop(); if (!f) return 'unknown';
  let text = ''; try { const fd = fs.openSync(f, 'r'); try { const b = Buffer.alloc(262144); text = b.slice(0, fs.readSync(fd, b, 0, b.length, 0)).toString('utf8'); } finally { fs.closeSync(fd); } } catch (e) { return 'unknown'; }
  for (const l of text.split('\n')) { let j; try { j = JSON.parse(l); } catch (e) { continue; } if (j && typeof j.version === 'string' && CC_VERSION.test(j.version)) return j.version; }
  return 'unknown';
}
/** What the machine can tell: the system, the Claude Code version, the checks the project has (its commands). Never a guess. */
function setupOf(dir) {
  let cfg = {}; try { cfg = L.readConfig(dir) || {}; } catch (e) { cfg = {}; }
  return { system: SYSTEMS[process.platform] || 'unknown', claude: claudeVersion(dir), checks: ['test', 'typecheck', 'lint', 'e2e'].filter((k) => typeof cfg[k] === 'string' && cfg[k].trim()) };
}
// ---- What a flow gave against what it cost (value): per step what it caught and what it cost; caught before any code was written
// (the questions, the plan critic) apart from after (verify, the planted bug, review); the share of rework. A count with no source is
// 'unknown', never 0: an older record (no critic or planted-bug events, no session files, no git) reads unknown where it never counted.
// Later bugs are counted across the records when a copy is made (flow-report.js laterBugs), so the file names never leave.
const UNK = 'unknown'; const KIND_KEYS = ['input', 'output', 'cacheRead', 'cacheWrite'];
const kinds = (x) => Object.fromEntries(KIND_KEYS.map((k) => [k, x && typeof x[k] === 'number' ? x[k] : 0]));
const sumKinds = (x) => KIND_KEYS.reduce((n, k) => n + x[k], 0);
const share = (a, b) => (b > 0 ? Math.round(a / b * 100) / 100 : 0);
/** Caught problems by severity, critical first, never one total alone: the reviewers' and critics' own tags (high = critical,
 *  low = minor); the rest of total had no tag: unknown. */
function bySev(sev, total) {
  const c = (k) => (sev && typeof sev[k] === 'number' && sev[k] > 0 ? sev[k] : 0);
  const o = { critical: c('critical') + c('high'), medium: c('medium'), minor: c('low') };
  o.unknown = Math.max(0, (typeof total === 'number' ? total : 0) - o.critical - o.medium - o.minor); return o;
}
const untagged = (n) => ({ critical: 0, medium: 0, minor: 0, unknown: n });
/** Some steps' catches added up, with the steps that have no count (missing); unknown when none has one. */
function sumSev(parts) {
  const known = parts.filter(([, x]) => x !== UNK); if (!known.length) return UNK;
  const o = untagged(0); for (const [, x] of known) for (const k of Object.keys(o)) o[k] += x[k];
  return Object.assign(o, { missing: parts.filter(([, x]) => x === UNK).map(([n]) => n) });
}
/** The value block from a record's own fields and what only the build knows (x: critic, mutate, rework, agreed, change; each missing
 *  one is unknown). A planted bug that survived is a gap found (a test that catches nothing); a failed check is one caught, untagged. */
function valueOf(rec, x) {
  const o = x || {}; const u = rec.usage && typeof rec.usage === 'object' ? rec.usage : null; const ph = rec.phases || {};
  const cost = (step) => ({ tokens: u ? kinds((u.byStep || {})[step]) : UNK, workMs: (ph[step] && ph[step].workMs) || 0 });
  const review = rec.findings ? bySev(rec.findings.severity, rec.findings.total) : UNK;
  const plan = o.critic ? bySev(o.critic.sev, o.critic.findings) : UNK;
  const verify = Array.isArray(rec.runs) ? untagged(rec.runs.filter((r) => r && /^verify\b/.test(r.what) && !r.ok).length) : UNK;
  const mu = o.mutate || null; const mutate = mu ? untagged(mu.survived) : UNK;
  const red = ((rec.estimate && rec.estimate.tasks) || []).filter((t) => t && typeof t.redFirst === 'boolean'); const rw = o.rework || null;
  return {
    caught: { before: sumSev([['questions', UNK], ['plan', plan]]), after: sumSev([['verify', verify], ['mutate', mutate], ['review', review]]) },
    agreed: o.agreed || UNK, change: o.change || UNK,
    cost: { tokens: u ? kinds(u.total) : UNK, workMs: rec.workMs || 0, waitMs: rec.waitMs || 0 },
    steps: {
      questions: Object.assign({ caught: UNK }, cost('questions')), // answers that changed the task: no source yet
      plan: Object.assign({ rounds: o.critic ? o.critic.rounds : UNK, caught: plan }, cost('plan')),
      tests: Object.assign({ redFirst: red.filter((t) => t.redFirst).length, of: red.length }, cost('tests')),
      build: cost('build'),
      verify: Object.assign({ caught: verify }, cost('verify')),
      mutate: mu ? { runs: mu.runs, killed: mu.killed, survived: mu.survived, caught: mutate, ms: mu.ms } : UNK,
      review: Object.assign({ rounds: rec.reviews ? rec.reviews.rounds : UNK, caught: review }, cost('review')),
    },
    rework: rw ? { ms: rw.ms, share: share(rw.ms, rec.workMs || 0), tokens: rw.tokens || UNK, tokenShare: rw.tokens && u ? share(sumKinds(rw.tokens), sumKinds(kinds(u.total))) : UNK } : UNK,
  };
}
/** The value block of any record: its own, else read from its fields (an older record: unknown where it never counted). */
const value = (rec) => (rec && rec.value && typeof rec.value === 'object' ? rec.value : valueOf(rec || {}, {}));
/** The agreed lines proven, from the result page's acceptance list (.flow/explain.json); null before it exists. */
function agreedOf(dir) { const a = (L.readJson(L.flowDir(dir) + '/explain.json', null) || {}).acceptance; return Array.isArray(a) ? { proven: a.filter((x) => x && x.proven === true).length, of: a.length } : null; }
/** The size of the change since the flow opened (state.openedAt: its git HEAD then): files, lines added and removed, new test files.
 *  Only where the project uses git, else null. A new file git does not track yet counts whole; .flow/ and the stats records are the flow's own. */
function changeOf(dir, state) {
  if (!/^[0-9a-f]{40,64}$/.test(String(state.openedAt || ''))) return null;
  const g = (args) => cp.spawnSync('git', ['-c', 'core.quotepath=off'].concat(args), { cwd: dir, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, windowsHide: true });
  const own = (p) => p.startsWith('.flow/') || p.startsWith(relDir(dir) + '/');
  const ns = g(['diff', '--numstat', state.openedAt]); if (ns.status !== 0) return null;
  let files = 0; let added = 0; let removed = 0;
  for (const l of String(ns.stdout).split('\n')) { const m = /^(\d+|-)\t(\d+|-)\t(.+)$/.exec(l); if (!m || own(m[3])) continue; files += 1; added += m[1] === '-' ? 0 : +m[1]; removed += m[2] === '-' ? 0 : +m[2]; }
  const un = g(['ls-files', '--others', '--exclude-standard']); const fresh = un.status === 0 ? String(un.stdout).split('\n').filter((p) => p && !own(p)).slice(0, 2000) : [];
  for (const p of fresh) {
    files += 1; let b; try { b = fs.readFileSync(path.join(dir, p)); } catch (e) { continue; }
    if (b.length > 1048576 || b.includes(0)) continue; const t = b.toString('utf8'); added += t ? t.split('\n').length - (t.endsWith('\n') ? 1 : 0) : 0;
  }
  const na = g(['diff', '--name-only', '--diff-filter=A', state.openedAt]);
  return { files, added, removed, newTests: (na.status === 0 ? String(na.stdout).split('\n') : []).concat(fresh).filter((p) => p && !own(p) && L.isTestFile(p)).length };
}
module.exports = { relDir, roleOf, stepsOf, modelOf,kitVersion, redFirst, estimateOf, KINDS, projectOf, scanFiles, texts, comfortOf, setupOf, valueOf, value, agreedOf, changeOf };

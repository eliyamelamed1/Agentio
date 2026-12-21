'use strict';
// The shared half of the evals (evals/README.md): the cases and their checks, the checklist ids, what a reviewer of a class receives,
// the cost (names and descriptions of the installed skills and agents), a kit tree exported from git, and the score record with its compare. Offline, no dependencies, Node 18+.
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process'); const crypto = require('crypto');

const EVALS = __dirname; const KIT = path.resolve(__dirname, '..', '..');
const CLASSES = ['code', 'tests', 'plan', 'result', 'page'];
const LENS = { code: 'code', tests: 'code', plan: 'plan', result: 'research', page: 'page' }; // a case without a lens: its class's usual one
const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/;
// A checklist item's id: a bracketed kebab word with at least one hyphen, never a markdown link ("[text](url)").
const ID = /\[([a-z][a-z0-9]*(?:-[a-z0-9]+)+)\](?!\()/g;
const norm = (p) => String(p).replace(/\\/g, '/');
const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch (e) { return null; } };
const sha1 = (x) => crypto.createHash('sha1').update(x).digest('hex');
const tmp = (p) => norm(fs.mkdtempSync(path.join(os.tmpdir(), p)));

/** { meta, body } of a file with `---` frontmatter of `key: value` lines; "[a, b]" values become lists. */
function frontmatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(String(text || '')); const meta = {};
  if (!m) return { meta, body: String(text || '') };
  for (const l of m[1].split(/\r?\n/)) {
    const k = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(l); if (!k) continue;
    const v = k[2].trim(); meta[k[1]] = /^\[.*\]$/.test(v) ? v.slice(1, -1).split(',').map((x) => x.trim()).filter(Boolean) : v.replace(/^(["'])(.*)\1$/, '$2');
  }
  return { meta, body: String(text).slice(m[0].length) };
}
/** The checks of a rubric: lines "- [id] (weight) what a yes means". */
function rubric(text) { return Array.from(String(text || '').matchAll(/^- \[([a-z0-9-]+)\] \((\d+)\) (.+)$/gm), (m) => ({ id: m[1], weight: Number(m[2]), text: m[3].trim() })); }

// ---- cases ----
/** The folders cases come from: the kit's own (evals/cases), then a project's, named by its agentio.config.json "evals.casesDirs".
 *  A home (its config says "home": true) adds each of its projects' own casesDirs too, each relative to that project (decision 0017). */
function caseRoots(project) {
  const roots = [{ root: KIT, dir: path.join(EVALS, 'cases'), source: 'kit' }];
  const p = project ? path.resolve(project) : null;
  const cfgOf = (d) => { try { return JSON.parse(read(path.join(d, 'agentio.config.json')) || '{}') || {}; } catch (e) { return {}; } };
  const add = (d, cfg, source) => { const dirs = cfg.evals && Array.isArray(cfg.evals.casesDirs) ? cfg.evals.casesDirs : []; for (const x of dirs) if (typeof x === 'string' && x.trim()) roots.push({ root: d, dir: path.resolve(d, x), source }); };
  if (p) {
    const cfg = cfgOf(p); add(p, cfg, 'project');
  }
  return roots;
}
const list = (d, re) => { try { return fs.readdirSync(d).filter((f) => re.test(f)).sort(); } catch (e) { return []; } };
/** Every case of every root: { mechanics, review, full, problems: [{ file, why }] }. One id names one case across all kinds. */
function loadCases(project) {
  const out = { mechanics: [], review: [], full: [], problems: [] }; const seen = {};
  const claim = (c) => { if (seen[c.id]) { out.problems.push({ file: c.file, why: 'id ' + c.id + ' is already used by ' + seen[c.id] }); return false; } seen[c.id] = c.file; return true; };
  for (const r of caseRoots(project)) {
    const rel = (f) => norm(path.relative(r.root, f));
    for (const f of list(path.join(r.dir, 'mechanics'), /\.json$/)) {
      const file = path.join(r.dir, 'mechanics', f); let c = null;
      try { c = JSON.parse(read(file)); } catch (e) { out.problems.push({ file: rel(file), why: 'not valid JSON (' + e.message + ')' }); continue; }
      const why = []; if (!c || !KEBAB.test(c.id || '')) why.push('id must be kebab-case'); if (!c || !Array.isArray(c.steps) || !c.steps.length) why.push('steps must be a non-empty list');
      if (why.length) { out.problems.push({ file: rel(file), why: why.join('; ') }); continue; }
      const one = Object.assign({}, c, { file: rel(file), source: r.source }); if (claim(one)) out.mechanics.push(one);
    }
    for (const f of list(path.join(r.dir, 'review'), /\.md$/)) {
      const file = path.join(r.dir, 'review', f); const text = read(file); const { meta, body } = frontmatter(text);
      const caught = Array.isArray(meta.caught_by) ? meta.caught_by : []; const why = [];
      if (!KEBAB.test(meta.id || '')) why.push('id must be kebab-case');
      if (!CLASSES.includes(meta.class)) why.push('class must be one of ' + CLASSES.join(', '));
      if (!caught.length) why.push('caught_by must name at least one id');
      if (why.length) { out.problems.push({ file: rel(file), why: why.join('; ') }); continue; }
      const title = (/^# (.+)$/m.exec(body) || [, meta.id])[1].trim();
      const one = { id: meta.id, class: meta.class, lens: meta.lens || LENS[meta.class], caught_by: caught, title, file: rel(file), source: r.source };
      if (claim(one)) out.review.push(one);
    }
    for (const d of list(path.join(r.dir, 'full'), /^[a-z0-9-]+$/)) {
      const dir = path.join(r.dir, 'full', d); let c = null;
      try { c = JSON.parse(read(path.join(dir, 'case.json'))); } catch (e) { out.problems.push({ file: rel(dir), why: 'case.json is missing or not valid JSON' }); continue; }
      const why = []; if (!c || c.id !== d) why.push('case.json id must be the folder name');
      const checks = rubric(read(path.join(dir, 'rubric.md')));
      if (c && !c.mechanical) {
        if (!read(path.join(dir, 'task.md'))) why.push('task.md is missing');
        if (checks.length < 3 || checks.length > 6) why.push('rubric.md needs 3 to 6 checks ("- [id] (weight) text"), has ' + checks.length);
        if (!fs.existsSync(path.join(dir, 'project'))) why.push('project/ is missing');
        if (!['code', 'tests', 'plan', 'result', 'page', 'build'].includes(c.class)) why.push('class must be code, tests, plan, result, page or build');
      }
      if (why.length) { out.problems.push({ file: rel(dir), why: why.join('; ') }); continue; }
      const one = Object.assign({}, c, { dir: norm(dir), file: rel(dir), source: r.source, rubric: checks }); if (claim(one)) out.full.push(one);
    }
  }
  return out;
}

// ---- what a reviewer receives ----
/** The kit's agent roles in a .claude folder: [{ name, file, text, reviews, writes }]. */
function roles(claude) {
  return list(path.join(claude, 'agents'), /\.md$/).map((f) => {
    const text = read(path.join(claude, 'agents', f)); const { meta } = frontmatter(text);
    const l = (v) => (Array.isArray(v) ? v : v ? [v] : []);
    return { name: meta.name || f.replace(/\.md$/, ''), file: path.join(claude, 'agents', f), text, reviews: l(meta.reviews), writes: l(meta.writes) };
  });
}
/** The "## " sections of a file: [{ heading, name (without its parenthesis), text }]. */
function sections(text) {
  return String(text || '').split(/^(?=## )/m).filter((s) => /^## /.test(s)).map((s) => { const heading = /^## (.+)$/m.exec(s)[1].trim(); return { heading, name: heading.replace(/\s*\(.*\)\s*$/, ''), text: s }; });
}
/** Everything a reviewer of a class receives, derived from the installed kit and not from a hand list: the role(s) whose `reviews:`
 *  names the class, every installed skill the role file names in backticks (its guides), and the review.md prompt sections that
 *  name the role. When one of those prompts is headed by the lens ("Security review" for lens security), only that prompt counts.
 *  A role names writes instead of reviews (mode 'writes'): the builder of a build case. Returns { roles, files: [{ label, text }] }. */
function bundle(claude, cls, lens, mode) {
  const label = (f) => '.claude/' + norm(path.relative(claude, f));
  const who = roles(claude).filter((r) => (mode === 'writes' ? r.writes : r.reviews).includes(cls));
  const files = []; const seen = new Set(); const add = (lab, text) => { if (!seen.has(lab)) { seen.add(lab); files.push({ label: lab, text }); } };
  const reviewMd = path.join(claude, 'skills', 'flow', 'review.md'); const secs = sections(read(reviewMd));
  for (const r of who) {
    add(label(r.file), r.text);
    for (const m of r.text.matchAll(/`([a-z0-9]+(?:-[a-z0-9]+)*)`/g)) { const f = path.join(claude, 'skills', m[1], 'SKILL.md'); if (m[1] !== 'flow' && fs.existsSync(f)) add(label(f), read(f)); }
    const mine = secs.filter((s) => s.text.includes('role `' + r.name + '`'));
    const lensed = mine.filter((s) => s.name.split(/\s+/)[0].toLowerCase() === String(lens || '').toLowerCase());
    for (const s of (lensed.length ? lensed : mine)) add(label(reviewMd) + '#' + s.name, s.text);
  }
  return { roles: who.map((r) => r.name), files };
}
/** A text without its code spans and fences: an id in backticks (`[sec-input]` as an example) is not a checklist item. */
const noCode = (text) => String(text || '').replace(/```[\s\S]*?```/g, (m) => m.replace(/[^\n]/g, ' ')).replace(/`[^`\n]*`/g, (m) => ' '.repeat(m.length));
const idsIn = (text) => new Set(Array.from(noCode(text).matchAll(ID), (m) => m[1]));
const MIN_WORDS = 4; // an id's own words: a tag left on a gutted line ("- edges [code-edge]") is not a checklist item
/** Each id tag of a checklist file with its own words: [{ id, line, words, clause, hash }]. The clause is the text of the item (a list
 *  item, a table row or a paragraph, wrapped lines joined) from the previous tag, or the item's start, up to the tag. Its hash (12 hex)
 *  goes in the baseline, so a reworded line that covers a case is named. */
function idItems(text) {
  const lines = noCode(text).split(/\r?\n/); const out = []; let item = [];
  const flush = () => {
    const joined = item.map((x) => x.text).join(' '); const at = []; let pos = 0;
    for (const x of item) { at.push({ from: pos, line: x.line }); pos += x.text.length + 1; }
    let prev = 0;
    for (const m of joined.matchAll(ID)) {
      const clause = joined.slice(prev, m.index).replace(/\[[a-z][a-z0-9]*(?:-[a-z0-9]+)+\]/g, ' ').replace(/\s+/g, ' ').trim(); prev = m.index + m[0].length;
      const line = at.filter((a) => a.from <= m.index).pop().line;
      const words = (clause.match(/[A-Za-z0-9][A-Za-z0-9'’.-]*/g) || []).length;
      out.push({ id: m[1], line, words, clause, hash: sha1(clause.toLowerCase()).slice(0, 12) });
    }
    item = [];
  };
  lines.forEach((raw, i) => {
    const l = raw.replace(/^(\s*>\s?)+/, '').trimEnd();
    if (!l.trim()) { flush(); return; }
    if (/^\s*([-*+]|\d+\.)\s/.test(l) || /^\s*\|/.test(l) || /^#/.test(l)) flush();
    item.push({ text: l.replace(/^\s*([-*+]|\d+\.)\s+/, '').trim(), line: i + 1 });
  });
  flush(); return out;
}
/** Per review case: covered when every caught_by id is in a file its reviewer receives. */
function coverage(claude, cases) {
  const out = []; const byClass = {}; for (const c of CLASSES) byClass[c] = { covered: 0, total: 0 };
  for (const c of cases) {
    const b = bundle(claude, c.class, c.lens); const have = new Set(); for (const f of b.files) for (const id of idsIn(f.text)) have.add(id);
    const missing = c.caught_by.filter((id) => !have.has(id));
    out.push({ id: c.id, class: c.class, lens: c.lens, caught_by: c.caught_by, covered: !missing.length && b.roles.length > 0, missing, roles: b.roles, files: b.files.map((f) => f.label), source: c.source, file: c.file });
    byClass[c.class].total++; if (!missing.length && b.roles.length) byClass[c.class].covered++;
  }
  return { cases: out, byClass, covered: out.filter((c) => c.covered).length, total: out.length };
}
/** The files whose checklist ids count: every agent role, every guide's SKILL.md, and the flow's review.md. The kit's own skills
 *  (flow, factory, weekly-check, evals) are not checklists: their "[weekly-check]"-style rule prefixes are not ids. */
const OWN_SKILLS = ['flow', 'flow-chat', 'factory', 'weekly-check', 'evals'];
function checklistFiles(claude) {
  const fl = list(path.join(claude, 'agents'), /\.md$/).map((f) => path.join(claude, 'agents', f));
  for (const d of list(path.join(claude, 'skills'), /^[a-z0-9-]+$/)) { const f = path.join(claude, 'skills', d, 'SKILL.md'); if (!OWN_SKILLS.includes(d) && fs.existsSync(f)) fl.push(f); }
  return fl.concat([path.join(claude, 'skills', 'flow', 'review.md')]);
}
/** The ids "uncovered by design": "- `id` — why" lines of evals/UNCOVERED.md. */
const uncoveredIds = () => Array.from((read(path.join(EVALS, 'UNCOVERED.md')) || '').matchAll(/^- `([a-z0-9-]+)`/gm), (m) => m[1]);
/** Every caught_by id must exist in a checklist; every checklist id must be used by a case or listed in UNCOVERED.md; an id is defined
 *  once (one line to delete, one score to drop); its line carries at least MIN_WORDS words of its own. lines: { id: hash of its line }. */
function idAudit(claude, cases) {
  const defined = new Map();
  for (const f of checklistFiles(claude)) for (const x of idItems(read(f))) { if (!defined.has(x.id)) defined.set(x.id, []); defined.get(x.id).push(Object.assign({ at: '.claude/' + norm(path.relative(claude, f)) + ':' + x.line }, x)); }
  const used = new Set(cases.flatMap((c) => c.caught_by)); const listed = new Set(uncoveredIds());
  const ids = Array.from(defined.keys()).sort();
  return { defined: defined.size, used: Array.from(used).filter((id) => defined.has(id)).length, listed: listed.size,
    unresolved: cases.flatMap((c) => c.caught_by.filter((id) => !defined.has(id)).map((id) => ({ case: c.id, id }))),
    unused: ids.filter((id) => !used.has(id) && !listed.has(id)),
    dups: ids.filter((id) => defined.get(id).length > 1).map((id) => ({ id, at: defined.get(id).map((x) => x.at) })),
    short: ids.flatMap((id) => defined.get(id).filter((x) => x.words < MIN_WORDS).map((x) => ({ id, at: x.at, clause: x.clause }))),
    lines: Object.fromEntries(ids.map((id) => [id, defined.get(id)[0].hash])) };
}

// ---- the kit tree ----
const git = (dir, args, input) => cp.spawnSync('git', args, { cwd: dir, encoding: input === undefined ? 'utf8' : 'buffer', input, maxBuffer: 512 * 1024 * 1024 });
/** The commit a ref names in dir (or null). */
function shaOf(dir, ref) { const r = git(dir, ['rev-parse', '--verify', '--quiet', (ref || 'HEAD') + '^{commit}']); return r.status === 0 ? r.stdout.trim() : null; }
/** Copies a kit into dest: the files of a git ref (git ls-tree + one cat-file --batch: no tar, no worktree left behind), or with ref
 *  null the working tree as git sees it (tracked and new files, nothing .gitignore ignores). A folder that is not a git repo is copied
 *  whole except .git, node_modules, .flow and projects/<name>. Returns the number of files. */
function exportTree(src, ref, dest) {
  fs.mkdirSync(dest, { recursive: true }); let n = 0;
  const put = (rel, bytes, mode) => { const f = path.join(dest, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, bytes); if (mode === '100755') fs.chmodSync(f, 0o755); n++; };
  if (ref) {
    const ls = git(src, ['ls-tree', '-r', '-z', ref]); if (ls.status !== 0) throw new Error('git ls-tree ' + ref + ': ' + ls.stderr.trim());
    const items = ls.stdout.split('\0').filter(Boolean).map((l) => { const [meta, p] = l.split('\t'); const [mode, type, obj] = meta.split(' '); return { mode, type, obj, p }; }).filter((x) => x.type === 'blob');
    const out = git(src, ['cat-file', '--batch'], Buffer.from(items.map((x) => x.obj).join('\n') + '\n')).stdout; let at = 0;
    for (const x of items) {
      const nl = out.indexOf(10, at); const head = out.slice(at, nl).toString().split(' '); const size = Number(head[2]);
      put(x.p, out.slice(nl + 1, nl + 1 + size), x.mode); at = nl + 1 + size + 1;
    }
    return n;
  }
  const r = fs.existsSync(path.join(src, '.git')) ? git(src, ['ls-files', '-co', '--exclude-standard', '-z']) : { status: 1 }; // a repo's own root only
  if (r.status === 0) { for (const rel of r.stdout.split('\0').filter(Boolean)) { const f = path.join(src, rel); if (fs.existsSync(f) && fs.statSync(f).isFile()) put(rel, fs.readFileSync(f)); } return n; }
  (function walk(rel) {
    for (const e of fs.readdirSync(path.join(src, rel), { withFileTypes: true })) {
      const r2 = rel ? rel + '/' + e.name : e.name;
      if (['.git', 'node_modules', '.flow'].includes(e.name) || /^projects\/[^/]+$/.test(r2) && e.name !== '.gitkeep') continue;
      if (e.isDirectory()) walk(r2); else put(r2, fs.readFileSync(path.join(src, r2)));
    }
  })('');
  return n;
}
/** The files of a kit's sources: git's view of a repo's root (tracked and new, not ignored), else every file but .git, node_modules,
 *  .flow, projects/<name> and evals/results; never .claude/ (that is an install, not a source). Relative paths, sorted. */
function sourceFiles(kit) {
  const skip = (r) => /^\.claude\//.test(r) || /^src\/evals\/results\//.test(r) || /^projects\/[^/]+\//.test(r);
  const r = fs.existsSync(path.join(kit, '.git')) ? git(kit, ['ls-files', '-co', '--exclude-standard', '-z']) : { status: 1 };
  if (r.status === 0) return r.stdout.split('\0').filter(Boolean).map(norm).filter((x) => !skip(x) && fs.existsSync(path.join(kit, x)) && fs.statSync(path.join(kit, x)).isFile()).sort();
  const out = [];
  (function walk(rel) { for (const e of fs.readdirSync(path.join(kit, rel), { withFileTypes: true })) { const x = rel ? rel + '/' + e.name : e.name; if (['.git', 'node_modules', '.flow'].includes(e.name) || skip(x + (e.isDirectory() ? '/' : ''))) continue; if (e.isDirectory()) walk(x); else if (e.isFile()) out.push(x); } })('');
  return out.sort();
}
/** What the sources of a kit install: a fresh repo install of them (a throwaway HOME) into a folder cached by the hash of the sources, so a
 *  stale .claude/ in the kit never decides a score. The kit's own agentio.config.json goes with it (its budgets). Returns that folder. */
function installedFromSources(kit, home) {
  const h = crypto.createHash('sha1'); for (const f of sourceFiles(kit)) h.update(f + '\0' + sha1(fs.readFileSync(path.join(kit, f))) + '\n');
  const dir = path.join(os.tmpdir(), 'agentio-evals-install', h.digest('hex').slice(0, 20));
  if (fs.existsSync(path.join(dir, '.claude', 'core', 'hook.js'))) return norm(dir);
  const t = tmp('evalsinstall-'); const hm = home || tmp('evalsinstallhome-');
  const env = Object.assign({}, process.env, { HOME: hm, USERPROFILE: hm }); delete env.CLAUDE_PROJECT_DIR; delete env.FLOW_HOOK;
  const r = cp.spawnSync(process.execPath, [path.join(kit, 'install.js'), t], { encoding: 'utf8', env });
  if (r.status !== 0) throw new Error('could not install the sources of ' + kit + ': ' + (r.stderr || r.stdout).slice(0, 400));
  if (fs.existsSync(path.join(kit, 'agentio.config.json'))) fs.copyFileSync(path.join(kit, 'agentio.config.json'), path.join(t, 'agentio.config.json'));
  fs.mkdirSync(path.dirname(dir), { recursive: true });
  try { fs.renameSync(t, dir); } catch (e) { fs.rmSync(t, { recursive: true, force: true }); } // another run cached it first
  return norm(dir);
}
/** A hash of every file under dir (path and content): the cache key of a Level 1 run on that tree. */
function treeKey(dir) {
  const h = crypto.createHash('sha1');
  (function walk(rel) {
    for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const r = rel ? rel + '/' + e.name : e.name; if (e.name === '.git') continue;
      if (e.isDirectory()) walk(r); else h.update(r + '\0' + sha1(fs.readFileSync(path.join(dir, r))) + '\n');
    }
  })('');
  return h.digest('hex');
}

// ---- cost ----
/** What loads on every turn for an installed kit: the name and description of every skill and agent (always loaded), and per turn the
 *  one phase line the hook adds (core/state.js line). Budgets: agentio.config.json contextBudget of the kit. */
function cost(kitRoot, target) {
  const dir = path.join(target || kitRoot, '.claude'); const nd = (f) => { const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(read(f) || ''); return m ? m[1].split(/\r?\n/).filter((l) => /^(name|description):/.test(l)).join('\n').length : 0; }; // as install.js --check counts
  let skills = 0; for (const d of list(path.join(dir, 'skills'), /^[a-z0-9-]+$/)) skills += nd(path.join(dir, 'skills', d, 'SKILL.md'));
  let agents = 0; for (const f of list(path.join(dir, 'agents'), /\.md$/)) agents += nd(path.join(dir, 'agents', f));
  let perTurn = 0; try { perTurn = (require(path.join(dir, 'core', 'state.js')).line({ task: 'x'.repeat(200), phase: 'interview', approved: false, tier: 2 }) || '').length + 1; } catch (e) { perTurn = 0; }
  let b = {}; try { b = JSON.parse(read(path.join(kitRoot, 'agentio.config.json')) || '{}').contextBudget || {}; } catch (e) { b = {}; }
  const budget = { alwaysLoaded: b.alwaysLoadedTotalChars || 0, perTurn: b.perTurnChars || 0 }; const total = skills + agents; const over = [];
  if (budget.alwaysLoaded && total > budget.alwaysLoaded) over.push('always-loaded ' + total + ' > ' + budget.alwaysLoaded + ' (contextBudget.alwaysLoadedTotalChars)');
  if (budget.perTurn && perTurn > budget.perTurn) over.push('per turn ' + perTurn + ' > ' + budget.perTurn + ' (contextBudget.perTurnChars)');
  return { alwaysLoaded: total, perTurn, skills, agents, budget, over };
}

// ---- the score record ----
const RANK = { pass: 1, covered: 1, fail: 0, missed: 0 };
/** What a run scored, in the shape of evals/baseline.json; idLines: a short hash of each checklist id's line. */
function scores(result) {
  const cases = {};
  for (const c of result.mechanics.cases) cases[c.id] = c.pass ? 'pass' : 'fail';
  for (const c of result.coverage.cases) cases[c.id] = c.covered ? 'covered' : 'missed';
  return { mechanics: { pass: result.mechanics.pass, total: result.mechanics.total }, coverage: { covered: result.coverage.covered, total: result.coverage.total, byClass: result.coverage.byClass },
    cases: Object.fromEntries(Object.entries(cases).sort(([a], [b]) => (a < b ? -1 : 1))), idLines: (result.ids && result.ids.lines) || {}, cost: { alwaysLoaded: result.cost.alwaysLoaded, perTurn: result.cost.perTurn } };
}
/** Per case better / same / worse against a baseline (pass and covered beat fail and missed); new: not in the baseline (newMissed: a new
 *  case that fails or is missed); gone: in the baseline, not now. changed: the review cases (reviewCases: [{ id, caught_by }]) whose
 *  covering lines changed wording since the baseline's hashes, sorted. */
function compare(base, now, reviewCases) {
  const out = { better: [], same: [], worse: [], new: [], gone: [], changed: [] }; const b = (base && base.cases) || {};
  for (const [id, to] of Object.entries(now.cases)) {
    if (!(id in b)) { out.new.push({ id, to }); continue; }
    const d = RANK[to] - RANK[b[id]]; (d > 0 ? out.better : d < 0 ? out.worse : out.same).push({ id, from: b[id], to });
  }
  for (const id of Object.keys(b)) if (!(id in now.cases)) out.gone.push({ id, from: b[id] });
  out.newMissed = out.new.filter((x) => RANK[x.to] === 0);
  const bl = (base && base.idLines) || null; const nl = now.idLines || {};
  if (bl) for (const c of reviewCases || []) if (c.caught_by.some((id) => id in bl && id in nl && bl[id] !== nl[id])) out.changed.push(c.id);
  out.changed.sort();
  out.cost = { from: (base && base.cost) || {}, to: now.cost };
  return out;
}
/** The open task in a kit (.agentio/state.json, the new core); null when none. */
function openFlow(kitRoot) { return fs.existsSync(path.join(kitRoot, '.agentio', 'state.json')) ? kitRoot : null; }

/** What `node src/evals/check.js --compare` reads (it is built on this file; scripts/guide.js shows it as the form check of these paths). */
const CHECKED = { cmd: 'node src/evals/check.js --compare', reads: ['src/evals/cases', 'src/evals/baseline.json', 'src/guides'] };
module.exports = { CHECKED, EVALS, KIT, CLASSES, LENS, ID, MIN_WORDS, norm, read, sha1, tmp, frontmatter, rubric, caseRoots, loadCases, roles, sections, bundle, noCode, idsIn, idItems, coverage, checklistFiles, uncoveredIds, idAudit, git, shaOf, exportTree, sourceFiles, installedFromSources, treeKey, cost, RANK, scores, compare, openFlow };

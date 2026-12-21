#!/usr/bin/env node
'use strict';
// The retro gate: a retro rule that makes things worse does not stay (evals/README.md, docs/decisions/0013).
//   node src/evals/gate.js --since <ref> [--base <snapshot.json>] [--flow <.agentio dir>] [--project <dir>]
//   node src/evals/gate.js --snapshot <file>      the skill text as it is now (the engine takes it when a flow enters retro)
// Runs Level 1 (evals/check.js) on the kit before the change and after it. Before: the tree with the changed skill files at their
// earlier text (the snapshot's, else the ref's); that run is cached out of the repo (~/.claude/agentio-state/evals-cache/). After: the
// tree as it is. Level 1 scores what the SOURCES install (evals/check.js installs them afresh), so an edit of workflow/skills/flow/review.md
// counts even while .claude/ is stale. If any case got worse, or the cost went over budget, it names the cases, restores ONLY the skill files that changed
// (to the snapshot's text, else the ref's), keeps the rejected text in <flow>/rejected-rule.md, and exits 1. Otherwise it exits 0.
// Skill text: the .md files of the skills, roles and guides (.claude/skills, .claude/agents, workflow/skills, guides, team/roles,
// factory, evals/SKILL.md). Never anything else: not code, not the cases, not the docs.
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const E = require('./lib');

const argv = process.argv.slice(2);
const opt = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
const DIR = E.norm(process.cwd());
const SKILL_TEXT = (rel) => /\.md$/.test(rel) && /^(\.claude\/skills\/|\.claude\/agents\/|src\/workflow\/skills\/|src\/guides\/|src\/team\/roles\/|src\/factory\/|src\/evals\/SKILL\.md$)/.test(rel);
const say = (s) => process.stdout.write(s + '\n');
const fail = (s) => { process.stderr.write('[evals-gate] ' + s + '\n'); process.exit(2); };

/** The skill text files of the working tree (tracked and new, not ignored). */
function skillFiles() {
  const r = E.git(DIR, ['ls-files', '-co', '--exclude-standard', '-z']); if (r.status !== 0) fail('not a git repo: ' + DIR);
  return r.stdout.split('\0').filter(Boolean).filter(SKILL_TEXT).filter((f) => fs.existsSync(path.join(DIR, f)));
}
const now = (rel) => E.read(path.join(DIR, rel));

if (opt('--snapshot')) {
  const files = {}; for (const f of skillFiles()) files[f] = now(f);
  fs.mkdirSync(path.dirname(path.resolve(opt('--snapshot'))), { recursive: true });
  fs.writeFileSync(path.resolve(opt('--snapshot')), JSON.stringify({ at: new Date().toISOString(), dir: DIR, files }));
  say('[evals-gate] Snapshot of ' + Object.keys(files).length + ' skill files.'); process.exit(0);
}
const REF = opt('--since'); if (!REF) fail('give --since <ref> (or --snapshot <file>).');
if (!E.shaOf(DIR, REF)) fail('unknown ref ' + REF + ' in ' + DIR);
const BASE = opt('--base') ? JSON.parse(fs.readFileSync(path.resolve(opt('--base')), 'utf8')) : null;
const FLOW = path.resolve(opt('--flow') || path.join(DIR, '.agentio'));
const atRef = (rel) => { const r = E.git(DIR, ['show', REF + ':' + rel]); return r.status === 0 ? r.stdout : null; };
const refFiles = () => { const r = E.git(DIR, ['ls-tree', '-r', '--name-only', '-z', REF]); return r.stdout.split('\0').filter(Boolean).filter(SKILL_TEXT); };
// The earlier text of every candidate file (null: the file did not exist then), and the set this change touched.
const candidates = Array.from(new Set(skillFiles().concat(BASE ? Object.keys(BASE.files) : refFiles()))).sort();
const before = {}; for (const f of candidates) before[f] = BASE ? (f in BASE.files ? BASE.files[f] : null) : atRef(f);
const eol = (x) => (x === null ? null : String(x).replace(/\r\n/g, '\n')); // git may check text out with CRLF (Windows)
const changed = candidates.filter((f) => eol(before[f]) !== eol(now(f)));
const since = BASE ? 'in this retro' : 'since ' + REF;
if (!changed.length) { say('[evals-gate] No skill text changed ' + since + ': nothing to check.'); process.exit(0); }

// The two trees: the kit as it is, and the same with the changed files at their earlier text.
const after = E.tmp('evalsgate-after-'); E.exportTree(DIR, null, after);
const prior = E.tmp('evalsgate-before-'); E.exportTree(after, null, prior); // not a repo: a plain copy
for (const f of changed) { const p = path.join(prior, f); if (before[f] === null) fs.rmSync(p, { force: true }); else { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, before[f]); } }
/** Level 1 on a tree, with this repo's cases (and the project's, if given); a throwaway HOME. */
function level1(tree) {
  const args = [path.join(E.EVALS, 'check.js'), '--kit', tree, '--json', '--no-record'].concat(opt('--project') ? ['--project', path.resolve(opt('--project'))] : []);
  const h = E.tmp('evalsgate-home-'); const env = Object.assign({}, process.env, { HOME: h, USERPROFILE: h }); delete env.CLAUDE_PROJECT_DIR; delete env.FLOW_HOOK;
  const r = cp.spawnSync(process.execPath, args, { encoding: 'utf8', env, maxBuffer: 64 * 1024 * 1024, timeout: 600000 });
  try { return JSON.parse(r.stdout); } catch (e) { fail('Level 1 could not run on ' + tree + ': ' + (r.stderr || r.stdout).slice(0, 400)); }
}
const cacheDir = path.join(os.homedir(), '.claude', 'agentio-state', 'evals-cache');
const key = E.sha1(E.treeKey(prior) + '\n' + E.treeKey(E.EVALS) + '\n' + (opt('--project') || ''));
const cacheFile = path.join(cacheDir, key + '.json');
let old = null; let how = 'ran';
try { old = JSON.parse(fs.readFileSync(cacheFile, 'utf8')); how = 'cached'; } catch (e) { old = level1(prior); fs.mkdirSync(cacheDir, { recursive: true }); fs.writeFileSync(cacheFile, JSON.stringify(old)); }
const neu = level1(after);
for (const d of [after, prior]) fs.rmSync(d, { recursive: true, force: true });

const cmp = E.compare(E.scores(old), E.scores(neu), neu.coverage.cases);
const over = neu.cost.over || [];
// Reworded lines that cover a case are allowed (the score did not drop), but named: a model may read the new wording differently.
const reworded = cmp.changed.length ? 'Changed wording (allowed) of lines that cover: ' + cmp.changed.join(', ') + '; re-run Level 2 for them before a release.' : null;
if (!cmp.worse.length && !over.length) {
  say('[evals-gate] Kept: no case is worse and the cost is within budget (' + Object.keys(E.scores(neu).cases).length + ' cases).');
  if (cmp.better.length) say('Better: ' + cmp.better.map((x) => x.id + ' (' + x.from + ' → ' + x.to + ')').join(', ') + '.');
  if (reworded) say(reworded);
  say('before: ' + how + ' · changed: ' + changed.join(', ')); process.exit(0);
}
// A regression: put back what this change wrote, keep the rejected text.
const why = [];
if (cmp.worse.length) why.push('made ' + cmp.worse.length + ' case' + (cmp.worse.length > 1 ? 's' : '') + ' worse: ' + cmp.worse.map((x) => x.id + ' (' + x.from + ' → ' + x.to + ')').join(', '));
if (over.length) why.push('pushed the cost over budget: ' + over.join('; '));
const lines = (t) => String(t || '').split(/\r?\n/).filter((l) => l.trim());
const rejected = ['# Rejected retro rule, ' + new Date().toISOString(), '', 'The evals gate rolled it back: it ' + why.join('; and it ') + '.', ''];
for (const f of changed) {
  const a = lines(before[f]); const b = lines(now(f)); const left = a.slice();
  const added = b.filter((l) => { const i = left.indexOf(l); if (i >= 0) { left.splice(i, 1); return false; } return true; });
  rejected.push('## ' + f, ''); for (const l of left) rejected.push('- removed: ' + l); for (const l of added) rejected.push('+ added: ' + l); rejected.push('');
  const p = path.join(DIR, f); if (before[f] === null) fs.rmSync(p, { force: true }); else fs.writeFileSync(p, before[f]);
}
fs.mkdirSync(FLOW, { recursive: true }); const rf = path.join(FLOW, 'rejected-rule.md');
fs.appendFileSync(rf, (fs.existsSync(rf) ? '\n' : '') + rejected.join('\n'));
say('[evals-gate] A retro rule ' + why.join('; and it ') + '.');
say('Rolled back to the text ' + (BASE ? 'before this retro' : 'at ' + REF) + ': ' + changed.join(', ') + '. The rejected text is in ' + E.norm(path.relative(DIR, rf)) + '.');
say('before: ' + how);
process.exit(1);

#!/usr/bin/env node
'use strict';
// evals Level 1: cheap, deterministic, on every change, no model (evals/README.md).
//   node src/evals/check.js [--kit <dir>] [--project <dir>] [--json] [--compare] [--update-baseline] [--no-record]
// --kit       the kit tree to evaluate (default: the one this file is in); mechanics install it, coverage reads what its reviewers get
// --project   also run that project's own cases (its agentio.config.json "evals": { "casesDirs": [...] })
// --compare   per case better / same / worse against evals/baseline.json; a worse case fails the run
// --update-baseline   rewrite evals/baseline.json (a protected kit file: only with no flow open)
// --no-record do not write evals/results/<date>-<sha>.json
// Exit 1 when a mechanics case fails, a case file is bad, a checklist id does not resolve, is defined twice or sits on a line with fewer
// than 4 words of its own, the cost is over budget, or (--compare) a case got worse, a new case is missed, or a baseline case is gone.
// The reviewers' files and the cost come from a fresh install of the kit's SOURCES (cached by their hash), never from its .claude/. Coverage means "the reviewer is told to look for it", not "the model caught it": Level 2 (evals/run.js) measures that.
const fs = require('fs'); const path = require('path'); const os = require('os');
const E = require('./lib');

const argv = process.argv.slice(2);
const opt = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
const has = (k) => argv.includes(k);
const KIT = path.resolve(opt('--kit') || E.KIT); const PROJECT = opt('--project') ? path.resolve(opt('--project')) : null;
const BASELINE = path.join(E.EVALS, 'baseline.json'); const rel = (f) => E.norm(path.relative(E.KIT, f));
const die = (msg) => { process.stderr.write('[evals] ' + msg + '\n'); process.exit(1); };

// Read with the real home, before the mechanics point HOME at a throwaway folder: is a flow open in the kit this baseline belongs to?
if (has('--update-baseline')) { const open = E.openFlow(E.KIT); if (open) die('The baseline is a protected kit file: --update-baseline runs only with no flow open (open in ' + E.norm(open) + '). Close the flow, then run it again.'); }

const M = require('./mechanics'); // from here on HOME is a throwaway folder

const cases = E.loadCases(PROJECT);
// Mechanics are hook behaviour: cached by a hash of what can change it: every source file and the cases whole; of a skill's or guide's
// text, its frontmatter and its checklist ids ([sec-input]): the hooks read no more of a skill body (flow-pace.js depthMap reads the
// ids of review.md). A run that only rewords skill text reuses them. AGENTIO_NO_CACHE=1: always run. Under run-tests.js only
// (AGENTIO_EVALS_CASE_CACHE), a miss here still reuses each passing case whose installed kit, case and driving code are byte-identical
// to one an earlier check of the same test run ran (evals/mechanics.js runShared).
const mechanics = (() => {
  const key = E.sha1(E.sourceFiles(KIT).map((f) => { const t = fs.readFileSync(path.join(KIT, f)); return f + '\0' + E.sha1(/\.md$/.test(f) && /^(src\/workflow\/skills|src\/guides|src\/vendor|docs|src\/evals\/cases\/review|src\/factory\/(?!templates\/)[^/]+\.md$|src\/factory\/weekly-check)/.test(f) ? (/^---\r?\n[\s\S]*?\r?\n---/.exec(t.toString('utf8')) || [''])[0] + '\n' + (t.toString('utf8').match(/\[[a-z]+(?:-[a-z]+)+\]/g) || []).join(' ') : t); }).join('\n') + '\n' + JSON.stringify(cases.mechanics));
  const shared = process.env.AGENTIO_NO_CACHE !== '1' && process.env.AGENTIO_EVALS_CASE_CACHE;
  // Under run-tests.js this cache is the run's own too (in its case cache folder, the key also holding what M.sharedKey holds: the driving
  // code, Node, the environment), so every evals check of one test run reuses it, not only the checks of one test file.
  const file = shared ? path.join(path.resolve(shared), 'whole-' + E.sha1(key + '\0' + M.sharedKey(KIT)) + '.json') : path.join(os.tmpdir(), 'agentio-evals-mechanics', key + '.json');
  const runIt = () => (shared ? M.runShared(cases.mechanics, KIT, path.resolve(shared)) : M.run(cases.mechanics, KIT));
  const pass = (m) => m.pass === m.total; // a failure is never cached
  if (shared) { fs.mkdirSync(path.resolve(shared), { recursive: true }); const got = M.onceShared(file, runIt, pass, 300000); return got.hit ? Object.assign(got.value, { cached: true }) : got.value; } // another check of the run computing it now is waited for
  if (process.env.AGENTIO_NO_CACHE !== '1') { try { return Object.assign(JSON.parse(fs.readFileSync(file, 'utf8')), { cached: true }); } catch (e) { /* run them */ } }
  const m = runIt();
  if (pass(m)) { try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file + '.' + process.pid, JSON.stringify(m)); fs.renameSync(file + '.' + process.pid, file); } catch (e) { /* only a cache */ } }
  return m;
})();
let installed; try { installed = E.installedFromSources(KIT, M.HOME); } catch (e) { die(e.message); }
const claude = path.join(installed, '.claude');
const coverage = E.coverage(claude, cases.review);
const ids = E.idAudit(claude, cases.review);
const cost = E.cost(KIT, installed);
const sha = (E.shaOf(KIT, 'HEAD') || 'nogit').slice(0, 12);
const result = { kit: E.norm(KIT), sha, date: new Date().toISOString().slice(0, 10), mechanics, coverage, ids, cost, problems: cases.problems };
const sc = E.scores(result);
let base = null; try { base = JSON.parse(fs.readFileSync(BASELINE, 'utf8')); } catch (e) { base = null; }
const cmp = has('--compare') ? E.compare(base, sc, cases.review) : null;
result.ok = !mechanics.cases.some((c) => !c.pass) && !cases.problems.length && !ids.unresolved.length && !ids.unused.length && !ids.dups.length && !ids.short.length && !cost.over.length
  && !(cmp && (cmp.worse.length || cmp.newMissed.length || (base && cmp.gone.length)));
result.compare = cmp;
if (!has('--no-record')) {
  const dir = path.join(E.EVALS, 'results'); fs.mkdirSync(dir, { recursive: true });
  result.record = rel(path.join(dir, result.date + '-' + sha.slice(0, 7) + '.json'));
  fs.writeFileSync(path.join(E.KIT, result.record), JSON.stringify(Object.assign({}, result, { scores: sc }), null, 2) + '\n');
}
if (has('--update-baseline')) {
  const text = JSON.stringify(Object.assign({ _help: 'Level 1 scores and costs of the kit as merged (node src/evals/check.js --update-baseline, with no flow open). node src/evals/check.js --compare prints the delta against it; idLines: a short hash of each checklist id line, so a reworded line that covers a case is named. Committed: a change of it is a visible diff in the pull request.', sha, date: result.date }, sc), null, 2) + '\n';
  fs.writeFileSync(BASELINE, text); result.baseline = rel(BASELINE);
}

if (has('--json')) { process.stdout.write(JSON.stringify(result, null, 2) + '\n'); process.exit(result.ok ? 0 : 1); }
const out = []; const pad = (s) => String(s).padEnd(11);
const plural = (ids2) => ids2.map((x) => '[' + x + ']').join(', ') + (ids2.length > 1 ? ' are' : ' is');
out.push('evals Level 1 · ' + (KIT === E.KIT ? 'this kit' : E.norm(KIT)) + ' (' + sha + ')');
out.push(pad('Mechanics') + mechanics.pass + '/' + mechanics.total + ' pass' + (mechanics.cached ? ' (cached: the code and cases are unchanged)' : ''));
for (const c of mechanics.cases.filter((x) => !x.pass)) out.push('  ' + 'FAIL'.padEnd(8) + c.id + ': ' + c.message);
const bc = E.CLASSES.map((c) => c + ' ' + coverage.byClass[c].covered + '/' + coverage.byClass[c].total).join(' · ');
out.push(pad('Coverage') + coverage.covered + '/' + coverage.total + ' covered (' + bc + ')');
for (const c of coverage.cases.filter((x) => !x.covered)) out.push('  ' + 'MISSED'.padEnd(8) + c.id + ' (' + c.class + '): ' + (c.roles.length ? plural(c.missing) + ' in no file the ' + c.class + ' reviewer receives' : 'no role reviews the ' + c.class));
out.push('  Coverage means the reviewer is told to look for it, not that a model caught it; Level 2 (evals/run.js) measures behaviour.');
out.push(pad('Ids') + ids.defined + ' checklist ids; ' + ids.used + ' used by cases, ' + ids.listed + ' listed in src/evals/UNCOVERED.md');
for (const u of ids.unresolved) out.push('  ' + 'ID'.padEnd(8) + u.case + ': caught_by [' + u.id + '] is in no checklist');
for (const u of ids.unused) out.push('  ' + 'ID'.padEnd(8) + '[' + u + '] is used by no case and not listed in src/evals/UNCOVERED.md');
for (const d of ids.dups) out.push('  ' + 'ID'.padEnd(8) + '[' + d.id + '] is defined ' + (d.at.length === 2 ? 'twice' : d.at.length + ' times') + ': ' + d.at.join(' and '));
for (const s of ids.short) out.push('  ' + 'ID'.padEnd(8) + '[' + s.id + '] at ' + s.at + ' has fewer than ' + E.MIN_WORDS + ' words besides its tag: "' + s.clause + '"');
for (const p of cases.problems) out.push('  ' + 'CASE'.padEnd(8) + p.file + ': ' + p.why);
out.push(pad('Cost') + 'always-loaded ' + cost.alwaysLoaded + ' / ' + cost.budget.alwaysLoaded + ' · per turn ' + cost.perTurn + ' / ' + cost.budget.perTurn + (cost.over.length ? '  OVER BUDGET: ' + cost.over.join('; ') : ''));
if (result.record) out.push(pad('Record') + result.record);
if (cmp) {
  if (!base) out.push('No evals/baseline.json yet: every case is new. Write one with --update-baseline (no flow open).');
  out.push('Compared with src/evals/baseline.json: ' + cmp.better.length + ' better · ' + cmp.same.length + ' same · ' + cmp.worse.length + ' worse · ' + cmp.new.length + ' new');
  for (const x of cmp.better) out.push('  ' + 'better'.padEnd(8) + x.id + ': ' + x.from + ' → ' + x.to);
  for (const x of cmp.worse) out.push('  ' + 'worse'.padEnd(8) + x.id + ': ' + x.from + ' → ' + x.to);
  for (const x of cmp.new) out.push('  ' + 'new'.padEnd(8) + x.id + ': ' + x.to + (E.RANK[x.to] === 0 ? ' — a new case must be covered when it is added (or leave the case out and list its id in src/evals/UNCOVERED.md)' : ''));
  for (const x of cmp.gone) out.push('  removed case ' + x.id + ': update the baseline deliberately with --update-baseline');
  if (cmp.same.length) out.push('  ' + 'same'.padEnd(8) + cmp.same.map((x) => x.id).join(', '));
  const d = (k) => { const a = cmp.cost.from[k]; const b = cmp.cost.to[k]; return (a === undefined ? '?' : a) + ' → ' + b + (a === undefined ? '' : a === b ? ' (same)' : ' (' + (b > a ? '+' : '') + (b - a) + ')'); };
  out.push('  cost    always-loaded ' + d('alwaysLoaded') + ' · per turn ' + d('perTurn'));
  if (cmp.changed.length) out.push('changed — re-run Level 2 for: ' + cmp.changed.join(', '));
}
if (result.baseline) out.push('Baseline written: ' + result.baseline + ' (' + Object.keys(sc.cases).length + ' cases; review the diff in the pull request).');
process.stdout.write(out.join('\n') + '\n');
process.exit(result.ok ? 0 : 1);

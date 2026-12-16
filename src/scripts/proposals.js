#!/usr/bin/env node
'use strict';
// Proposals from the flow records (issue 34, docs/decisions/0034): fixed rules over the numbers of `STATE stats`, never a report's
// text (0025). Each proposal becomes one Backlog issue on the board; the owner moves what he wants to Todo. A hidden marker in the
// body keeps a second issue for the same proposal from being opened while one is open.
//   node src/scripts/proposals.js [--dry] [project dir ...]   default: this folder, or in a home every project under projects/
// Without `gh` signed in (or with --dry) it prints the proposals, one line each, for the weekly report.
const fs = require('fs'); const path = require('path'); const cp = require('child_process');
const ST = require(path.join(__dirname, '..', 'workflow', 'hooks', 'flow-stats.js'));
const { repoOf } = require('./retro-issues');

const MIN = 8; const MIN_PAGES = 3; const PHASE_SHARE = 0.3; const TEST_SHARE = 0.1;
// The checks the safety list keeps (workflow/skills/flow/SKILL.md "The safety list"): never proposed for narrowing or dropping.
const SAFETY = ['secrets', 'env-files', 'push-main', 'force-push', 'rm-root', 'no-skip-tests', 'no-bypass', 'independence', 'config-rules', 'agent-model'];
const KEEP_LENSES = ['security']; // the review the safety list needs
const pct = (x) => Math.round(x * 100) + '%';
const marker = (p) => '<!-- proposal:' + p.rule + ':' + p.key + ' -->';

/** The proposals from one set of records: [{ rule, key, title, numbers }]; numbers and fixed words only. */
function propose(records) {
  const a = ST.aggregate(records); const out = []; const add = (rule, key, title, numbers) => out.push({ rule, key, title, numbers });
  for (const [rule, t] of Object.entries(a.hookTable || {})) {
    const judged = t.helped + t.friction + t.deadEnd; if (SAFETY.includes(rule) || t.judged < MIN || !judged) continue;
    if (t.friction + t.deadEnd > judged / 2) add('check', rule, 'narrow or drop check ' + rule, t.blocks + ' blocks in ' + t.flows + ' flows; judged in ' + t.judged + ': helped ' + t.helped + ', friction ' + t.friction + ', dead end ' + t.deadEnd);
  }
  if (a.flows >= MIN) {
    const recs = records.filter((r) => r && r.closed !== 'stopped'); const work = recs.reduce((n, r) => n + (r.workMs || 0), 0); const phase = {};
    for (const r of recs) for (const [p, v] of Object.entries(r.phases || {})) phase[p] = (phase[p] || 0) + ((v && v.workMs) || 0);
    for (const [p, ms] of Object.entries(phase)) if (work && ms / work > PHASE_SHARE) add('phase', p, 'make phase ' + p + ' cheaper', p + ' is ' + pct(ms / work) + ' of work time over ' + a.flows + ' flows');
    if (a.testShare > TEST_SHARE) add('tests', 'share', 'tests still slow', 'tests are ' + pct(a.testShare) + ' of work time over ' + a.flows + ' flows (target under ' + pct(TEST_SHARE) + ')');
  }
  for (const [page, marks] of Object.entries(a.pages || {})) {
    const hard = (marks.long || 0) + (marks.unclear || 0); if (hard >= MIN_PAGES) add('page', page, 'shorten page ' + page, 'marked long ' + (marks.long || 0) + ' and unclear ' + (marks.unclear || 0) + ' times');
  }
  for (const [lens, row] of Object.entries((a.lensTable && a.lensTable.all) || {})) {
    if (!KEEP_LENSES.includes(lens) && row.n >= MIN && !row.confirmed) add('lens', lens, 'drop or merge review lens ' + lens, 'no real finding in ' + row.n + ' flows (' + row.findings + ' findings, ' + row.judged + ' judged)');
  }
  return out;
}

/** The issue body: numbers and fixed words only (it must pass the flow report scrub), then the marker. */
const bodyOf = (p) => 'Rule: ' + p.rule + '. Numbers: ' + p.numbers + '. Source: the flow stats, read by the weekly check.\n\nMove to Todo to build it.\n\n' + marker(p);

/** Opens one Backlog issue per proposal that has no open issue with its marker. gh(args) returns { ok, out }. Returns the numbers. */
function file(proposals, repo, gh) {
  const open = gh(['api', 'repos/' + repo + '/issues?state=open&per_page=100', '--paginate', '--jq', '.[].body']);
  if (!open.ok) return { error: 'could not list the open issues' };
  const made = [];
  for (const p of proposals) {
    if (open.out.includes(marker(p))) continue;
    const r = gh(['api', 'repos/' + repo + '/issues', '-f', 'title=Proposal: ' + p.title, '-f', 'body=' + bodyOf(p), '-f', 'labels[]=Backlog', '--jq', '.number']);
    if (!r.ok) return { made, error: 'could not open an issue' }; made.push(Number(String(r.out).trim()));
  }
  return { made, error: null };
}

/** The projects to read: the folders given, else this one, or in a home every project under projects/. */
function dirsOf(args, cwd) {
  if (args.length) return args.map((a) => path.resolve(a));
  const home = (() => { try { return JSON.parse(fs.readFileSync(path.join(cwd, 'agentio.config.json'), 'utf8')).home === true; } catch (e) { return false; } })();
  const projects = home ? (() => { try { return fs.readdirSync(path.join(cwd, 'projects')).map((n) => path.join(cwd, 'projects', n)).filter((d) => fs.statSync(d).isDirectory()); } catch (e) { return []; } })() : [];
  return [cwd].concat(projects);
}

module.exports = { propose, file, marker, bodyOf, SAFETY };

if (require.main === module) {
  const argv = process.argv.slice(2); const dry = argv.includes('--dry'); const cwd = process.cwd();
  const all = dirsOf(argv.filter((a) => a !== '--dry'), cwd).flatMap((d) => propose(ST.list(d)));
  const seen = new Set(); const ps = all.filter((p) => !seen.has(marker(p)) && seen.add(marker(p)));
  if (!ps.length) { console.log('No proposal: no number crossed a rule.'); process.exit(0); }
  const lines = ps.map((p) => 'Proposal: ' + p.title + ' (' + p.numbers + ')');
  const repo = repoOf(cp.spawnSync('git', ['remote', 'get-url', 'origin'], { cwd, encoding: 'utf8' }).stdout || '');
  if (dry || !repo) { console.log(lines.join('\n') + (repo ? '' : '\n(no github.com origin: listed only, no issue opened)')); process.exit(0); }
  const r = file(ps, repo, (args) => { const x = cp.spawnSync('gh', args, { encoding: 'utf8', maxBuffer: 1 << 26 }); return { ok: x.status === 0, out: String(x.stdout || '') }; });
  console.log(lines.join('\n') + '\n' + (r.error ? 'Not opened as issues (' + r.error + '): put the lines above in the weekly report.' : r.made.length ? 'Opened in Backlog: ' + r.made.map((n) => '#' + n).join(', ') : 'Each already has an open issue.'));
}

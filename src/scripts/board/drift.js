#!/usr/bin/env node
'use strict';
// The drift check (issue 108): the flow moves an issue's column label at every step (flow-issue.js). A write it missed would leave the
// board stale with nobody noticing, so this check, run hourly by .github/workflows/board-drift.yml, fails loudly: an open issue whose
// Flow state comment says Running and was last changed over 15 minutes ago must carry the column of its step.
// Finished or stopped flows, fresh comments (a write may still be on its way) and issues with no Flow state are skipped.
const cp = require('child_process');

const MARKER = '<!-- agentio-flow-state -->';
// On a public repo anyone can open an issue or post a comment: only the owner's side counts (GitHub names each author's role).
const TRUSTED = ['OWNER', 'MEMBER', 'COLLABORATOR'];
const trusted = (x) => !x.author_association || TRUSTED.includes(x.author_association);
const SETTLE_MS = 15 * 60000;
const PAGE_SIZE = 100;
const LIMIT_MS = 30000;
const COLUMNS = ['Todo', 'Task enrichment (interview + plan)', 'Approved (task)', 'In progress', 'Approved (Result)', 'Staging', 'Production'];
const [, ENRICH, APPROVED, BUILDING] = COLUMNS;

/** The column a Running Flow state's step belongs to (the same rule as flow-issue.js columnFor). */
function expected(body) {
  const step = (/\*\*Step:\*\* ([A-Za-z ]+?)(?: \(|$)/m.exec(body) || [])[1];
  if (step === 'Interview') return ENRICH;
  if (step === 'Plan') return /^- Plan approved:/m.test(body) ? APPROVED : ENRICH;
  return BUILDING;
}
/** issues: [{ number, title, labels: [name], flow: { body, updated_at } | null }] → the drifting ones, each with its line. */
function drift(issues, now) {
  const out = [];
  for (const i of issues) {
    const f = i.flow;
    if (!f || !/^## Flow state · Running/m.test(f.body)) continue;
    if (!(now - Date.parse(f.updated_at) > SETTLE_MS)) continue;
    const want = expected(f.body);
    const have = i.labels.filter((l) => COLUMNS.includes(l));
    if (have.length === 1 && have[0] === want) continue;
    out.push({ number: i.number, line: '#' + i.number + ' ' + i.title + ': its Flow state step wants "' + want + '", the issue has ' + (have.length ? have.map((l) => '"' + l + '"').join(', ') : 'no column label') + '.' });
  }
  return out;
}
/** Pages through a list endpoint. */
function all(get, p) {
  const out = [];
  for (let page = 1; ; page++) { const list = get(p + (p.includes('?') ? '&' : '?') + 'per_page=' + PAGE_SIZE + '&page=' + page) || []; out.push(...list); if (list.length < PAGE_SIZE) return out; }
}
/** Reads the repo's open issues and their Flow state comment through get(path) → JSON; { code, out }. */
function check(repo, get, now) {
  const issues = all(get, `repos/${repo}/issues?state=open`).filter((i) => !i.pull_request).map((i) => {
    const c = all(get, `repos/${repo}/issues/${i.number}/comments`).find((x) => String(x.body || '').startsWith(MARKER) && trusted(x));
    return { number: i.number, title: i.title, labels: (i.labels || []).map((l) => (typeof l === 'string' ? l : l.name)), flow: c ? { body: c.body, updated_at: c.updated_at } : null };
  });
  const bad = drift(issues, now);
  return bad.length ? { code: 1, out: 'Board drift: ' + bad.length + ' issue(s) sit in the wrong column. The flow writes the column at every step; this one was missed:\n' + bad.map((b) => '- ' + b.line).join('\n') + '\n' }
    : { code: 0, out: 'No drift: ' + issues.length + ' open issue(s) checked.\n' };
}
/** GitHub through the gh tool (the Action has GH_TOKEN). */
function ghGet(p) {
  const r = cp.spawnSync('gh', ['api', p], { encoding: 'utf8', timeout: LIMIT_MS });
  if (r.status !== 0) throw new Error('gh api ' + p + ': ' + String(r.stderr || r.error || '').trim().slice(0, 200));
  return JSON.parse(r.stdout || '[]');
}

module.exports = { drift, expected, check, trusted, COLUMNS, MARKER, all, ghGet };

if (require.main === module) {
  const repo = process.argv[2] || process.env.GITHUB_REPOSITORY;
  if (!repo) { process.stderr.write('usage: board-drift.js <owner/name> (or GITHUB_REPOSITORY)\n'); process.exit(2); }
  const r = check(repo, ghGet, Date.now());
  process.stdout.write(r.out);
  process.exit(r.code);
}

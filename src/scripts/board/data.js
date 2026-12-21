#!/usr/bin/env node
'use strict';
// The board's data (issue 108): .github/workflows/board-pages.yml runs this on every issue, label or comment change and every 10 minutes,
// and publishes board.json next to the page docs/board.html on GitHub Pages. The page reads only that file from its own site: no token,
// no GitHub API limit in the browser, and nothing to sync by hand. A card is an open issue: its column label, its type label, the
// claude.ai links of its task-links block (interview, plan) and its Flow state comment (step, claim, mode, last seen).
const { COLUMNS, MARKER, all, ghGet, trusted } = require('./drift');

const BOARD = COLUMNS.slice(1); // Todo is no column of the board: an issue there waits in Task enrichment
const [ENRICH, APPROVED, , RESULT] = BOARD;

/** The claude.ai links of the issue body's task-links block, and whether the interview is answered. */
function links(body) {
  const m = /<!-- task-links -->([\s\S]*?)<!-- \/task-links -->/.exec(String(body || ''));
  if (!m) return {};
  const first = m[1].split('<details>')[0];
  const out = {};
  for (const [, name, url] of first.matchAll(/\[(Interview|Plan|Result)\]\((https:\/\/claude\.ai\/[^)\s]+)\)/g)) out[name.toLowerCase()] = url;
  if (out.interview) out.answered = /\[Interview\]\([^)]*\)\s*\(answered\)/.test(first);
  return out;
}
/** The Flow state comment of an issue's comments, read: { status, step, claimedBy, mode, lastSeen } or null. */
function flowOf(comments) {
  const c = (comments || []).find((x) => String(x.body || '').startsWith(MARKER) && trusted(x));
  if (!c) return null;
  const line = (k) => ((new RegExp('^- \\*\\*' + k + ':\\*\\* (.+)$', 'm').exec(c.body) || [])[1] || null);
  const status = (/^## Flow state · (.+)$/m.exec(c.body) || [])[1] || null;
  const running = status === 'Running';
  const claimed = line('Claimed by');
  return { status, step: line('Step'), claimedBy: running && claimed ? claimed.split(' since ')[0] : null, mode: line('Mode'), lastSeen: line('Last seen') };
}
/** One card. */
function card(i, comments) {
  const names = (i.labels || []).map((l) => (typeof l === 'string' ? l : l.name));
  const column = names.find((n) => BOARD.includes(n)) || ENRICH;
  const type = ((names.find((n) => /^type: /.test(n)) || '').slice('type: '.length)) || null;
  const feature = ((names.find((n) => /^feature: /.test(n)) || '').slice('feature: '.length)) || null; // feature: one stack of parts
  const mode = ((names.find((n) => /^mode: (?:auto|implement|plan)$/.test(n)) || '').slice('mode: '.length)) || null; // the flow keeps it (flow-issue modeLabel)
  const l = trusted(i) ? links(i.body) : {}; // a stranger's issue gets no page link and asks nothing of the owner
  const flow = flowOf(comments);
  const working = !!flow && !!flow.claimedBy; // claimed = an agent is building it
  let action = null;
  if (column === ENRICH && l.interview && !l.answered) action = { label: 'Questions for you', href: l.interview };
  else if (column === RESULT) action = { label: 'Check the result', href: l.result || i.html_url };
  const { answered, ...pages } = l;
  return { number: i.number, title: i.title, url: i.html_url, column, type, feature, mode, links: pages, answered: !!answered, flow, working, waiting: !!action, action };
}
/** issues: GitHub's open issues; comments: { [number]: [comment] }; → board.json. */
function build(issues, comments, now) {
  const cards = issues.filter((i) => !i.pull_request).map((i) => card(i, (comments || {})[i.number]));
  const count = (f) => cards.filter(f).length;
  return {
    updated: new Date(now).toISOString(), columns: BOARD, cards,
    counts: { open: cards.length, waiting: count((c) => c.waiting), working: count((c) => c.working), onHold: count((c) => c.column === APPROVED && !c.working) },
  };
}

module.exports = { build, card, links, flowOf };

if (require.main === module) {
  const repo = process.argv[2] || process.env.GITHUB_REPOSITORY;
  if (!repo) { process.stderr.write('usage: data.js <owner/name> > board.json (or GITHUB_REPOSITORY)\n'); process.exit(2); }
  const issues = all(ghGet, `repos/${repo}/issues?state=open`).filter((i) => !i.pull_request);
  const comments = {};
  for (const i of issues) comments[i.number] = all(ghGet, `repos/${repo}/issues/${i.number}/comments`);
  process.stdout.write(JSON.stringify(build(issues, comments, Date.now())) + '\n');
}

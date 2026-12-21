#!/usr/bin/env node
'use strict';
// Auto pickup (issue 125): approved cards start by themselves, at most 6 at once. A scheduled task on the owner's claude.ai account
// runs every 30 minutes in a fresh cloud session of this repo; it runs `node src/scripts/board/pickup.js` and opens one cloud session
// per card in "start" (create_session with the card's prompt). BOARD.md "Auto pickup" names the task and its ID.
// A card starts only when it is in Approved (task), its issue's author is trusted (the owner or a member), it carries the mode label the
// flow wrote from the owner's own pick (mode: auto / implement / plan), nobody claims it and it has no "On hold" label. The session it
// opens still runs the flow's own checks: the mode needs the owner's receipted pick there too, so a forged label alone runs nothing.
const { COLUMNS, all, ghGet, trusted } = require('./drift');
const data = require('./data');

const APPROVED = COLUMNS[2];
const MAX = 6;
const HOLD = 'On hold';
const MODE = /^mode: (auto|implement|plan)$/;

/** A card from a GitHub issue and its comments: { number, title, url, column, mode, proven, working, labels }. */
function fromIssue(i, comments) {
  const c = data.card(i, comments);
  const labels = (i.labels || []).map((l) => (typeof l === 'string' ? l : l.name));
  const m = labels.map((l) => MODE.exec(l)).find(Boolean);
  return { number: c.number, title: c.title, url: c.url, column: c.column, mode: m ? m[1] : null, proven: !!i.author_association && trusted(i), working: c.working, labels };
}
/** The session prompt for one card: the flow on its issue (an approved card skips the interview, BOARD.md). */
// The title is anyone's text and ends up on a shell line: only letters, digits, spaces and plain punctuation stay.
const plain = (t) => String(t).replace(/[^\p{L}\p{N} .,:#~'()\-_/+]/gu, ' ').replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
const promptFor = (c) => 'Board pickup: build issue #' + c.number + ' (' + plain(c.title) + '), mode ' + c.mode + '. Run the flow on it: '
  + 'node src/core/cli.js start "' + plain(c.title) + '" --issue ' + c.number + ', then follow the flow skill to the end.';
/** cards → { start, waiting, skipped, running }: at most `max` cards running at once, the oldest (lowest number) first. */
function pick(cards, opts) {
  const max = (opts && opts.max) || MAX;
  const running = cards.filter((c) => c.working).length;
  const skipped = [];
  const ready = [];
  for (const c of cards) {
    if (c.column !== APPROVED || c.working) continue;
    const why = !c.proven ? 'its approval is not proven the owner\'s' : !c.mode ? 'no mode label' : (c.labels || []).includes(HOLD) ? 'on hold' : null;
    if (why) skipped.push({ number: c.number, why });
    else ready.push(c);
  }
  ready.sort((a, b) => a.number - b.number);
  const room = Math.max(0, max - running);
  return { running, start: ready.slice(0, room).map((c) => Object.assign({}, c, { prompt: promptFor(c) })), waiting: ready.slice(room), skipped };
}

module.exports = { pick, fromIssue, promptFor, MAX };

if (require.main === module) {
  const repo = process.argv[2] || process.env.GITHUB_REPOSITORY;
  if (!repo) { process.stderr.write('usage: pickup.js <owner/name> (or GITHUB_REPOSITORY)\n'); process.exit(2); }
  const issues = all(ghGet, `repos/${repo}/issues?state=open`).filter((i) => !i.pull_request);
  const cards = issues.map((i) => fromIssue(i, all(ghGet, `repos/${repo}/issues/${i.number}/comments`)));
  process.stdout.write(JSON.stringify(pick(cards), null, 1) + '\n');
}

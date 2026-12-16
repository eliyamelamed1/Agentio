#!/usr/bin/env node
'use strict';
// The weekly retro review (issue 61, docs/decisions/0035). The weekly check reads the retro entries no review has read yet and
// writes a dated summary in docs/retro/reviews/<date>.md: the entries it read, its conclusions (patterns, what to improve, what to
// drop, follow-ups still open), and the lessons to act on. A line "- Build: <title>" opens a Todo issue the agent then builds itself
// through the board path; "- Issue: <title>" opens a Backlog issue for the owner to choose. " (#N)" is written after each line.
//   node src/scripts/retro-review.js [--date YYYY-MM-DD]   writes the summary's skeleton with the unread entries (nothing to read: says so)
//   node src/scripts/retro-review.js --open [--dry]        opens the Build and Issue lines of every review (needs `gh` and a github.com origin)
const fs = require('fs'); const path = require('path'); const cp = require('child_process');
const RL = require(path.join(__dirname, '..', 'workflow', 'hooks', 'flow-retro-log.js'));
const { repoOf } = require('./retro-issues');

const REVIEW = /^\d{4}-\d{2}-\d{2}(?:-\d+)?\.md$/;
const ACT = /^- (Build|Issue): (.+?)\s*$/;
const LINKED = /\(#\d+\)$/;
const LABEL = { Build: 'Todo', Issue: 'Backlog' };

const reviewsOf = (dir) => { try { return fs.readdirSync(path.join(dir, 'reviews')).filter((f) => REVIEW.test(f)).sort(); } catch (e) { return []; } };

/** The retro entries no review links yet, oldest first. */
function unread(dir) {
  const read = reviewsOf(dir).map((f) => fs.readFileSync(path.join(dir, 'reviews', f), 'utf8')).join('\n');
  return RL.list(dir).filter((e) => !read.includes('](../' + e.file + ')')).reverse();
}

/** The summary's skeleton: the entries read and the sections the review fills. */
function skeleton(date, entries) {
  return '# Retro review ' + date + '\n\nThe weekly check read the retro entries below (every entry no earlier review read) and drew these conclusions.\n\n'
    + '## Entries read\n\n' + entries.map((e) => '- ' + e.date + ' [' + e.title.replace(/[[\]]/g, '') + '](../' + e.file + ')').join('\n') + '\n\n'
    + '## Conclusions\n\n- **Patterns:** (a lesson that repeats in two entries or more)\n- **Improve:**\n- **Drop:**\n- **Still open:** (follow-ups no issue or pull request closed yet)\n\n'
    + '## Lessons to act on\n\n'
    + '<!-- One line each. "- Build: <title>" opens a Todo issue the agent builds itself through the board path (a lesson good enough to do now).\n'
    + '     "- Issue: <title>" opens a Backlog issue for the owner to choose. A fact or rule for the knowledge map: write it in docs/README.md in the same pull request. -->\n';
}

/** Writes the skeleton for date; returns { file, entries } (file relative to dir), or { entries: [] } when nothing is unread. */
function start(dir, date) {
  const entries = unread(dir); if (!entries.length) return { entries };
  fs.mkdirSync(path.join(dir, 'reviews'), { recursive: true });
  let name = date; for (let i = 2; fs.existsSync(path.join(dir, 'reviews', name + '.md')); i++) name = date + '-' + i;
  fs.writeFileSync(path.join(dir, 'reviews', name + '.md'), skeleton(date, entries));
  return { file: 'reviews/' + name + '.md', entries };
}

/** The Build and Issue lines of a review: { index, kind, title, linked }. */
function actLines(text) {
  return String(text).split(/\r?\n/).map((l, index) => { const m = ACT.exec(l); return m ? { index, kind: m[1], title: m[2].replace(LINKED, '').trim(), linked: LINKED.test(m[2]) } : null; }).filter(Boolean);
}

/** Opens every unlinked line of every review. open(title, label, body) returns the issue number or throws. Returns [{ file, kind, title, number }]. */
function openAll(dir, open) {
  const done = [];
  for (const f of reviewsOf(dir)) {
    const file = path.join(dir, 'reviews', f); const lines = fs.readFileSync(file, 'utf8').split('\n');
    for (const l of actLines(lines.join('\n')).filter((x) => !x.linked)) {
      const body = 'From the retro review of ' + f.slice(0, 10) + ': docs/retro/reviews/' + f + '.' + (l.kind === 'Build' ? ' The agent builds it through the board path.' : ' Move to Todo to build it.');
      const number = open(l.title, LABEL[l.kind], body);
      lines[l.index] = lines[l.index].replace(/\s*$/, '') + ' (#' + number + ')'; done.push({ file: f, kind: l.kind, title: l.title, number });
      fs.writeFileSync(file, lines.join('\n')); // after each one: a later failure never reopens this one
    }
  }
  return done;
}

module.exports = { unread, skeleton, start, actLines, openAll, LABEL };

if (require.main === module) {
  const a = process.argv.slice(2); const root = process.cwd(); const dir = path.join(root, RL.relDir(root));
  if (a.includes('--open')) {
    if (a.includes('--dry')) { for (const f of reviewsOf(dir)) for (const l of actLines(fs.readFileSync(path.join(dir, 'reviews', f), 'utf8')).filter((x) => !x.linked)) console.log(f + ': ' + l.kind + ': ' + l.title); process.exit(0); }
    const repo = repoOf(cp.spawnSync('git', ['remote', 'get-url', 'origin'], { cwd: root, encoding: 'utf8' }).stdout || '');
    if (!repo) { console.error('no github.com origin remote: nothing opened.'); process.exit(1); }
    const done = openAll(dir, (title, label, body) => {
      const r = cp.spawnSync('gh', ['api', 'repos/' + repo + '/issues', '-f', 'title=' + title, '-f', 'body=' + body, '-f', 'labels[]=' + label, '--jq', '.number'], { encoding: 'utf8' });
      if (r.status !== 0) throw new Error('gh failed: ' + String(r.stderr || '').trim().split('\n')[0]);
      return Number(String(r.stdout).trim());
    });
    console.log(done.length ? done.map((d) => '#' + d.number + ' ' + LABEL[d.kind] + ': ' + d.title).join('\n') : 'No lesson waits for an issue.');
    process.exit(0);
  }
  const i = a.indexOf('--date'); const date = i >= 0 ? a[i + 1] : new Date().toISOString().slice(0, 10);
  const r = start(dir, date);
  console.log(r.file ? 'Written: ' + RL.relDir(root) + '/' + r.file + ' (' + r.entries.length + ' entries to read: ' + r.entries.map((e) => e.file).join(', ') + ')' : 'No retro entry since the last review.');
}

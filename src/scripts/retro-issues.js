#!/usr/bin/env node
'use strict';
// Lessons that need work become board issues (docs/decisions/0033). A retro entry line "- Issue: <title>" with no "(#N)" yet is
// opened as a GitHub issue labelled Backlog, and " (#N)" is written after the line so it is never opened twice.
//   node src/scripts/retro-issues.js [--dry] [dir]     dir: the retro folder (default: the project's, beside its decisions folder)
// Needs `gh` signed in and an `origin` remote on github.com. Offline or with --dry it only lists what it would open.
const fs = require('fs'); const path = require('path'); const cp = require('child_process');
const RL = require(path.join(__dirname, '..', 'workflow', 'hooks', 'flow-retro-log.js'));

/** owner/repo from a git remote URL, or null. */
function repoOf(url) { const m = /github\.com[:/]([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/.exec(String(url).trim()); return m ? m[1] + '/' + m[2] : null; }

/** Opens every unlinked Issue line in dir. open(title, body) returns the new issue number or throws. Returns [{ file, title, number }]. */
function openAll(dir, open) {
  const done = [];
  for (const e of RL.list(dir)) {
    if (!e.open) continue;
    const file = path.join(dir, e.file); const lines = fs.readFileSync(file, 'utf8').split('\n');
    for (const l of RL.issueLines(lines.join('\n')).filter((x) => !x.linked)) {
      const number = open(l.title, 'From the retro of "' + e.title + '" (' + e.date + '): docs/retro/' + e.file);
      lines[l.index] = lines[l.index].replace(/\s*$/, '') + ' (#' + number + ')'; done.push({ file: e.file, title: l.title, number });
      fs.writeFileSync(file, lines.join('\n')); // after each one: a later failure never reopens this one
    }
  }
  if (done.length) fs.writeFileSync(path.join(dir, 'INDEX.md'), RL.indexText(RL.list(dir)));
  return done;
}

module.exports = { repoOf, openAll };

if (require.main === module) {
  const a = process.argv.slice(2); const root = process.cwd();
  const dir = path.resolve(a.find((x) => !x.startsWith('--')) || path.join(root, RL.relDir(root)));
  if (a.includes('--dry')) { for (const e of RL.list(dir)) for (const l of RL.issueLines(fs.readFileSync(path.join(dir, e.file), 'utf8')).filter((x) => !x.linked)) console.log(e.file + ': ' + l.title); process.exit(0); }
  const remote = cp.spawnSync('git', ['remote', 'get-url', 'origin'], { cwd: root, encoding: 'utf8' });
  const repo = repoOf(remote.stdout || ''); if (!repo) { console.error('no github.com origin remote: nothing opened.'); process.exit(1); }
  const done = openAll(dir, (title, body) => {
    const r = cp.spawnSync('gh', ['api', 'repos/' + repo + '/issues', '-f', 'title=' + title, '-f', 'body=' + body, '-f', 'labels[]=Backlog', '--jq', '.number'], { encoding: 'utf8' });
    if (r.status !== 0) throw new Error('gh failed: ' + String(r.stderr || '').trim().split('\n')[0]);
    return Number(String(r.stdout).trim());
  });
  console.log(done.length ? done.map((d) => '#' + d.number + ' ' + d.title + ' (' + d.file + ')').join('\n') : 'No lesson waits for an issue.');
}

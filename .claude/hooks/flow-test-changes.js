'use strict';
// The test lines a flow removed or changed, read by the engine from git, never written by the agent under review (core plan, PR 5).
// Against the commit the flow opened at (state.openedAt) and the working tree as it is now, whatever tool or shell made the change:
//   - every deleted test file (flow-lib.js isTestFile), and
//   - every removed or changed line of a test file (a "-" line of `git diff --unified=0`; a changed line is a removed one plus an added one).
// Added lines are not listed: a reviewer reads them in the diff. Written to .flow/TEST-CHANGES.md when the flow enters review and at
// each STATE verify; `STATE test-changes` prints it, so a reviewer can read it from the engine itself. The reviewer names, for each,
// the behaviour no test checks now, or writes "none" (review.md).
const fs = require('fs');
const L = require('./flow-lib');

const FILE = 'TEST-CHANGES.md';
const MAX = 400; // lines listed; more are counted, not shown
const sha = (s) => /^[0-9a-f]{40,64}$/.test(String(s || ''));
/** { base, deleted: [file], removed: [{ file, line, text }] }, or { note } when there is no git base to read from. */
function collect(dir, state) {
  if (!state || !sha(state.openedAt)) return { note: 'no git commit to compare with (the project has no git, or the flow opened before its first commit): nothing listed' };
  const G = require('./flow-tree').git; const base = state.openedAt;
  const keep = (r) => !/^\.flow\//.test(r) && L.isTestFile(r);
  const names = G(dir, ['diff', '--name-only', '--no-renames', '--relative', '--diff-filter=D', '-z', base, '--', '.']);
  if (names.status !== 0) return { note: 'git could not compare with ' + base.slice(0, 7) + ': ' + String(names.stderr || '').trim().split('\n')[0] };
  const deleted = names.stdout.split('\0').filter(Boolean).map(L.norm).filter(keep);
  const d = G(dir, ['diff', '--unified=0', '--no-renames', '--relative', '--no-color', '--no-ext-diff', '--diff-filter=M', base, '--', '.']);
  const removed = []; let file = null; let at = 0;
  for (const ln of (d.status === 0 ? d.stdout : '').split('\n')) {
    if (ln.startsWith('--- ')) { file = ln.startsWith('--- a/') ? L.norm(ln.slice(6)) : null; continue; }
    if (ln.startsWith('+++ ')) continue;
    const h = /^@@ -(\d+)/.exec(ln); if (h) { at = Number(h[1]); continue; }
    if (ln.startsWith('-') && file && keep(file)) removed.push({ file, line: at++, text: ln.slice(1) });
  }
  return { base, deleted, removed };
}
/** The text of .flow/TEST-CHANGES.md. */
function text(c) {
  const head = ['# Test lines removed or changed', '', 'Written by the engine from git, not by the agent under review.'];
  if (c.note) return head.concat('', c.note, '').join('\n');
  head.push('Compared: the commit the flow opened at (' + c.base.slice(0, 12) + ') with the files as they are now.', '',
    'Reviewer: for each deleted file and each line below, name the behaviour that no test checks now, or write "none".', '');
  const out = head.concat('## Deleted test files', '', ...(c.deleted.length ? c.deleted.map((f) => '- ' + f) : ['- none']), '', '## Removed or changed lines', '');
  if (!c.removed.length) out.push('- none');
  let last = null;
  for (const r of c.removed.slice(0, MAX)) { if (r.file !== last) { out.push('### ' + r.file); last = r.file; } out.push('- ' + r.line + ': ' + r.text); }
  if (c.removed.length > MAX) out.push('', '… and ' + (c.removed.length - MAX) + ' more lines: run git diff ' + c.base.slice(0, 12) + ' on the test files');
  return out.concat('').join('\n');
}
/** Writes .flow/TEST-CHANGES.md; returns its text. Never throws: the review goes on without it. */
function write(dir, state) {
  let t; try { t = text(collect(dir, state)); } catch (e) { t = text({ note: 'could not read git: ' + e.message }); }
  try { fs.mkdirSync(L.flowDir(dir), { recursive: true }); fs.writeFileSync(L.flowDir(dir) + '/' + FILE, t); } catch (e) { /* read-only: printed only */ }
  return t;
}
module.exports = { FILE, collect, text, write };

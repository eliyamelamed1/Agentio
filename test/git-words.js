'use strict';
// git for the test helpers, with no shell: git(d, 'commit -qm "a message"') runs git with the words of the command line as its arguments
// (a word in double or single quotes may hold spaces), so no shell starts for every call (cmd.exe on Windows is the slow one). A command
// line with shell syntax (&&, |, ;, <, >, $, a backquote) outside quotes is refused: give such a step its own call. Not a test file.
const cp = require('child_process');
/** The words of a command line: split on blanks, quotes kept together and taken off. */
function words(line) {
  const out = []; let w = null; let q = null;
  for (const ch of String(line)) {
    if (q) { if (ch === q) q = null; else w += ch; continue; }
    if (ch === '"' || ch === "'") { q = ch; if (w === null) w = ''; continue; }
    if (/\s/.test(ch)) { if (w !== null) out.push(w); w = null; continue; }
    if (/[&|;<>$`]/.test(ch)) throw new Error('git-words: shell syntax in "' + line + '": run each step on its own');
    w = (w === null ? '' : w) + ch;
  }
  if (q) throw new Error('git-words: unclosed quote in "' + line + '"');
  if (w !== null) out.push(w);
  return out;
}
const BASE = ['-c', 'user.email=a@b', '-c', 'user.name=t', '-c', 'init.defaultBranch=main'];
/** git in d with a test identity and main as the first branch; cmd is one command line (see words). */
const git = (d, cmd) => cp.spawnSync('git', BASE.concat(words(cmd)), { cwd: d, encoding: 'utf8' });
module.exports = { git, words };

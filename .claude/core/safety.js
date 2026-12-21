'use strict';
// The whole safety list of the new core: five rules, nothing else. A tool call that would do damage that cannot be undone is
// refused; everything else goes through. Pure: check(call) returns a reason (string) or null. Best effort on shell text: the shell is
// not a sandbox, so the rules read the words of each command, they do not try to be a parser.
const path = require('path');
const { kindOf } = require('../guards/secrets');

const WRITE_TOOLS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit']);
const SHELLS = new Set(['Bash', 'PowerShell']);
const PROTECTED = new Set(['main', 'master', 'develop']);
const ENV_OK = /^\.env\.(example|sample|template|dist)$/;
const READERS = new Set(['cat', 'tac', 'less', 'more', 'head', 'tail', 'bat', 'nl', 'grep', 'egrep', 'fgrep', 'rg', 'awk', 'sed', 'cut', 'sort', 'strings', 'xxd', 'od']);
const ROOTS = new Set(['/', '/*', '~', '~/', '~/*', '$HOME', '$HOME/', '$HOME/*', '${HOME}']);
const TEST_FILE = /(^|[\\/._-])(test|tests|spec)([\\/._-]|$)/i;
const SKIPPED = /\b(?:it|test|describe)\.skip\s*\(|\bx(?:it|describe)\s*\(|\bt\.skip\s*\(|@pytest\.mark\.skip|\bpending\s*\(/;

/** The commands of a shell line, each as its words: split on ; && || | and newlines, quotes dropped. */
function commands(line) {
  return String(line || '').split(/\r?\n|;|&&|\|\||\|/).map((c) => c.trim()).filter(Boolean)
    .map((c) => (c.match(/"[^"]*"|'[^']*'|\S+/g) || []).map((w) => w.replace(/^["']|["']$/g, '')))
    .map((w) => { while (w.length && /^[A-Za-z_]\w*=/.test(w[0])) w.shift(); return w; })
    .filter((w) => w.length);
}
const isEnvFile = (p) => { const b = path.basename(String(p || '').replace(/^["']|["']$/g, '')); return /^\.env(\..+)?$/.test(b) && !ENV_OK.test(b); };
const textOf = (input) => [input.content, input.new_string, input.command, (input.edits || []).map((e) => e.new_string).join('\n')].filter((x) => typeof x === 'string').join('\n');

/** The branch a `git push` writes (null when not told), plus whether the push is forced or writes everything. */
function pushOf(words, head) {
  const i = words.indexOf('push'); if (words[0] !== 'git' || i < 0) return null;
  const args = words.slice(i + 1); const pos = []; let force = false; let all = false;
  for (const a of args) {
    if (/^(-f|--force|--force-with-lease(=.*)?|--force-if-includes)$/.test(a)) force = true;
    else if (/^(--all|--mirror|--branches)$/.test(a)) all = true;
    else if (!a.startsWith('-')) pos.push(a);
  }
  const refs = pos.slice(1);
  if (refs.some((r) => r.startsWith('+'))) force = true;
  const names = (refs.length ? refs : [head()]).map((r) => String(r || '').replace(/^\+/, '').replace(/^refs\/heads\//, '').split(':').pop());
  return { force, all, names };
}

/** Why a tool call is refused, or null. call = { tool_name, tool_input, head? } where head() names the current git branch. */
function check(call) {
  const tool = call && call.tool_name; const input = (call && call.tool_input) || {};
  const head = (call && call.head) || (() => null);
  const text = textOf(input);
  // 1 secrets: a key, a token or a private key in what is written or run, and .env files
  const kind = kindOf(text);
  if (kind) return 'safety: this holds ' + kind + '. Keep secrets out of files and commands; use the environment.';
  if (WRITE_TOOLS.has(tool) && isEnvFile(input.file_path || input.notebook_path)) return 'safety: ' + path.basename(input.file_path || input.notebook_path) + ' is a .env file; do not edit it (.env.example is fine).';
  if (SHELLS.has(tool)) {
    for (const w of commands(input.command)) {
      const name = path.basename(w[0]);
      if (READERS.has(name) && !w.some((a) => /^-[a-z]*[qcl]$/.test(a)) && w.slice(1).some(isEnvFile)) return 'safety: do not print a .env file (check a key with grep -q KEY .env).';
      // 2 and 3 push to main or develop, force push
      const push = pushOf(w, head);
      if (push) {
        if (push.force) return 'safety: no force push.';
        if (push.all || push.names.some((n) => PROTECTED.has(n))) return 'safety: no push to main or develop; push a work branch and open a pull request.';
      }
      // 4 deleting the root
      if (name === 'rm' && w.some((a) => /^-[a-zA-Z]*r/.test(a) || a === '--recursive') && w.slice(1).some((a) => ROOTS.has(a))) return 'safety: no deleting the root or the home folder.';
      // 5 skipped tests, bypassed git hook
      if (name === 'git' && w.some((a) => a === '--no-verify' || (w[1] === 'commit' && /^-[a-zA-Z]*n[a-zA-Z]*$/.test(a)))) return 'safety: no --no-verify; fix what the git hook found.';
      if (w.some((a) => /^(HUSKY|SKIP_HOOKS)=0$/.test(a)) || /(^|\s)(HUSKY|SKIP_HOOKS)=0\b/.test(input.command || '')) return 'safety: do not switch the git hook off.';
      if (/^(--no-verify)$/.test(w[w.length - 1] || '')) return 'safety: no --no-verify.';
    }
  }
  if (WRITE_TOOLS.has(tool) && TEST_FILE.test(String(input.file_path || '')) && SKIPPED.test(text)) return 'safety: do not skip a test; fix it or delete it with a reason.';
  return null;
}

module.exports = { check, commands, pushOf, isEnvFile, PROTECTED };

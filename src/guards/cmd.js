'use strict';
// Reading a shell command line for the generic rules, on top of the engine's parser (flow-shell.js): the simple commands it runs
// (wrappers like sudo, env, bash -c unwrapped), the folder each one runs in (cd, pushd, git -C), and the git calls among them.
// A heredoc's body is text being written, not a command, so it is left out.
const fs = require('fs'); const path = require('path');
const { HOOKS } = require('./common');
const SH = require(path.join(HOOKS, 'flow-shell.js')); const W = require(path.join(HOOKS, 'flow-walk.js')); const L = require(path.join(HOOKS, 'flow-lib.js'));
const HEREDOC = /<<-?\s*(['"]?)(\w+)\1[^\n]*\n[\s\S]*?\n\2(?=\s|$)/g;
const withoutHeredocs = (c) => String(c || '').replace(HEREDOC, '<<heredoc');
const base = (w) => String(w || '').replace(/^.*[\\/]/, '').toLowerCase();
// The wrappers to look inside: the engine's own list (prefixes like timeout -vk 1 5, doas, flock -c; shells; xargs, find -exec ...), so
// the rules and flow-guard read a command line the same way.
const UNWRAP = SH.SHELL_WRAP;
/** The folder a literal path names from `here`; null when it holds a variable, a glob or the folder is not known. */
function dirOf(word, here) {
  let w = String(word || '');
  // Git Bash, Cygwin and WSL name a Windows drive as /d/..., /cygdrive/d/... and /mnt/d/...: path.resolve reads that as a folder "d"
  // on the current drive, which is not there. Read as the drive when that folder exists (2026-12-14: a red push went through).
  const m = process.platform === 'win32' ? /^\/(?:(?:cygdrive|mnt)\/)?([A-Za-z])(\/.*)?$/.exec(w) : null;
  if (m && fs.existsSync(m[1].toUpperCase() + ':' + (m[2] || '/'))) w = m[1].toUpperCase() + ':' + (m[2] || '/');
  if (!here || /[$`*?{}]|%\w+%/.test(w)) return /^~(\/|$)/.test(w) ? L.norm(path.resolve(L.home(), w.slice(2))) : null;
  return L.norm(path.resolve(here, w.replace(/^~(?=\/|$)/, L.home())));
}
/** Every simple command: [{ words, env: { NAME: value }, here (folder or null), raw }], wrappers unwrapped, cd followed. */
function commands(command, cwd, depth, acc) {
  const out = acc || []; let here = cwd || null; const stack = [];
  if ((depth || 0) > 4) return out;
  for (const seg of SH.parse(withoutHeredocs(command))) {
    let ws = seg.words.slice(); const env = {};
    while (ws.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(ws[0])) { const i = ws[0].indexOf('='); env[ws[0].slice(0, i)] = ws[0].slice(i + 1); ws.shift(); }
    if (ws[0] === 'export') for (const a of ws.slice(1)) { const i = a.indexOf('='); if (i > 0) env[a.slice(0, i)] = a.slice(i + 1); }
    while (/^(do|then|else|elif|if|while|until|!|\{|\})$/.test(ws[0] || '')) ws.shift();
    ws = SH.applet(ws).words;
    if (!ws.length) { if (Object.keys(env).length) out.push({ words: [], env, here, redirs: seg.redirs }); continue; }
    const v = base(ws[0]);
    if (/^(cd|chdir|pushd|set-location|sl)$/.test(v)) { if (v === 'pushd') stack.push(here); const to = ws.slice(1).find((a) => !/^-/.test(a)); here = to === undefined ? L.home() : dirOf(to, here); continue; }
    if (v === 'popd') { here = stack.length ? stack.pop() : null; continue; }
    if (v === 'source' || v === '.') { out.push({ words: ws, env, here, redirs: seg.redirs }); here = null; continue; }
    out.push({ words: ws, env, here, redirs: seg.redirs });
    if (UNWRAP.test(v)) { const inner = SH.inner(ws); if (inner) for (const c of inner) commands(c.replace(/ __UNKNOWN_ARGS__/g, ''), here, (depth || 0) + 1, out); }
  }
  return out;
}
/** The git calls: [{ dir (the folder it acts on, null when unknown), sub, args (after the subcommand), words }]. */
function gitCalls(command, cwd) {
  const out = [];
  for (const c of commands(command, cwd)) {
    if (!/^git(\.exe)?$/.test(base(c.words[0]))) continue;
    const d = W.dirFlags(c.words); let here = c.here; for (const x of d.dirs) here = dirOf(x, here);
    const ws = d.words.slice(1); let i = 0;
    while (i < ws.length && /^-/.test(ws[i])) i += ws[i] === '-c' ? 2 : 1; // git's own flags before the subcommand
    out.push({ dir: here, sub: (ws[i] || '').toLowerCase(), args: ws.slice(i + 1), words: c.words, env: c.env, pre: ws.slice(0, i) });
  }
  return out;
}
module.exports = { commands, gitCalls, withoutHeredocs, base, dirOf };

'use strict';
// The shell command parser of flow-guard: splits a command line and unwraps wrappers. Pure functions, no project state.
// What each verb writes lives in flow-cmds.js.
const C = require('./flow-cmds');
// A backslash before one of these is a Windows path separator in the win reading; before a shell character it still escapes.
const WIN_LITERAL = /[^\s'"$`\\;&|<>(){}*?[\]!#]/;
// Inside double quotes bash lets a backslash escape only these; before anything else it stays.
const DQ_ESCAPED = /[$`"\\\n]/;
/** Splits a command line into segments (; && || | and newlines), each a list of words, plus redirect targets. Quotes respected. */
// "< file" and "<<EOF" feed input: that word is read, never written, so it is dropped (it is neither an argument nor a target).
// Two readings of a backslash. Default: bash's own rules (unquoted, it escapes the next character and \<newline> joins lines; in double
// quotes it escapes only $ ` " \ and newline; in single quotes it is literal). win: an unquoted backslash before a plain character stays,
// the Windows-path reading (D:\a\_temp\.claude). flow-walk checks both readings when they differ.
function parse(cmd, win) {
  const segs = []; let words = []; let redirs = []; let w = ''; let has = false; let q = null; let redirNext = false; let inputNext = false;
  const endWord = () => { if (has) { if (redirNext) { redirs.push(w); redirNext = false; } else if (inputNext) inputNext = false; else words.push(w); } w = ''; has = false; };
  const endSeg = () => { endWord(); if (words.length || redirs.length) segs.push({ words, redirs }); words = []; redirs = []; inputNext = false; redirNext = false; };
  for (let i = 0; i < cmd.length; i++) {
    const c = cmd[i];
    if (q) { if (c === q) q = null; else if (c === '\\' && q === '"' && i + 1 < cmd.length && DQ_ESCAPED.test(cmd[i + 1])) { if (cmd[++i] !== '\n') w += cmd[i]; } else w += c; continue; }
    if (c === '"' || c === "'") { q = c; has = true; continue; }
    if (c === '\\' && cmd[i + 1] === '\n') { i++; continue; } // line continuation: both characters go
    if (c === '\\' && i + 1 < cmd.length && !(win && WIN_LITERAL.test(cmd[i + 1]))) { w += cmd[++i]; has = true; continue; }
    if (c === ' ' || c === '\t') { endWord(); continue; }
    // &> and &>> send both streams to the next word: a write, not the end of a segment.
    if (c === '&' && cmd[i + 1] === '>') { endWord(); i++; if (cmd[i + 1] === '>') i++; redirNext = true; continue; }
    // >(...) and <(...) are process substitutions: the command inside is a segment of its own, and no file is the target.
    if ((c === '>' || c === '<') && cmd[i + 1] === '(') { endWord(); redirNext = false; inputNext = false; continue; }
    if (c === ';' || c === '\n' || c === '|' || c === '&' || c === '(' || c === ')') {
      if (c === '&' && (w === '2' || w === '1') && cmd[i - 1] === '>') { w += c; continue; }
      endSeg(); if ((c === '|' || c === '&') && cmd[i + 1] === c) i++; continue;
    }
    if (c === '>') {
      if (/^[0-9]?$/.test(w) && !has || /^[0-9]$/.test(w)) { w = ''; has = false; } else endWord();
      if (cmd[i + 1] === '>' || cmd[i + 1] === '|') i++; // >> appends, >| overwrites: both write the next word
      // >&1, 2>&1, >&-: a stream copy, not a file. Any other word after >& is a file to bash (echo x >& out writes out).
      if (cmd[i + 1] === '&') { i++; const fd = /^[ \t]*([0-9]+-?|-)(?=$|[\s;&|<>()])/.exec(cmd.slice(i + 1)); if (fd) { i += fd[0].length; continue; } }
      redirNext = true; continue;
    }
    if (c === '<') { endWord(); while (cmd[i + 1] === '<' || cmd[i + 1] === '-') i++; if (cmd[i + 1] === '&') { i++; while (/[0-9-]/.test(cmd[i + 1] || '')) i++; continue; } inputNext = true; continue; }
    w += c; has = true;
  }
  endSeg();
  return segs;
}
/** Quotes a word again when it holds spaces, so joining words and parsing them again gives the same words. */
const quote = (w) => (/[\s;&|<>()]/.test(w) ? "'" + w.replace(/'/g, "'\\''") + "'" : w);
// Prefix commands that run the rest of the line (sudo X, timeout 5 X ...). v: the short flags that take a value (in a cluster, the first
// such letter takes the rest of the cluster or else the next word: sudo -Eu root); long: the long flags that take one; skip: plain words
// before the command (timeout's duration, taskset's mask, flock's lock file); out/outLong: flags whose value is a file it writes
// (strace -o f); cmd/cmdLong: a flag whose value is the command (flock -c 'x', script -c 'x'). Only the prefix's own leading flags go:
// the inner command keeps its flags (env sh -c 'x' must stay sh -c 'x').
const P = (v, long, more) => Object.assign({ v: v || '', long: long || [] }, more || {});
const TIMEOUT = P('sk', ['signal', 'kill-after'], { skip: 1 });
const TRACE = { out: 'o', outLong: ['output'] };
const PREFIX = {
  sudo: P('ugpCDhrtUT', ['user', 'group', 'prompt', 'chdir', 'host', 'role', 'type', 'close-from', 'other-user']), doas: P('uC'), pkexec: P('', ['user']),
  run0: P('uGD', ['user', 'group', 'chdir', 'unit', 'property', 'description', 'slice', 'machine', 'nice', 'setenv']),
  nice: P('n', ['adjustment']), env: P('uCP', ['unset', 'chdir', 'block-signal', 'default-signal', 'ignore-signal'], { assigns: true }),
  timeout: TIMEOUT, gtimeout: TIMEOUT, ionice: P('cnpPu', ['class', 'classdata', 'pid', 'pgid', 'uid']), stdbuf: P('ioe', ['input', 'output', 'error']),
  taskset: P('', [], { skip: 1 }), chrt: P('TPD', ['sched-runtime', 'sched-period', 'sched-deadline'], { skip: 1 }),
  time: P('fo', ['format', 'output'], TRACE), exec: P('a'), wsl: P('du', ['distribution', 'user', 'cd']),
  setsid: P(), nohup: P(), command: P(), builtin: P(), start: P(), unbuffer: P(), firejail: P(), faketime: P('', [], { skip: 1 }),
  fakeroot: P('lsi', ['lib', 'faked', 'save-file', 'load-file'], { out: 's', outLong: ['save-file'] }),
  flock: P('wE', ['timeout', 'conflict-exit-code'], { skip: 1, skipWrites: true, cmd: 'c', cmdLong: ['command'] }),
  strace: P('oeEpPsSuXIbaU', ['output', 'trace', 'signal', 'attach', 'user', 'string-limit'], TRACE),
  ltrace: P('oeEpsuAaDnlLxw', ['output', 'library'], TRACE),
  numactl: P('NmCpiP', ['cpunodebind', 'membind', 'physcpubind', 'preferred', 'interleave']),
  'systemd-run': P('pEuMH', ['unit', 'property', 'description', 'slice', 'uid', 'gid', 'setenv', 'working-directory', 'on-calendar', 'on-active', 'machine', 'host', 'nice']),
  nsenter: P('tSG', ['target', 'setuid', 'setgid']), unshare: P('RwSG', ['root', 'wd', 'setuid', 'setgid', 'map-user', 'map-group', 'propagation', 'setgroups']),
  chroot: P('', ['userspec', 'groups'], { skip: 1, root: true }), prlimit: P('p', ['pid']),
  script: P('cEOBIT', ['command', 'echo', 'log-out', 'log-io', 'log-in', 'log-timing', 'logging-format'], { cmd: 'c', cmdLong: ['command'], out: 'OBIT', outLong: ['log-out', 'log-io', 'log-in', 'log-timing'], files: true }),
  proot: P('rbwqkm', ['rootfs', 'bind', 'cwd', 'qemu', 'kernel-release', 'mount']), cpulimit: P('lpe', ['limit', 'pid', 'exe']), trickle: P('udwtnL'), caffeinate: P('tw'),
};
// xargs flags that take a value (xargs -I {} rm {}: {} is the placeholder, rm the command; -rI {} the same).
const XARGS = P('ILnPsdEa', ['arg-file', 'delimiter', 'max-lines', 'max-args', 'max-procs', 'max-chars', 'process-slot-var', 'eof']);
// Shells that run "-c 'X'".
const SHELL_C = /^(bash|sh|zsh|dash|ksh|fish|su|ash|mksh|csh|tcsh|yash|hush)$/;
const SHELL_WRAP = new RegExp('^(bash|sh|zsh|dash|ksh|fish|ash|mksh|csh|tcsh|yash|hush|cmd|cmd\\.exe|powershell|powershell\\.exe|pwsh|pwsh\\.exe|eval|su|npx|xargs|find|parallel|watch|'
  + 'Invoke-Expression|iex|Start-Process|bunx|' + Object.keys(PREFIX).join('|') + ')$', 'i');
/** One option at rest[k] of a prefix with spec: { n: words it takes, val: its value or null, flag: its name, letter: the short letter }. null: no option. */
function option(spec, rest, k) {
  const a = rest[k];
  if (!/^-./.test(a) || a === '--') return null;
  const long = /^--([^=]+)(?:=(.*))?$/s.exec(a);
  if (long) { const takes = spec.long.concat(spec.cmdLong || [], spec.outLong || []).includes(long[1]); return long[2] !== undefined ? { n: 1, val: long[2], flag: long[1] } : { n: takes ? 2 : 1, val: takes ? rest[k + 1] : null, flag: long[1] }; }
  for (let j = 1; j < a.length; j++) {
    if (!(spec.v + (spec.cmd || '') + (spec.out || '')).includes(a[j])) continue;
    return j < a.length - 1 ? { n: 1, val: a.slice(j + 1), letter: a[j] } : { n: 2, val: rest[k + 1], letter: a[j] };
  }
  return { n: 1, val: null };
}
/** The command after a prefix's own flags (PREFIX), then a "> file" for each file the prefix itself writes. null: it cannot be read
 *  (chroot into another root). env -S 'x y' splits its value into the command. */
function afterPrefix(v, rest) {
  const spec = PREFIX[v]; let k = 0; let split = ''; let cmd = null; const files = [];
  const take = (o) => {
    if (o.val === null || o.val === undefined) return;
    if ((o.letter && (spec.out || '').includes(o.letter)) || (o.flag && (spec.outLong || []).includes(o.flag))) files.push(o.val);
    if ((o.letter && o.letter === spec.cmd) || (o.flag && (spec.cmdLong || []).includes(o.flag))) cmd = o.val;
  };
  while (k < rest.length) {
    const a = rest[k];
    if (a === '--') { k++; break; }
    if (spec.assigns && /^[A-Za-z_][A-Za-z0-9_]*=/.test(a)) { k++; continue; }
    if (v === 'env' && /^-[a-zA-Z]*S/.test(a)) { const j = a.indexOf('S'); split = j < a.length - 1 ? a.slice(j + 1) : rest[k + 1] || ''; k += j < a.length - 1 ? 1 : 2; continue; }
    if (v === 'env' && /^--split-string(=|$)/.test(a)) { split = a.includes('=') ? a.slice(a.indexOf('=') + 1) : rest[k + 1] || ''; k += a.includes('=') ? 1 : 2; continue; }
    const o = option(spec, rest, k); if (!o) break;
    take(o); k += o.n;
  }
  for (let n = 0; n < (spec.skip || 0) && k < rest.length; n++, k++) {
    if (spec.root && !/^\/+$/.test(rest[k])) return null; // chroot <dir>: the command's paths are inside <dir>
    if (spec.skipWrites) files.push(rest[k]);
  }
  if (spec.cmd && rest[k] !== undefined) { const o = option(spec, rest, k); if (o && o.n) { take(o); if (cmd !== null) k += o.n; } }
  if (spec.files) { files.push(...rest.slice(k)); k = rest.length; } // script [file]: the file is its log, not a command
  const line = cmd !== null ? cmd : rest.slice(k).map(quote).join(' ');
  return [split ? split + (line ? ' ' + line : '') : line].concat(files.map((x) => '> ' + quote(x)));
}
// busybox rm, toybox sh -c, busybox.static ash -c: the applet is the command.
const BUSYBOX = /^(busybox|toybox)([.-]static)?(\.exe)?$/i;
/** The words with busybox/toybox taken off the front: { words, install } where install lists the folders "busybox --install [-s] dir"
 *  writes its links into (then words is empty). One reading for the engine (flow-walk) and the generic rules (guards/cmd.js). */
function applet(words) {
  let ws = words;
  while (ws.length > 1 && BUSYBOX.test(String(ws[0]).replace(/^.*[\\/]/, ''))) {
    if (ws[1] === '--install') return { words: [], install: ws.slice(2).filter((a) => !/^-/.test(a)) };
    ws = ws.slice(1);
  }
  return { words: ws, install: [] };
}
/** The inner command of a wrapper: bash -c "X", cmd /c X, powershell -c X, eval X, sudo X, xargs rm, find ... -exec X ;  */
function inner(words) {
  const v = (words[0] || '').replace(/^.*[\\/]/, '').toLowerCase();
  const rest = words.slice(1);
  if (SHELL_C.test(v)) { const k = rest.findIndex((a) => /^-[a-z]*c$/.test(a)); return k >= 0 ? [rest.slice(k + 1).join(' ')] : null; }
  if (/^cmd(\.exe)?$/.test(v)) { const k = rest.findIndex((a) => /^\/[ck]$/i.test(a)); return k >= 0 ? [rest.slice(k + 1).join(' ')] : null; }
  if (/^(powershell|pwsh)(\.exe)?$/.test(v)) { const k = rest.findIndex((a) => /^-(c|command|encodedcommand|ec|file|f)$/i.test(a)); if (k >= 0 && /^-(e|ec|encodedcommand)/i.test(rest[k])) return null; return k >= 0 ? [rest.slice(k + 1).join(' ')] : null; }
  if (v === 'eval' || v === 'invoke-expression' || v === 'iex') return [rest.join(' ')];
  if (Object.prototype.hasOwnProperty.call(PREFIX, v)) return afterPrefix(v, rest);
  if (v === 'xargs' || v === 'parallel' || v === 'watch') {
    let k = 0; while (k < rest.length && /^-/.test(rest[k])) k += v === 'xargs' ? option(XARGS, rest, k).n : 1;
    return k < rest.length ? [rest.slice(k).map(quote).join(' ') + ' __UNKNOWN_ARGS__'] : null;
  }
  if (v === 'find') {
    if (rest.some((a) => /^-(delete|fprint|fprintf|fls)$/.test(a))) return null;
    const k = rest.findIndex((a) => /^-(exec|execdir|ok|okdir)$/.test(a)); return k >= 0 ? [rest.slice(k + 1).filter((a) => a !== ';' && a !== '+').join(' ').replace(/\{\}/g, '__UNKNOWN_ARGS__')] : [];
  }
  // npx/bunx: the tool's own flags stay (npx prettier --write x); only npx's flags before the tool go.
  if (v === 'npx' || v === 'bunx') { let k = 0; while (k < rest.length && /^-/.test(rest[k])) k += /^(-p|--package)$/.test(rest[k]) ? 2 : 1; return [rest.slice(k).map(quote).join(' ')]; }
  if (v === 'start-process') return null;
  return [];
}

module.exports = { parse, writes: C.writes, inner, applet, quote, SHELL_WRAP, FS_WRITE_CALL: C.FS_WRITE_CALL, NULLS: C.NULLS };

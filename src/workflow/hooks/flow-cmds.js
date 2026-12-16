'use strict';
// What one simple command writes, verb by verb. Pure: words in, write targets out; flow-walk resolves the paths.
// An entry is a path string, '.' (anywhere in the folder it runs in), '__UNKNOWN_ARGS__' (paths read from input), or an object:
//   { path, mkdir }     a new empty folder: only its name can clash with a protected file
//   { path, redirect }  output like "> file" (tee)
//   { git, discard }    git moves the working tree (pull, merge, checkout <ref>, stash, reset --hard) or throws untracked files away (clean)
//   { unsure }          the targets come from data the guard cannot read (a diff, a script)
// null still means "an inline script writes files".
const NULLS = /^(\/dev\/null|nul|\$null)$/i;
const ALL_ARGS = /^(rm|rmdir|del|erase|rd|mv|move|ren|rename|touch|truncate|unlink)$/i;
// Calls that write, move, delete or run something else, in the inline code of node/python/ruby/perl/php/deno/bun. A "$" counts too:
// in a shell it may expand to any code, in perl/php/ruby it builds paths the guard cannot read.
const FS_CALLS = [
  'writeFileSync', 'writeFile', 'writeSync', 'appendFileSync', 'appendFile', 'rmSync', 'rmdirSync', 'unlinkSync', 'renameSync', 'copyFileSync', 'cpSync', 'cp',
  'symlinkSync', 'linkSync', 'mkdirSync', 'createWriteStream', 'truncateSync', 'ftruncateSync', 'execSync', 'execFileSync', 'spawnSync', 'exec', 'spawn',
  'child_process', 'subprocess', 'write_text', 'write_bytes', 'touch', 'shutil\\.\\w+', 'os\\.(remove|rename|replace|unlink|makedirs|mkdir|rmdir|system|popen)',
  'File\\.(write|open|delete|rename|unlink|symlink)', 'FileUtils', 'IO\\.write', '(Deno|Bun)\\.\\w+',
  'file_put_contents', 'fopen', 'unlink', 'rename', 'system',
].join('|');
const FS_WRITE_CALL = new RegExp('\\$|`|\\b(' + FS_CALLS + ')\\b'
  + '|open\\([^)]*,\\s*(mode\\s*=\\s*)?[\'"][wax+]'
  + '|open\\s*\\(?\\s*[A-Za-z]\\w*\\s*,\\s*[\'"]?\\s*[>+|]');
const INLINE_FLAG = /^(-[a-zA-Z]*[eEcpr]|--eval|--print|eval)$/;
const AWK_WRITE = /\bprintf?\b[^;}]*[>|]|system\s*\(/;
const isFlag = (a) => /^-/.test(a);
// chmod/chown/chgrp: the first word that is not an option is the mode or owner, not a path (unless --reference=f gives it).
const MODE_AS_FLAG = /^-[rwxXst]+(,.*)?$/; // chmod -x: a mode that looks like an option
function permPaths(args) {
  const ref = args.some((a) => /^--reference(=|$)/.test(a)); const out = []; let skipped = ref; let after = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (!after && a === '--') { after = true; continue; }
    if (!after && /^--reference$/.test(a)) { i++; continue; }
    if (!after && isFlag(a) && !MODE_AS_FLAG.test(a)) continue;
    if (!skipped) { skipped = true; continue; }
    out.push(a);
  }
  return out;
}

/** The values of a flag: "-o x", "--output x" and "--output=x". */
function valuesOf(args, flag) {
  const out = [];
  args.forEach((a, i) => {
    const eq = /^(--?[A-Za-z-]+)=(.*)$/.exec(a);
    if (eq && flag.test(eq[1])) out.push(eq[2]); else if (flag.test(a) && args[i + 1] !== undefined) out.push(args[i + 1]);
  });
  return out;
}
/** Positional words, skipping the values of flags that take one. */
function positional(args, valued) {
  const out = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--') { out.push(...args.slice(i + 1)); break; }
    if (isFlag(a)) { if (valued && valued.test(a) && !a.includes('=')) i++; continue; }
    out.push(a);
  }
  return out;
}
/** tar: extracting writes anywhere in its folder ('.', moved by -C before this); creating writes the -f file. */
function tarWrites(args) {
  const lead = /^[A-Za-z]+$/.test(args[0] || '') ? args[0] : '';
  const shorts = [lead].concat(args.filter((a) => /^-[A-Za-z]+$/.test(a)).map((a) => a.slice(1))).join('');
  if (/x/.test(shorts) || args.some((a) => /^--(extract|get)$/.test(a))) return ['.'];
  if (!/[cru]/.test(shorts) && !args.some((a) => /^--(create|append|update)$/.test(a))) return [];
  const long = args.find((a) => /^--file=/.test(a)); if (long) return [long.slice(7)];
  const k = args.findIndex((a, i) => (i === 0 && a === lead && /f/.test(a)) || (/^-[A-Za-z]+$/.test(a) && /f/.test(a)));
  return k >= 0 && args[k + 1] && args[k + 1] !== '-' ? [args[k + 1]] : [];
}
/** The folders "-t dir" names for cp, mv, install and ln, in every spelling: -t d, -td, a cluster (-ft d, -ftd), --target-directory d|=d
 *  (a shorter --t= is written in full before this, flow-paths longOpts). A letter that takes its own value first (-S suffix) ends the cluster. */
function targetDirs(args, verb) {
  const own = /^install$/i.test(verb) ? 'gmoS' : 'S'; const out = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i]; if (a === '--') break;
    if (a === '--target-directory') { if (args[i + 1] !== undefined) out.push(args[++i]); continue; }
    if (a.startsWith('--target-directory=')) { out.push(a.slice(19)); continue; }
    if (!/^-[A-Za-z]/.test(a)) continue;
    for (let j = 1; j < a.length; j++) {
      if (a[j] === 't') { if (j < a.length - 1) out.push(a.slice(j + 1)); else if (args[i + 1] !== undefined) out.push(args[++i]); break; }
      if (own.includes(a[j])) { if (j === a.length - 1) i++; break; }
    }
  }
  return out;
}
/** cp, install, ln, copy, xcopy, robocopy: only the destination is written; the sources are reads. */
function destOf(args, verb) {
  const t = /^(cp|install|ln)$/i.test(verb) ? targetDirs(args, verb) : []; if (t.length) return t;
  const ps = positional(args, /^(-t|-m|--mode|-o|--owner|-g|--group|-S|--suffix)$/);
  if (/^robocopy$/i.test(verb)) return ps.slice(1, 2);
  if (ps.length >= 2) return ps.slice(-1);
  return /^ln$/i.test(verb) && ps.length === 1 ? [ps[0].replace(/^.*[\\/]/, '')] : ['.']; // "ln -s x" links x into the folder
}
const ZIP = { gzip: ['.gz', false], gunzip: ['.gz', true], bzip2: ['.bz2', false], bunzip2: ['.bz2', true], xz: ['.xz', false], unxz: ['.xz', true] };
/** gzip x replaces x by x.gz (gunzip the other way): both names are written. -c, -l and -t write nothing of their own. */
function zipWrites(verb, args) {
  if (args.some((a) => /^(-[a-zA-Z]*[clt]|--(stdout|to-stdout|list|test))$/.test(a))) return [];
  const [ext, unzip0] = ZIP[verb.toLowerCase()]; const unzip = unzip0 || args.some((a) => /^(-[a-zA-Z]*d|--decompress)$/.test(a));
  const other = (p) => (unzip ? p.replace(new RegExp(ext.replace('.', '\\.') + '$'), '') : p + ext);
  return positional(args, /^(-S|--suffix)$/).flatMap((p) => [p, other(p)]);
}
// PowerShell cmdlets: which parameter (or position) names the file written. Unreadable or missing -> unsure.
const PS_SWITCH = /^-(Force|Recurse|Append|NoNewline|NoClobber|PassThru|WhatIf|Confirm|Container|Raw|AsByteStream)$/i;
const PS = {
  'set-content': 'path', sc: 'path', 'add-content': 'path', ac: 'path', 'clear-content': 'path', clc: 'path', 'new-item': 'path', ni: 'path',
  'remove-item': 'path', ri: 'path', 'out-file': 'file', 'copy-item': 'dest', cpi: 'dest',
  'move-item': 'both', mi: 'both', 'rename-item': 'rename', rni: 'rename',
};
function psWrites(kind, args) {
  if (args.some((a) => /^-WhatIf$/i.test(a))) return [];
  const named = {}; const pos = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i]; const m = /^-([A-Za-z]+)(?::(.*))?$/.exec(a);
    if (!m) { pos.push(a); continue; }
    if (PS_SWITCH.test(a) || m[2] !== undefined) { if (m[2] !== undefined) named[m[1].toLowerCase()] = m[2]; continue; }
    named[m[1].toLowerCase()] = args[++i];
  }
  const p = named.path || named.literalpath || (kind === 'file' ? named.filepath : undefined) || pos[0];
  const dest = named.destination || pos[1]; const newName = named.newname || pos[1];
  const renamed = p && newName ? p.replace(/[^\\/]*$/, '') + newName : undefined;
  const out = kind === 'dest' ? [dest] : kind === 'both' ? [p, dest] : kind === 'rename' ? [p, renamed] : [p];
  return out.some((x) => x === undefined) ? [{ unsure: 'the path of this PowerShell command cannot be read' }] : out;
}
const GIT_READ = [
  'status', 'diff', 'log', 'show', 'blame', 'grep', 'branch', 'remote', 'fetch', 'push', 'rev-parse', 'ls-files', 'ls-remote', 'ls-tree', 'config', 'tag',
  'describe', 'shortlog', 'add', 'commit', 'reflog', 'cat-file', 'whatchanged', 'rev-list', 'show-ref', 'for-each-ref', 'help', 'version', 'notes',
  'count-objects', 'fsck', 'gc', 'init', 'archive', 'bundle', 'merge-base', 'name-rev', 'var', // config and format-patch: gitWrites
  // Read-only plumbing: no flag of theirs writes the tree, but the diff options' --output <file> (refused below for every verb).
  'check-ignore', 'check-attr', 'diff-tree', 'diff-index', 'diff-files', 'show-branch', 'cherry', 'range-diff',
  'annotate', 'merge-tree', 'show-index', 'verify-commit', 'verify-tag', 'verify-pack', 'check-ref-format', 'check-mailmap',
  'get-tar-commit-id', 'patch-id', 'column', 'stripspace', 'request-pull',
];
const GIT_VALUED = /^(-c|-b|-B|--branch|--depth|-o|--origin|--reference|--config|--template|-j|-m|-F|--file|-C|-s|--source)$/;
// Whole-tree moves. In a project they pass from the build phase on: what they change in a sealed file (a locked test, the plan)
// is caught after the fact by flow-seal.js. In a phase where no project file may change, and in a home (the kit), they are blocked.
const GIT_TREE = ['pull', 'merge', 'rebase', 'cherry-pick', 'revert', 'switch', 'bisect'];
/** git: what it writes. exists(p) says whether a word is a file on disk (git checkout x: a file or a branch). */
function gitWrites(args, exists) {
  const ps = positional(args, GIT_VALUED);
  const sub = (ps[0] || '').toLowerCase(); const rest = ps.slice(1); const has = (re) => args.some((a) => re.test(a));
  const tag = (list) => list.map((p) => (typeof p === 'string' ? { path: p, gitSub: sub } : p));
  // The diff options' --output=<file> (diff, log, show, diff-tree ...) writes that file.
  const o = args.findIndex((a) => /^--output(=|$)/.test(a));
  if (o >= 0) return tag([args[o].includes('=') ? args[o].slice(9) : args[o + 1] || '.']);
  // What changes what git shows the hooks (the tree hash, flow-tree.js): a config value, an index flag, a replace ref. And format-patch
  // writes one file per commit into its folder unless --stdout.
  if (sub === 'config') return configWrites(args.slice(args.findIndex((a) => a.toLowerCase() === 'config') + 1), sub);
  const INDEX_FLAGS = /^--(no-)?(assume-unchanged|skip-worktree|fsmonitor-valid)$|^--(cacheinfo|index-info|chmod=?.*|really-refresh)$/;
  if (sub === 'update-index' && has(INDEX_FLAGS)) return [{ path: '.', gitSub: sub }];
  if (sub === 'replace') return [{ path: '.', gitSub: sub }];
  if (sub === 'format-patch') return has(/^--stdout$/) ? [] : tag([valuesOf(args, /^(-o|--output-directory)$/)[0] || '.']);
  if (GIT_READ.includes(sub) || sub === '') return [];
  if (sub === 'clone') return tag([rest[1] || (rest[0] || '').replace(/[\\/]+$/, '').replace(/^.*[\\/:]/, '').replace(/\.git$/i, '') || '.']);
  if (sub === 'worktree') {
    const op = (rest[0] || '').toLowerCase();
    return op === 'add' || op === 'remove' || op === 'move' ? tag(rest.slice(1, op === 'move' ? 3 : 2)) : [];
  }
  if (sub === 'apply' || sub === 'am') {
    return has(/^--(check|stat|numstat|summary|show-current-patch|abort|quit)$/) ? [] : [{ unsure: 'git ' + sub + ' writes whatever files the patch names' }];
  }
  if (sub === 'checkout' && has(/^-[bB]$|^--orphan$/) && !args.includes('--')) return [];
  if (sub === 'switch' && has(/^(-c|-C|--create|--force-create|--orphan)$/)) return [];
  if (args.includes('--')) return tag(args.slice(args.indexOf('--') + 1));
  if (sub === 'restore' || sub === 'rm' || sub === 'mv') return tag(rest.length ? rest : ['.']);
  if (sub === 'checkout') {
    // "git checkout <ref> <paths>": a first word that is not a file is a ref (HEAD, main, a1b2c3), never a path to check.
    if (!rest.length) return [{ git: sub }];
    const paths = exists(rest[0]) ? rest : rest.slice(1);
    return paths.length ? tag(paths) : [{ git: sub }];
  }
  if (sub === 'reset') return has(/^--(hard|merge|keep)$/) ? [{ git: 'reset --hard' }] : [];
  if (sub === 'stash') {
    const op = (rest[0] || 'push').toLowerCase();
    if (['list', 'show', 'drop', 'clear', 'create', 'store', 'branch'].includes(op)) return [];
    return [{ git: op === 'pop' || op === 'apply' ? 'stash ' + op : 'stash' }];
  }
  if (sub === 'clean') return has(/^-[a-zA-Z]*n|^--dry-run$/) ? [] : [{ git: 'clean', discard: true }];
  if (GIT_TREE.includes(sub)) return [{ git: sub }];
  return [{ path: '.', gitSub: sub }];
}
/** git config: reading stays free; a value, --add, --unset(-all), --replace-all, --edit, --rename-section, --remove-section (and the
 *  newer set, unset, edit, rename-section, remove-section) write the config file: --file's, ~/.gitconfig with --global, else .git/config. */
function configWrites(a, sub) {
  const valued = /^(-f|--file|--blob|--type|--default|--comment|--value)$/; const ps = positional(a, valued); const has = (re) => a.some((x) => re.test(x));
  const reads = has(/^(--get|--get-all|--get-regexp|--get-urlmatch|--get-color|--get-colorbool|--list|-l)$/) || /^(get|list)$/.test(ps[0] || '');
  const write = has(/^(--add|--unset|--unset-all|--replace-all|--edit|-e|--rename-section|--remove-section)$/)
    || /^(set|unset|edit|rename-section|remove-section)$/.test(ps[0] || '') || (!reads && ps.length >= 2);
  if (!write) return [];
  const file = valuesOf(a, /^(-f|--file)$/)[0]; return [{ path: file || (has(/^--global$/) ? '~/.gitconfig' : '.git/config'), gitSub: sub }];
}
const PKG_SUB = /^(i|install|ci|add|remove|rm|uninstall|un|update|up|upgrade|dedupe|prune|link|pkg|set-script|init|version)$/;

/** Paths this command writes (see the entry kinds above), or null when an inline script writes files. */
function writes(seg, exists) {
  const ws = seg.words.filter((x, i) => !(i === 0 && /^[A-Za-z_]+=/.test(x)));
  const [v, ...args] = ws; const verb = (v || '').replace(/^.*[\\/]/, ''); const lv = verb.toLowerCase();
  const paths = args.filter((a) => !isFlag(a));
  const out = seg.redirs.filter((t) => !NULLS.test(t));
  const ex = exists || (() => false);
  if (lv === 'sed' && args.some((a) => /^-[a-zA-Z]*i|^--in-place/.test(a))) return out.concat(paths.slice(-1));
  if (lv === 'perl' && args.some((a) => /^-[a-zA-Z]*i/.test(a))) return out.concat(paths.slice(-1));
  if (PS[lv]) return out.concat(psWrites(PS[lv], args));
  if (/^(chmod|chown|chgrp)$/i.test(verb)) return out.concat(permPaths(args));
  if (ALL_ARGS.test(verb)) return out.concat(paths.length ? paths : ['.'], /^mv$/i.test(verb) ? targetDirs(args, verb) : []);
  if (/^(cp|copy|xcopy|robocopy|install|ln)$/i.test(verb)) {
    const dirs = lv === 'install' && args.some((a) => /^(-d|--directory)$/.test(a));
    return out.concat(dirs ? paths.map((p) => ({ path: p, mkdir: true })) : destOf(args, verb));
  }
  if (/^(mkdir|md)$/i.test(verb)) return out.concat(paths.map((p) => ({ path: p, mkdir: true })));
  if (lv === 'tee') return out.concat(paths.map((p) => ({ path: p, redirect: true })));
  if (lv === 'patch') return out.concat(args.some((a) => a === '--dry-run') ? [] : [{ unsure: 'patch writes whatever files the diff names' }]);
  if (ZIP[lv]) return out.concat(zipWrites(verb, args));
  if (lv === 'sort') return out.concat(valuesOf(args, /^(-o|--output)$/));
  if (lv === 'git') return out.concat(gitWrites(args, ex));
  const sub = (paths[0] || '').toLowerCase();
  if (/^(npm|pnpm|yarn|bun)$/i.test(verb) && PKG_SUB.test(sub)) {
    // A plain install only fills node_modules and the lockfile from package.json. Adding a package changes package.json.
    return /^(i|install|ci|add)$/.test(sub) && paths.length === 1 ? out : out.concat([{ path: 'package.json', pkg: true }]);
  }
  const runtime = /^(node|nodejs|python[0-9.]*|py|deno|bun|ruby|perl|php)$/i.test(verb);
  if (runtime && args.some((a) => INLINE_FLAG.test(a)) && FS_WRITE_CALL.test(args.join(' '))) return null;
  if (/^[gmn]?awk$/i.test(verb) && args.some((a) => AWK_WRITE.test(a))) return null;
  if (lv === 'curl') {
    const all = args.some((a) => /^(-[a-zA-Z]*O|--remote-name)$/.test(a)) ? ['.'] : [];
    return out.concat(valuesOf(args, /^(-[a-zA-Z]*o|--output)$/), all);
  }
  if (lv === 'wget') {
    const o = valuesOf(args, /^(-O|--output-document)$/); const p = valuesOf(args, /^(-P|--directory-prefix)$/);
    return out.concat(o.length ? o : p.length ? p : args.includes('--spider') ? [] : ['.']);
  }
  if (lv === 'dd') return out.concat(args.filter((a) => /^of=/i.test(a)).map((a) => a.slice(3)));
  if (lv === 'rsync') { const dest = paths[paths.length - 1]; return paths.length >= 2 && !/^[^/\\]*@?[^/\\]{2,}:/.test(dest) ? out.concat([dest]) : out; }
  if (lv === 'unzip') {
    if (args.some((a) => /^-[a-zA-Z]*[lvtzZp]/.test(a))) return out;
    const k = args.indexOf('-d'); return out.concat([k >= 0 && args[k + 1] ? args[k + 1] : '.']);
  }
  if (/^(tar|bsdtar)$/i.test(verb)) return out.concat(tarWrites(args));
  return out;
}

// .NET file calls in PowerShell: [IO.File]::WriteAllText('x', ...). The parser splits on "(", so they are read from the raw text.
const DOTNET = /\[(?:System\.)?IO\.(?:File|Directory|FileInfo|DirectoryInfo)\]::(\w+)\s*\(([^()]*)\)/gi;
const DOTNET_WRITE = /^(Write|Append|Create|Delete|Move|Copy|Replace|Set|Open|Encrypt|Decrypt)/i;
/** The paths of .NET write calls in a command: strings, or { unsure } when a call's path is not a plain literal. */
function dotnetWrites(cmd) {
  const out = []; let m; DOTNET.lastIndex = 0;
  while ((m = DOTNET.exec(cmd))) {
    if (!DOTNET_WRITE.test(m[1])) continue;
    const lits = []; let q; const re = /'([^']*)'|"([^"]*)"/g;
    while ((q = re.exec(m[2]))) lits.push(q[1] !== undefined ? q[1] : q[2]);
    const firstArg = m[2].split(',')[0].trim();
    if (!lits.length || !/^['"]/.test(firstArg) || lits.some((l, i) => i === 0 && /\$/.test(l))) {
      out.push({ unsure: 'a .NET file call (' + m[1] + ') with a path the guard cannot read' }); continue;
    }
    out.push(...(/^Copy/i.test(m[1]) && lits.length >= 2 ? lits.slice(1, 2) : /^Move|^Replace/i.test(m[1]) ? lits.slice(0, 2) : lits.slice(0, 1)));
  }
  return out;
}

/** A nested Claude Code session run from a shell (words after wrappers): claude, claude-code, the package @anthropic-ai/claude-code
 *  (any @version, by npx, npm exec, pnpm dlx ...), or a JS runtime (node, bun, deno, tsx) running a script of that package. The options
 *  that make it one: --agents / --agent (agents defined for that session only, a supervisor among them that no hook can check), -p /
 *  --print (a headless session of its own), and -c / --continue, -r / --resume, --session-id, --fork-session (they reuse or name a
 *  session id, so its writes would pass for this flow's session). The option, or null. A bare `claude` stops at the "--" that ends its
 *  options; a package spec reads past it (npm exec <pkg> -- <args>: the args are the tool's). A short cluster with p, c or r counts. */
const CLAUDE_BIN = /^claude(-code)?(\.(exe|cmd|ps1|[cm]?js))?$/i;
const JS_RUN = /^(node|nodejs|bun|deno|tsx|ts-node)(\.exe)?$/i;
const CLAUDE_OPT = (a) => /^--(agents?|print|continue|resume|session-id|fork-session)(=|$)/i.test(a) || /^-[a-zA-Z]*[pcr][a-zA-Z]*$/.test(a);
/** A package spec or a script path of Claude Code: the last name without its @version is claude or claude-code, or the path runs through
 *  a claude-code folder, or ends in claude or cli.js under @anthropic-ai. */
function claudeWord(w) {
  const s = String(w || '').replace(/\\/g, '/'); const last = s.replace(/\/+$/, '').replace(/^.*\//, '').replace(/^(.+?)@[^@]*$/, '$1');
  return CLAUDE_BIN.test(last) || /(^|\/)claude-code(@[^/]*)?(\/|$)/i.test(s) || /@anthropic-ai\/(.+\/)?(claude|cli\.[cm]?js)$/i.test(s);
}
function nestedClaude(ws) {
  let k = 0; const v = String(ws[0] || '').replace(/^.*[\\/]/, '');
  if (JS_RUN.test(v)) { k = ws.findIndex((a, i) => i > 0 && !/^-/.test(a) && !/^(run|x|exec)$/i.test(a)); if (k < 0 || !claudeWord(ws[k])) return null; }
  else if (!claudeWord(ws[0])) return null;
  const args = ws.slice(k + 1); const spec = k > 0 || /[@/\\]/.test(String(ws[0] || '')) && !CLAUDE_BIN.test(v); const end = spec ? -1 : args.indexOf('--');
  return (end < 0 ? args : args.slice(0, end)).find((a) => a !== '--' && CLAUDE_OPT(a)) || null;
}

module.exports = { writes, dotnetWrites, positional, nestedClaude, claudeWord, FS_WRITE_CALL, NULLS };

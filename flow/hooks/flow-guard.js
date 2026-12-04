#!/usr/bin/env node
'use strict';
// PreToolUse hook for Edit, Write, MultiEdit, NotebookEdit, Bash and PowerShell.
// Exit 2 blocks the tool call; the text on stderr is shown to the agent as the reason.
const path = require('path');
const L = require('./flow-lib');
const input = L.readStdin();
const dir = L.projectDir(input);
const state = L.readState(dir);
const block = (why) => { process.stderr.write('[flow-guard] Blocked: ' + why + '\nIf this block is wrong, tell the user. They can type /flow add <file> or /flow off.\n'); process.exit(2); };
if (state && state.corrupt) block('.flow/state.json is damaged, so the flow cannot tell what is allowed. Tell the user: fix or delete .flow/state.json, or type /flow off.');
if (!L.isOn(state)) process.exit(0);
const STATE_CLI = 'node "' + L.norm(__dirname) + '/flow-state.js"';
const tool = input.tool_name || '';
const ti = input.tool_input || {};

const code = state.type !== 'research';
const NO_EDIT = code ? ['questions', 'plan', 'reproduce', 'retro', 'explain'] : ['questions'];
const noEdit = () => NO_EDIT.includes(state.phase);
const whyNoEdit = () => (state.phase === 'plan' || state.phase === 'questions' ? 'the plan is not approved yet (phase: ' + state.phase + '). Only files under .flow/ may change now.' : 'no project file may change in the ' + state.phase + ' phase. Only files under .flow/ may change now.');
// Files the agent never writes. The plan files freeze once the user approved them.
function protectedWhy(r) {
  if (/^\.flow\/(state\.json|VERIFY\.md)$/i.test(r) || /^\.flow\/state\.json\./i.test(r)) return r + ' is written by the hooks only.';
  if (/^\.flow\/[^/]+\.html$/i.test(r)) return r + ' is built by build-page.js only (run PAGE).';
  if (/^\.flow\/config\.json$/i.test(r)) return r + ' is set by the user only (it holds the test commands).';
  if (state.approvals && state.approvals.plan && /^\.flow\/(plan|tasks)\.json$/i.test(r)) return r + ' is frozen: the user approved this plan. A change to the plan goes through the user.';
  return null;
}
const home = L.home();
const startDir = L.norm(path.resolve(dir, input.cwd || dir));
// Windows ignores trailing dots and spaces and reads "file::$DATA" as the file itself: strip both before any check.
const clean = (p) => L.norm(p).split('/').map((part, i) => (i === 0 && /^[A-Za-z]:$/.test(part) ? part : part.replace(/:.*$/, '').replace(/[. ]+$/, (m) => (part === m ? m : '')))).join('/');
const absOf = (p, base) => clean(path.resolve(base || startDir, String(p).replace(/^~(?=\/|\\|$)/, home)));
const isHookFile = (abs) => {
  const a = L.lower(abs), h = L.lower(home) + '/.claude';
  return a.startsWith(h + '/hooks/flow-') || a.startsWith(h + '/flow-state/') || a === h + '/flow-state' || a === h + '/settings.json' || a === h + '/settings.local.json' || a === h + '/skills/flow/build-page.js' || a === h + '/skills/flow/page-template.html';
};

function checkFile(file, base) {
  const abs = absOf(file, base);
  if (isHookFile(abs)) block('the flow hooks and Claude settings cannot be changed while a flow is open.');
  const r = L.rel(dir, abs);
  if (r === null) return; // outside the project
  const p = protectedWhy(r); if (p) block(p);
  if (r.startsWith('.flow/')) return;
  if (noEdit()) block(whyNoEdit());
  if (!code) return;
  const owner = (state.tasks || []).find((t) => L.matchAny(t.tests, r));
  if (owner || L.isTestFile(r)) {
    if (owner && owner.locked) block(r + ' is locked: it already ran red for ' + owner.id + '. A test is not changed to make it pass. New tests go in a new test file. If this test itself is wrong, ask the user to type /flow unlock.');
    return;
  }
  if (state.phase === 'tests') block('tests first. In the tests phase only test files may change. ' + r + ' is not a test file.');
  if (state.phase === 'build') {
    const cur = L.currentTask(state);
    if (!cur) block('no current task. Run: ' + STATE_CLI + ' task <id>');
    if (!L.matchAny(cur.files, r)) {
      const other = (state.tasks || []).find((t) => L.matchAny(t.files, r));
      block(r + ' is not in task ' + cur.id + ' (its files: ' + cur.files.join(', ') + ').' + (other ? ' It belongs to ' + other.id + ': run ' + STATE_CLI + ' task ' + other.id : ' Out-of-scope ideas go to .flow/LATER.md.'));
    }
    if (!cur.redSeen) block('the test of ' + cur.id + ' has not run red yet. Write the test, then run: ' + STATE_CLI + ' red');
  } else {
    const owner2 = (state.tasks || []).find((t) => L.matchAny(t.files, r));
    if (!owner2) block(r + ' is not in any task of the approved plan.');
    if (!owner2.redSeen) block('the test of ' + owner2.id + ' never ran red.');
  }
}

// ---- shell -------------------------------------------------------------------------------------------
/** Splits a command line into segments (; && || | and newlines), each a list of words, plus redirect targets. Quotes respected. */
function parse(cmd) {
  const segs = []; let words = []; let redirs = []; let w = ''; let has = false; let q = null; let redirNext = false;
  const endWord = () => { if (has) { if (redirNext) { redirs.push(w); redirNext = false; } else words.push(w); } w = ''; has = false; };
  const endSeg = () => { endWord(); if (words.length || redirs.length) segs.push({ words, redirs }); words = []; redirs = []; };
  for (let i = 0; i < cmd.length; i++) {
    const c = cmd[i];
    if (q) { if (c === q) q = null; else if (c === '\\' && q === '"' && i + 1 < cmd.length) w += cmd[++i]; else w += c; continue; }
    if (c === '"' || c === "'") { q = c; has = true; continue; }
    if (c === '\\' && i + 1 < cmd.length && !/[a-zA-Z]/.test(cmd[i + 1])) { w += cmd[++i]; has = true; continue; }
    if (c === ' ' || c === '\t') { endWord(); continue; }
    if (c === ';' || c === '\n' || c === '|' || c === '&' || c === '(' || c === ')') {
      if (c === '&' && (w === '2' || w === '1') && cmd[i - 1] === '>') { w += c; continue; }
      endSeg(); if ((c === '|' || c === '&') && cmd[i + 1] === c) i++; continue;
    }
    if (c === '>') {
      if (/^[0-9]?$/.test(w) && !has || /^[0-9]$/.test(w)) { w = ''; has = false; } else endWord();
      if (cmd[i + 1] === '>') i++;
      if (cmd[i + 1] === '&') { i++; while (/[0-9-]/.test(cmd[i + 1] || '')) i++; continue; } // >&1, 2>&1: not a file
      redirNext = true; continue;
    }
    if (c === '<') { endWord(); continue; }
    w += c; has = true;
  }
  endSeg();
  return segs;
}
const NULLS = /^(\/dev\/null|nul|\$null)$/i;
const WRITE_VERB = /^(rm|rmdir|del|erase|rd|mv|move|ren|rename|cp|copy|xcopy|robocopy|tee|touch|truncate|patch|ln|chmod|unlink|install|Set-Content|Add-Content|Out-File|Remove-Item|Move-Item|Copy-Item|New-Item|Rename-Item|Clear-Content|sc|ac|ri|mi|ci|ni)$/i;
const FS_WRITE_CALL = /\$|\b(writeFileSync|writeFile|writeSync|appendFileSync|appendFile|rmSync|rmdirSync|unlinkSync|renameSync|copyFileSync|cpSync|cp|symlinkSync|linkSync|mkdirSync|createWriteStream|truncateSync|ftruncateSync|open\([^)]*['"][wa]|write_text|write_bytes|shutil\.(move|copy|rmtree)|os\.(remove|rename|unlink))\b/;

/** Words that are paths this command writes to, or null when the command changes files in a way we cannot name. */
function writes(seg) {
  const ws = seg.words.filter((x, i) => !(i === 0 && /^[A-Za-z_]+=/.test(x)));
  const [v, ...args] = ws; const verb = (v || '').replace(/^.*[\\/]/, '');
  const paths = args.filter((a) => !/^-/.test(a));
  const out = seg.redirs.filter((t) => !NULLS.test(t));
  if (/^sed$/i.test(verb) && args.some((a) => /^-[a-zA-Z]*i|^--in-place/.test(a))) return out.concat(paths.slice(-1));
  if (/^perl$/i.test(verb) && args.some((a) => /^-[a-zA-Z]*i/.test(a))) return out.concat(paths.slice(-1));
  if (WRITE_VERB.test(verb)) return out.concat(verb.toLowerCase() === 'tee' ? paths : paths.length ? paths : ['.']);
  if (/^git$/i.test(verb)) {
    const sub = (paths[0] || '').toLowerCase();
    const safe = ['status', 'diff', 'log', 'show', 'blame', 'grep', 'branch', 'remote', 'fetch', 'rev-parse', 'ls-files', 'config', 'tag', 'describe', 'shortlog', 'add', 'commit', 'reflog', 'cat-file', 'whatchanged'];
    if (sub === 'checkout' && args.some((a) => /^-[bB]$/.test(a)) && !args.includes('--')) return out;
    if (sub === 'switch' && args.some((a) => /^(-c|--create)$/.test(a))) return out;
    if (args.includes('--')) return out.concat(args.slice(args.indexOf('--') + 1));
    if (sub === 'restore' || sub === 'rm' || sub === 'mv') return out.concat(paths.slice(1).length ? paths.slice(1) : ['.']);
    if (!safe.includes(sub)) return out.concat(['.']);
    return out;
  }
  if (/^(npm|pnpm|yarn|bun)$/i.test(verb) && /^(i|install|add|remove|rm|uninstall|un|update|up|upgrade|ci|dedupe|prune|link|pkg|set-script|init|version)$/i.test(paths[0] || '')) return out.concat(['package.json']);
  if (/^(node|python3?|py|deno|bun|ruby|perl|pwsh|powershell)$/i.test(verb) && FS_WRITE_CALL.test(args.join(' '))) return null;
  return out;
}

const SHELL_WRAP = /^(bash|sh|zsh|dash|ksh|fish|cmd|cmd\.exe|powershell|powershell\.exe|pwsh|pwsh\.exe|eval|wsl|su|sudo|env|nohup|time|timeout|nice|npx|xargs|find|parallel|watch|exec|command|builtin|start|Invoke-Expression|iex|Start-Process)$/i;
/** The inner command of a wrapper: bash -c "X", cmd /c X, powershell -c X, eval X, sudo X, xargs rm, find ... -exec X ;  */
function inner(words) {
  const v = (words[0] || '').replace(/^.*[\\/]/, '').toLowerCase();
  const rest = words.slice(1);
  if (/^(bash|sh|zsh|dash|ksh|fish|su)$/.test(v)) { const k = rest.findIndex((a) => /^-[a-z]*c$/.test(a)); return k >= 0 ? [rest.slice(k + 1).join(' ')] : null; }
  if (/^cmd(\.exe)?$/.test(v)) { const k = rest.findIndex((a) => /^\/[ck]$/i.test(a)); return k >= 0 ? [rest.slice(k + 1).join(' ')] : null; }
  if (/^(powershell|pwsh)(\.exe)?$/.test(v)) { const k = rest.findIndex((a) => /^-(c|command|encodedcommand|ec|file|f)$/i.test(a)); if (k >= 0 && /^-(e|ec|encodedcommand)/i.test(rest[k])) return null; return k >= 0 ? [rest.slice(k + 1).join(' ')] : null; }
  if (v === 'eval' || v === 'invoke-expression' || v === 'iex') return [rest.join(' ')];
  if (/^(sudo|env|nohup|time|nice|exec|command|builtin|wsl|start)$/.test(v)) return [rest.filter((a, i) => !(/^-/.test(a) || /^[A-Za-z_]+=/.test(a) && v === 'env')).join(' ')];
  if (v === 'timeout') return [rest.filter((a) => !/^-/.test(a)).slice(1).join(' ')];
  if (v === 'xargs' || v === 'parallel' || v === 'watch') { const cmdStart = rest.findIndex((a) => !/^-/.test(a)); return cmdStart >= 0 ? [rest.slice(cmdStart).join(' ') + ' __UNKNOWN_ARGS__'] : null; }
  if (v === 'find') {
    if (rest.some((a) => /^-(delete|fprint|fprintf|fls)$/.test(a))) return null;
    const k = rest.findIndex((a) => /^-(exec|execdir|ok|okdir)$/.test(a)); return k >= 0 ? [rest.slice(k + 1).filter((a) => a !== ';' && a !== '+').join(' ').replace(/\{\}/g, '__UNKNOWN_ARGS__')] : [];
  }
  if (v === 'npx') return [rest.filter((a) => !/^-/.test(a)).join(' ')];
  if (v === 'start-process') return null;
  return [];
}

function checkShell(command, base, depth) {
  const cmd = String(command || '');
  if (!cmd.trim() || (depth || 0) > 4) return;
  let cwd = base || startDir;
  for (const seg of parse(cmd)) {
    const ws = seg.words.filter((x, i) => !(i === 0 && /^[A-Za-z_]+=/.test(x)));
    const v0 = (ws[0] || '').replace(/^.*[\\/]/, '');
    if (/^(cd|pushd|chdir|Set-Location|sl)$/i.test(v0)) { const to = ws.slice(1).find((a) => !/^-/.test(a)); cwd = to && to !== '-' ? absOf(to, cwd) : cwd; continue; }
    if (SHELL_WRAP.test(v0)) {
      const sub = inner(ws);
      if (sub === null) { if (noEdit() || code) block('this command runs another program whose file writes cannot be checked (' + v0 + '). Run the inner command directly.'); continue; }
      for (const c of sub) checkShell(c, cwd, (depth || 0) + 1);
      if (seg.redirs.length) checkShell('true ' + seg.redirs.map((t) => '> "' + t + '"').join(' '), cwd, (depth || 0) + 1);
      if (v0.toLowerCase() !== 'npx' && v0.toLowerCase() !== 'find') continue;
    }
    const targets = writes({ words: ws, redirs: seg.redirs });
    const mentions = ws.concat(seg.redirs).map((x) => L.norm(x));
    if (targets === null) {
      // A script that writes files: allow only when every path it mentions is outside the project or under .flow/ (not protected).
      const named = mentions.filter((m) => /[\\/.]/.test(m) && !/^-/.test(m));
      const bad = named.find((m) => { const r = L.rel(dir, absOf(m.replace(/^.*?['"]([^'"]+)['"].*$/, '$1'), cwd)); return r !== null && r !== '' && (!r.startsWith('.flow/') || protectedWhy(r)); });
      if (/\.flow\/|\.claude[\\/](hooks|flow-state|settings|skills)/i.test(mentions.join(' ')) && (bad || /state|VERIFY|config|tasks|plan|\.html|hooks|settings|flow-state|skills/i.test(mentions.join(' ')))) block('this script writes to files the agent never changes (.flow state, plan or pages, the flow hooks or Claude settings).');
      if (noEdit() && (bad || !named.length)) block(whyNoEdit() + ' This command runs a script that writes files.');
      if (code && !noEdit() && bad) checkFile(bad.replace(/^.*?['"]([^'"]+)['"].*$/, '$1'), cwd);
      continue;
    }
    for (const t of targets) {
      if (t === '__UNKNOWN_ARGS__') { if (noEdit() || code) block('this command writes to files it reads from its input (xargs or find); the guard cannot see which. Name the files directly.'); continue; }
      const abs = t === '.' ? cwd : absOf(t, cwd);
      if (isHookFile(abs)) block('the flow hooks, their state and Claude settings cannot be changed while a flow is open.');
      const r = L.rel(dir, abs);
      if (r === null) continue;
      const p = protectedWhy(r === '' ? '.' : r); if (p) block(p + ' To change phase run: ' + STATE_CLI + ' next');
      if (r.startsWith('.flow/') && t !== '.') continue;
      if (seg.redirs.includes(t) && /\.(log|txt|out)$/i.test(r) && !require('fs').existsSync(abs)) continue; // new scratch output file
      if (noEdit()) block(whyNoEdit() + ' This command changes ' + (t === '.' ? 'files' : r) + '.');
      if (t === '.') { if (code) block('this command changes files the guard cannot name (' + (ws[0] || '') + ' ' + (ws[1] || '') + '). Name the files directly, or ask the user.'); continue; }
      if (code && t !== 'package.json') checkFile(t, cwd);
      else if (code) checkFile('package.json', dir);
    }
  }
}

if (tool === 'Bash' || tool === 'PowerShell') checkShell(ti.command);
else if (ti.file_path || ti.notebook_path) checkFile(ti.file_path || ti.notebook_path);
process.exit(0);

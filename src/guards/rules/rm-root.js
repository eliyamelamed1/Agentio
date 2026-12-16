'use strict';
// No recursive delete of the filesystem root, the home folder, the project root or a folder above it, or a path that is only a
// variable (an empty one turns "rm -rf $DIR/" into "rm -rf /").
const path = require('path');
const C = require('../cmd');
const RECURSIVE = (ws) => ws.some((a) => /^-[a-zA-Z]*[rR][a-zA-Z]*$|^--recursive$|^-Recurse$/i.test(a));
function what(word, here, ctx) {
  const w = String(word); const home = ctx.L.norm(ctx.L.home()).replace(/\/$/, '');
  if (/^\/\*?$|^[A-Za-z]:[\\/]?\*?$/.test(w)) return 'the filesystem root';
  if (/^(~|\$HOME|\$\{HOME\}|%USERPROFILE%|\$env:USERPROFILE)\/?\*?$/i.test(w)) return 'your home folder';
  if (/^\$\{?[A-Za-z_]\w*\}?\/?\*?$/.test(w)) return 'a path that is only a variable';
  const abs = C.dirOf(w.replace(/\/\*$/, ''), here); if (!abs) return null;
  const a = ctx.L.lower(abs.replace(/\/$/, '')) || '/'; const roots = [ctx.root, ctx.dir].filter(Boolean).map((r) => ctx.L.lower(ctx.L.norm(path.resolve(r))));
  if (a === '/' || /^[a-z]:$/i.test(a)) return 'the filesystem root';
  if (a === ctx.L.lower(home)) return 'your home folder';
  if (roots.includes(a)) return 'the project root';
  if (roots.some((r) => r.startsWith(a + '/'))) return 'a folder above the project';
  return null;
}
module.exports = {
  id: 'rm-root', event: 'PreToolUse', applies: 'any task', defaultOn: true,
  what: 'rm -r on /, ~, the project root, a folder above it, or a bare variable',
  run(input, ctx) {
    if (input.tool_name !== 'Bash' && input.tool_name !== 'PowerShell') return null;
    for (const c of C.commands((input.tool_input || {}).command, input.cwd)) {
      if (!/^(rm|rmdir|remove-item|ri|del|rd)(\.exe)?$/.test(C.base(c.words[0])) || !RECURSIVE(c.words)) continue;
      for (const t of c.words.slice(1).filter((x) => !/^-/.test(x))) { const w = what(t, c.here, ctx); if (w) return { block: 'rm -r on ' + t + ' (' + w + '). Delete the files by name, or ask the user.' }; }
    }
    return null;
  },
};

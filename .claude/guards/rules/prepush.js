'use strict';
// The pre-push gate (guards/prepush.js) on every `git push` the agent runs: red checks in the project being pushed refuse the push.
// In a home, a push from the home runs the home's checks and a push inside projects/<x> runs that project's. A recent green record
// of the same tree lets it through at once; otherwise the checks run with a deadline under the hook's timeout. A refusal never needs
// the user: the agent runs the checks in the background, whole or in parts (prepush.js --run --part k/n), and pushes again.
const fs = require('fs'); const path = require('path');
const C = require('../cmd'); const G = require('../prepush');
const isDir = (d) => { try { return fs.statSync(d).isDirectory(); } catch (e) { return false; } };
module.exports = {
  id: 'prepush',
  covers: ['guides/git'],
  event: 'PreToolUse', applies: 'any task', defaultOn: true, heavy: true,
  what: 'A git push while a check (commands.test, typecheck, lint) of the pushed project is red',
  run(input, ctx) {
    if (input.tool_name !== 'Bash' && input.tool_name !== 'PowerShell') return null;
    const pushes = C.gitCalls((input.tool_input || {}).command, input.cwd).filter((g) => g.sub === 'push');
    const notes = []; const seen = new Set();
    for (const g of pushes) {
      if (!g.dir) return { block: 'the gate cannot tell which project this push is from (the folder it runs in holds a variable). Run git push from the project folder, written out.' };
      // A folder that is not there holds no config: that is "unknown", never "no check is set" (2026-12-14: a red push went through).
      if (!isDir(g.dir)) return { block: 'the gate cannot find the folder this push runs in (' + g.dir + '). Run git push from the project folder, with its full path written out (on Windows: D:/..., not /d/...).' };
      const proj = ctx.home ? ctx.H.projectOf(ctx.home, g.dir) || g.dir : ctx.L.rel(ctx.root, g.dir) !== null ? ctx.root : g.dir;
      if (seen.has(proj)) continue; seen.add(proj);
      const name = ctx.home && ctx.H.same(proj, ctx.home) ? 'home' : path.basename(proj);
      const loose = ctx.engine('flow-loose').loose(); // the loose way waits at most a minute here, then names the background run
      const r = G.gate(proj, name, { deadline: loose ? Math.min(60, G.deadlineSec()) : G.deadlineSec() });
      if (!r.ok) return { block: r.why };
      if (r.note) notes.push('[prepush] ' + r.note);
    }
    return notes.length ? { context: notes.join('\n') } : null;
  },
};

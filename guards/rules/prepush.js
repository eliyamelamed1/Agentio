'use strict';
// The pre-push gate (guards/prepush.js) on every `git push` the agent runs: red checks in the project being pushed refuse the push.
// In a home, a push from the home runs the home's checks and a push inside projects/<x> runs that project's. A recent green record
// of the same tree lets it through at once; otherwise the checks run with a deadline under the hook's timeout. The loose way
// (workflow/hooks/flow-loose.js) never blocks here: a red or timed-out gate lets the push through with a note; strict blocks.
const path = require('path');
const C = require('../cmd'); const G = require('../prepush');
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
      const proj = ctx.home ? ctx.H.projectOf(ctx.home, g.dir) || g.dir : ctx.L.rel(ctx.root, g.dir) !== null ? ctx.root : g.dir;
      if (seen.has(proj)) continue; seen.add(proj);
      const name = ctx.home && ctx.H.same(proj, ctx.home) ? 'home' : path.basename(proj);
      const loose = ctx.engine('flow-loose').loose(); // the loose way waits at most a minute for the checks
      const r = G.gate(proj, name, { deadline: loose ? Math.min(60, G.deadlineSec()) : G.deadlineSec() });
      // The loose way: a red or timed-out gate only slows the push, so the push goes through and the agent tells the user why.
      if (!r.ok && loose) { notes.push('[prepush] Pushed past a red gate (the loose way): ' + r.why.split('\n')[0] + ' Tell the user in one line.'); continue; }
      if (!r.ok) return { block: r.why };
      if (r.note) notes.push('[prepush] ' + r.note);
    }
    return notes.length ? { context: notes.join('\n') } : null;
  },
};

'use strict';
// A change across files goes through a flow (docs/decisions/0019). In a code repo (git, and a test command) with no flow open, a
// session may edit ONE existing file with the file tools; a second file, or a new file, is refused until a flow is open (/flow, or
// flow-state.js start) or the user says "flow off" (the whole message: this session edits without a flow, with a receipt). A flow the
// user paused counts as that answer. Not counted: .flow/ and .claude/, gitignored files, anything outside the project. The count is kept
// out of the repo per project and session, and grows only when no rule blocked the call (commit). In a home, "flow off" is recorded for
// the home and every project under it, and the home's record also covers a project made after it. A project in a subfolder of a git repo (a monorepo) counts: git itself says whether it is one.
const fs = require('fs'); const path = require('path'); const cp = require('child_process'); const crypto = require('crypto');
const { EDITS } = require('../common'); const R = require('../receipts');
const ANSWER = 1; // the answer to the user's own "flow off"
const FLOW_OFF = /^\/?flow\s+off[\s.!]*$/i;
const SKIP = /^(\.flow|\.claude)(\/|$)/;
const recordFile = (ctx, proj) => ctx.L.stateHome() + '/flow-first-' + crypto.createHash('sha1').update(ctx.L.lower(ctx.L.norm(path.resolve(proj)))).digest('hex').slice(0, 16) + '.json';
/** git's answer for one path, one call: 'ignored', 'tracked' (inside a work tree, not ignored) or null (no work tree: not watched).
 *  check-ignore exits 0 when ignored, 1 when not, 128 outside a work tree; the answer per folder is cached for this process. */
const repoOf = new Map();
function gitSays(proj, rel) {
  if (repoOf.get(proj) === false) return null;
  const st = cp.spawnSync('git', ['check-ignore', '-q', '--', rel], { cwd: proj }).status;
  if (st !== 0 && st !== 1) { repoOf.set(proj, false); return null; }
  repoOf.set(proj, true); return st === 0 ? 'ignored' : 'tracked';
}
module.exports = {
  id: 'flow-first',
  covers: ['workflow/skills/flow', 'docs/decisions/0019-musts-are-enforced.md'],
  event: ['PreToolUse', 'UserPromptSubmit'], applies: 'code only', defaultOn: true,
  late: true, // after the other rules: a secret or a skip is named by its own rule first
  what: 'With no flow open in a code repo, a second file or a new file edited in one session ("flow off" allows the session)',
  run(input, ctx) {
    if (ctx.event === 'UserPromptSubmit') {
      if (!FLOW_OFF.test(String(input.prompt || '').trim()) || (ctx.state && ctx.state.active)) return null; // an open flow: flow-turn pauses it
      fs.mkdirSync(ctx.L.stateHome(), { recursive: true });
      // In a home: the home and every project (a file is counted under its own project, whatever folder the prompt came from).
      for (const d of ctx.home ? ctx.H.projects(ctx.home) : [ctx.dir]) { const f = recordFile(ctx, d); fs.writeFileSync(f, JSON.stringify(Object.assign({}, ctx.L.readJson(f, null) || {}, { off: input.session_id || null }))); }
      return { context: [{ text: R.record(ctx.dir, input, 'edits without a flow, for this session'), priority: ANSWER }, { text: '[flow-first] The user allowed edits across files without a flow for this session.', priority: ANSWER }] };
    }
    const ti = input.tool_input || {}; if (!EDITS.includes(input.tool_name) || !(ti.file_path || ti.notebook_path)) return null;
    const file = ctx.L.norm(path.resolve(input.cwd || ctx.root, ti.file_path || ti.notebook_path));
    const proj = ctx.home ? ctx.H.projectOf(ctx.home, file) || ctx.home : ctx.root;
    const rel = ctx.L.rel(proj, file); if (rel === null || rel === '' || SKIP.test(rel)) return null;
    const st = ctx.L.readState(proj); if (st && (st.corrupt || st.active)) return null; // a flow open or paused: flow-guard decides
    if (!ctx.L.readConfig(proj).test) return null; // no test command: not a code repo
    const f = recordFile(ctx, proj); const rec = ctx.L.readJson(f, null) || {}; const sid = input.session_id || null;
    if (rec.off && rec.off === sid) return null;
    if (ctx.home && !ctx.H.same(proj, ctx.home) && (ctx.L.readJson(recordFile(ctx, ctx.home), null) || {}).off === sid) return null; // "flow off" at the home: every project, made before or after
    const files = rec.session === sid && Array.isArray(rec.files) ? rec.files : [];
    if (files.includes(rel)) return null;
    if (gitSays(proj, rel) !== 'tracked') return null; // ignored, or not in a git work tree
    const fresh = !fs.existsSync(file); const out = ' Start a flow (/flow <task>), or the user types "flow off".';
    if (files.length) return { block: 'this is a second file (' + rel + ') with no flow open (already: ' + files.slice(0, 3).join(', ') + '): a change across files goes through a flow.' + out };
    if (fresh) return { block: 'this is a new file (' + rel + ') and no flow is open: a new file goes through a flow.' + out };
    return { commit: () => { fs.mkdirSync(ctx.L.stateHome(), { recursive: true }); fs.writeFileSync(f, JSON.stringify(Object.assign({}, rec, { session: sid, files: files.concat(rel) }))); } };
  },
};

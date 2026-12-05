'use strict';
// A change across files goes through a flow (docs/decisions/0019). In a code repo (git, and a test command) with no flow open, a
// session may edit ONE existing file with the file tools; a second file, or a new file, is refused until a flow is open (/flow, or
// flow-state.js start) or the user says "flow off" (the whole message: this session edits without a flow, with a receipt). A flow the
// user paused counts as that answer. Not counted: .flow/ and .claude/, gitignored files, anything outside the project. The count is kept
// out of the repo per project and session, and grows only when no rule blocked the call (commit).
const fs = require('fs'); const path = require('path'); const cp = require('child_process'); const crypto = require('crypto');
const { EDITS } = require('../common'); const R = require('../receipts');
const ANSWER = 1; // the answer to the user's own "flow off"
const FLOW_OFF = /^\/?flow\s+off[\s.!]*$/i;
const SKIP = /^(\.flow|\.claude)(\/|$)/;
const recordFile = (ctx, proj) => ctx.L.stateHome() + '/flow-first-' + crypto.createHash('sha1').update(ctx.L.lower(ctx.L.norm(path.resolve(proj)))).digest('hex').slice(0, 16) + '.json';
/** A code repo: a git work tree with a test command (package.json, agentio.config.json or .flow/config.json). */
const isCode = (ctx, proj) => fs.existsSync(proj + '/.git') && !!ctx.L.readConfig(proj).test;
const ignored = (proj, rel) => cp.spawnSync('git', ['check-ignore', '-q', '--', rel], { cwd: proj }).status === 0;
module.exports = {
  id: 'flow-first',
  covers: ['workflow/skills/flow', 'docs/decisions/0019-musts-are-enforced.md'],
  event: ['PreToolUse', 'UserPromptSubmit'], applies: 'code only', defaultOn: true,
  late: true, // after the other rules: a secret or a skip is named by its own rule first
  what: 'With no flow open in a code repo, a second file or a new file edited in one session ("flow off" allows the session)',
  run(input, ctx) {
    if (ctx.event === 'UserPromptSubmit') {
      if (!FLOW_OFF.test(String(input.prompt || '').trim()) || (ctx.state && ctx.state.active)) return null; // an open flow: flow-turn pauses it
      const f = recordFile(ctx, ctx.dir); const rec = ctx.L.readJson(f, null) || {};
      fs.mkdirSync(ctx.L.stateHome(), { recursive: true }); fs.writeFileSync(f, JSON.stringify(Object.assign({}, rec, { off: input.session_id || null })));
      return { context: [{ text: R.record(ctx.dir, input, 'edits without a flow, for this session'), priority: ANSWER }, { text: '[flow-first] The user allowed edits across files without a flow for this session.', priority: ANSWER }] };
    }
    const ti = input.tool_input || {}; if (!EDITS.includes(input.tool_name) || !(ti.file_path || ti.notebook_path)) return null;
    const file = ctx.L.norm(path.resolve(input.cwd || ctx.root, ti.file_path || ti.notebook_path));
    const proj = ctx.home ? ctx.H.projectOf(ctx.home, file) || ctx.home : ctx.root;
    const rel = ctx.L.rel(proj, file); if (rel === null || rel === '' || SKIP.test(rel)) return null;
    const st = ctx.L.readState(proj); if (st && (st.corrupt || st.active)) return null; // a flow open or paused: flow-guard decides
    if (!isCode(ctx, proj)) return null;
    const f = recordFile(ctx, proj); const rec = ctx.L.readJson(f, null) || {}; const sid = input.session_id || null;
    if (rec.off && rec.off === sid) return null;
    const files = rec.session === sid && Array.isArray(rec.files) ? rec.files : [];
    if (files.includes(rel)) return null;
    if (ignored(proj, rel)) return null;
    const fresh = !fs.existsSync(file);
    if (fresh || files.length) {
      return { block: 'this is ' + (fresh ? 'a new file' : 'a second file') + ' (' + rel + ') changed with no flow open' + (files.length ? ' (already: ' + files.slice(0, 3).join(', ') + ')' : '') + '. A change across files goes through a flow: start one (/flow <task>, or flow-state.js start <type> "<task>"). If the user wants no flow here, they type "flow off".' };
    }
    return { commit: () => { fs.mkdirSync(ctx.L.stateHome(), { recursive: true }); fs.writeFileSync(f, JSON.stringify(Object.assign({}, rec, { session: sid, files: files.concat(rel) }))); } };
  },
};

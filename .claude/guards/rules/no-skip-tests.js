'use strict';
// A test is fixed, never skipped: an edit that adds skip, only, todo, fixme, xit or @skip to a test file that is in git's HEAD (or,
// without git, already on disk), or to a test the flow has locked, is refused. A brand-new test file may hold a skip (a test written
// ahead of its code): allowed, with a one-line note.
const fs = require('fs'); const path = require('path'); const cp = require('child_process');
const { EDITS, texts } = require('../common');
// The forms: it/test/describe.skip, .only, .todo, .fixme; xit(; node:test's options { skip: <not false> } and { todo: ... } (a key, not
// skipEmpty); t.skip(), this.skip(), ctx.todo(); pytest.skip(, pytest.xfail(, pytest.mark.skip/skipif/xfail; @skip, @unittest.skip*,
// @Disabled. Counted on the raw text: a skip in a comment counts too.
const SKIP = new RegExp([/\b(?:it|test|describe|suite|context)\.(?:skip|only|todo|fixme)\b/, /\bx(?:it|describe|test)\s*\(/,
  /\b(?:it|test|describe|suite)\s*\(\s*(?:(?:'[^'\n]*'|"[^"\n]*"|`[^`]*`|[\w.$]+)\s*,\s*)?\{(?:[^{}]*[\s,])?(['"]?)(?:skip|todo)\1\s*:\s*(?!(?:false|0|null|undefined)\b|''|"")\S/, /\b(?:t|this|ctx|context)\.(?:skip|todo)\s*\(/,
  /\bpytest\.(?:skip|xfail)\s*\(/, /\bpytest\.mark\.(?:skip|skipif|xfail)\b/, /@skip\b/, /@unittest\.skip(?:If|Unless)?\b/, /@Disabled\b/].map((r) => r.source).join('|'), 'g');
/** How many skips the text holds (the loose way's own-test fix compares it too: flow-loose-guard.js ownTest). */
const count = (t) => (String(t || '').match(SKIP) || []).length;
/** Is the file in the last commit? null when it is not in a git work tree (then: is it on disk). */
function atHead(file) {
  const dir = path.dirname(file);
  const top = cp.spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd: fs.existsSync(dir) ? dir : process.cwd(), encoding: 'utf8' });
  if (top.status !== 0 || !fs.existsSync(dir)) return null;
  const rel = path.relative(top.stdout.trim(), file).replace(/\\/g, '/');
  return cp.spawnSync('git', ['cat-file', '-e', 'HEAD:' + rel], { cwd: top.stdout.trim() }).status === 0;
}
/** Is the file a test of a task the open flow locked (it ran red)? */
function locked(ctx, file) {
  const s = ctx.state; if (!s || !s.active) return false; const r = ctx.L.rel(ctx.dir, file); if (r === null) return false;
  return (s.tasks || []).some((t) => t.locked && ctx.L.matchAny(t.tests, r));
}
module.exports = {
  id: 'no-skip-tests', count,
  covers: ['src/guides/testing'],
  event: 'PreToolUse', applies: 'code only', defaultOn: true,
  what: 'An edit that adds skip, only, todo, fixme or xit to a test that exists in git HEAD or is locked',
  run(input, ctx) {
    const ti = input.tool_input || {}; const file = ctx.L.norm(path.resolve(input.cwd || ctx.root, ti.file_path || ti.notebook_path || ''));
    if (!EDITS.includes(input.tool_name) || !ctx.L.isTestFile(file)) return null;
    // The kit's own rules and their tests hold these words as data.
    const r = ctx.L.rel(ctx.root, file); if (r !== null && /^(src\/guards|test\/guards)\//.test(r) && fs.existsSync(path.join(ctx.root, 'src', 'guards', 'launch.js'))) return null;
    const [before, after] = texts(input.tool_name, ti);
    if (count(after) <= count(before)) return null;
    const head = atHead(file); const old = head === null ? fs.existsSync(file) : head;
    if (!old && !locked(ctx, file)) return { context: '[no-skip-tests] ' + (r || file) + ' is a new test file, so a skip is allowed; say in the report why the test is skipped.' };
    return { block: 'this adds a skip (skip, only, todo, fixme or xit) to ' + (r || file) + (old ? ', a test that is already committed' : ', a locked test') + '. Fix the code or the test; never skip it. A platform or conditional skip goes in a new test file.' };
  },
};

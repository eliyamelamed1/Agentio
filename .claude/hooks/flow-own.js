'use strict';
// Local test runs that do not hold up the work (docs/decisions/0026). The owner's switch, in the project's OWN agentio.config.json only
// (never its home's): "flow": { "localTests": "own" }. On: every local run of a flow (STATE verify, the strict way's turn-end and
// simplify checks, the planted bug, the push gate) runs the flow's own tests instead of the full test command; the full suite is
// GitHub's. Off (anything else): nothing changes.
// The flow's own tests, set by the engine, not by naming:
//   - the test files its tasks name one by one (tasks[].tests entries with no glob character that are files), and
//   - every test file (flow-lib.js isTestFile) changed or added since the flow opened (git, against the commit the flow opened at,
//     plus untracked files). A folder or glob entry is never expanded to files that did not change.
// One command runs the set: commands.testFile with its {files} placeholder; in the kit's own repo `node run-tests.js --only <files>`
// (there only *.test.js files are run: the runner counts any other file as "0 tests ran"). Neither known: the full test command, said.
// An empty set is its own result: not green, not red. It is said in these words (NONE), kept for the result page, and the flow goes on.
const fs = require('fs');
const L = require('./flow-lib');

const NONE = 'not verified locally: this flow has no test file of its own; GitHub runs the full suite';
const NO_FLOW = 'GitHub checks this change on its pull request.';
const RECORD = { kind: 'not-local', what: 'not verified locally: this flow has no test file of its own', detail: 'GitHub runs the full suite' };
/** Is the switch on for this project? Its own config only. */
function on(dir) { const f = (L.readJson(dir + '/agentio.config.json', null) || {}).flow; return !!f && typeof f === 'object' && f.localTests === 'own'; }
const isFile = (dir, r) => { try { return fs.statSync(dir + '/' + r).isFile(); } catch (e) { return false; } };
/** The flow's own test files, relative to dir, each once. A name that could not be quoted in a command line is left out. */
function files(dir, state) {
  const named = [].concat(...(state.tasks || []).map((t) => (t && t.tests) || [])).filter((g) => typeof g === 'string' && !/[*?{]/.test(g)).map((g) => L.norm(g).replace(/^\.\//, ''));
  const G = require('./flow-tree').git; const list = (r) => (r.status === 0 ? r.stdout.split('\0').filter(Boolean) : []);
  const since = state.openedAt ? list(G(dir, ['diff', '--name-only', '--no-renames', '--relative', '-z', state.openedAt, '--', '.'])) : [];
  const fresh = list(G(dir, ['ls-files', '-o', '--exclude-standard', '-z', '--', '.']));
  const changed = since.concat(fresh).map(L.norm).filter((r) => !/^\.flow\//.test(r) && L.isTestFile(r));
  return Array.from(new Set(named.concat(changed))).filter((r) => !/["$`\\\r\n]|^\.\.(\/|$)|^\//.test(r) && isFile(dir, r));
}
/** The kit's own per-file runner: the test command names run-tests.js and the file is there. */
const kitRunner = (dir, cfg) => /\brun-tests\.js\b/.test(String(cfg.test || '')) && fs.existsSync(dir + '/run-tests.js');
/** One command that runs exactly these test files, or null when the project has no per-file command. */
function fileCmd(dir, cfg, list) {
  const q = list.map((f) => '"' + f + '"').join(' ');
  if (cfg.testFile) return cfg.testFile.replace('{files}', () => q);
  return kitRunner(dir, cfg) ? 'node run-tests.js --only ' + q : null;
}
/** What a local run of this flow runs. null: the switch is off or no flow is open (the caller does what it always did).
 *  Else { files, line } with one of: cmd (the one command for the set), none (nothing to run), full (no per-file command: the full one). */
function plan(dir, cfg, state) {
  if (!L.isOn(state) || !on(dir)) return null;
  let list = files(dir, state); if (!cfg.testFile && kitRunner(dir, cfg)) list = list.filter((f) => /\.test\.js$/.test(f));
  if (!list.length) return { files: list, none: true, line: NONE };
  const cmd = fileCmd(dir, cfg, list); const n = list.length + ' test file' + (list.length > 1 ? 's' : '');
  if (!cmd) return { files: list, full: true, line: 'local tests: no per-file test command (commands.testFile), so the full test command ran, not only the flow\'s own ' + n };
  return { files: list, cmd, line: 'local tests: the flow\'s own ' + n + '; GitHub runs the full suite' };
}
/** The tree an empty-set result holds for: as "verified" does in each way (flow-loose-checks.js sameTree). */
const treeOf = (dir) => (require('./flow-loose').loose() ? require('./flow-loose-checks').core(dir) : L.treeHash(dir));
/** After a run (flow-lib.js runChecks): an empty set with nothing red is kept in the state with its tree and recorded for the result
 *  page; any other run takes both back. Changes `state` in place; the caller saves it. */
function mark(dir, state, checks) {
  if (checks.none) { state.ownNone = { tree: treeOf(dir), at: new Date().toISOString() }; require('./flow-loose').loosened(dir, state, RECORD); return; }
  if (!state.ownNone) return;
  delete state.ownNone; state.loosened = (state.loosened || []).filter((x) => x.kind !== RECORD.kind);
}
/** May the flow go on without a green run? Yes while the empty-set result is of the code as it is now and the switch is still on. */
const noneOk = (dir, state) => !!(state && state.ownNone) && on(dir) && state.ownNone.tree === treeOf(dir);
module.exports = { NONE, NO_FLOW, on, files, fileCmd, plan, mark, noneOk };

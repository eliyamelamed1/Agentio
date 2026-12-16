'use strict';
// STATE extra <file> "<why>": a file the approved plan missed, recorded by the agent with its reason and opened for the current task;
// never a call to the user (the user picked "any file"). It joins state.tasks[<current>].files, the list the guard, the seals and
// scripts/install/waiting.js read; state.extras keeps { file, why, task, at } for the reviewers (STATE status) and the result page
// (build-page.js explain lists them first). The plan files do not change.
// Never an extra file: the hard locks and the files that check the agent's own work. Else an agent could record the test runner as an
// extra file and switch the checks off. The rule is by path pattern, so it holds in any project (where the kit paths do not exist):
// every kit source path (flow-guard KIT_SOURCE), eval cases, the test, lint, type-check, build and CI configs by name, tool configs by
// shape at the project or a package root, git's own .gitignore/.gitattributes/.gitmodules, the setup files a runner config names, and
// every file a configured check command names.
const fs = require('fs');
const path = require('path');
const L = require('./flow-lib');
const T = require('./flow-timeline');
const RP = require('./flow-replan');

const PHASES = ['tests', 'build', 'verify', 'simplify'];
const MIN_WHY = 10; const MAX_WHY = 300;
const LATER = ' Instead: work without it and note it in .flow/LATER.md; the final approval shows it.';
const CHECKS = 'it checks your work, so it is never opened as an extra file.' + LATER;
/** [pattern, why it is refused and what to do instead]; the first match counts. Matched without regard to case. */
const REFUSED = [
  [/^\.claude(\/|$)/i, '.claude/ is the running copy of the kit: only install.js changes it, after the flow closes.' + LATER],
  [/^\.flow\/(plan|tasks)\.json$/i, 'it is the plan the user approved. A change the user asked for is a replan (STATE replan --start); anything else goes to .flow/LATER.md.'],
  [/^\.flow(\/|$)/i, 'it is the flow\'s own record under .flow/: the hooks and STATE write what they own, and the rest of .flow/ is open without it.'],
  [/^\.git(\/|$)/i, '.git/ holds the repository and its hooks.' + LATER],
  [/^install\.js$/i, 'it is the installer: it rewrites the live hooks.' + LATER],
  [/^agentio\.config\.json$/i, 'it is the user\'s config: only the user sets it.' + LATER],
  [/^src\/workflow\/hooks\//i, 'it is a flow hook (or its test): ' + CHECKS],
  [/^src\/guards\//i, 'it is a guard: ' + CHECKS],
  [/^src\/scripts\/install\//i, 'it is the installer\'s code (the install check among it): ' + CHECKS],
  [/^run-tests\.js$/i, 'it is the test runner: ' + CHECKS],
  [/^src\/scripts\/(test-map|guide)\.js$/i, 'the test runner loads it: ' + CHECKS],
  [/^src\/evals\/([^/]+\.js|baseline\.json)$/i, 'it is an eval script or the eval baseline, which score the kit: ' + CHECKS],
  [/^src\/scripts\/facts-(scan\.js|allow\.json)$/i, 'the facts scan decides what may ship: ' + CHECKS],
  [/^src\/workflow\/skills\/flow\/[^/]+\.js$/i, 'it builds the plan and result pages, which must list every extra file: ' + CHECKS],
  [/^package\.json$/i, 'it holds the test command: ' + CHECKS],
  // The test helpers the runner loads: every test file requires them (the kit's own, and the usual names in any project).
  [/(^|\/)(tests?|__tests__)\/(.+\/)?[^/]*helpers?\.[cm]?[jt]s$|^test\/(tmp|zip-reader)\.js$|^src\/factory\/test\/fake-jira\.js$|^src\/workflow\/skills\/flow\/test\/plan-fixture\.js$|(^|\/)(test-?utils|setup-?tests)\.[cm]?[jt]sx?$/i, 'it is a test helper the test runner loads: ' + CHECKS],
  [/(^|\/)(jest|vitest|playwright)\.config\.[cm]?[jt]s$/i, 'it is the test runner\'s config: ' + CHECKS],
  [/^src\/evals\/cases(\/|$)/i, 'it is an eval case, which scores the kit: ' + CHECKS],
  // By name, anywhere: the configs of test runners, type checks, linters, build tools and package managers, git's own, and CI.
  [/(^|\/)((jest|vitest|playwright|babel)\.config\.[^/]+|\.mocharc[^/]*|\.babelrc[^/]*|\.npmrc|\.yarnrc[^/]*|pytest\.ini|pyproject\.toml|setup\.cfg|tox\.ini|conftest\.py|makefile|gnumakefile)$/i, 'it is a test, build or package config: ' + CHECKS],
  [/(^|\/)(tsconfig[^/]*\.json|\.eslintrc[^/]*|eslint\.config\.[^/]+|biome\.jsonc?)$/i, 'the type check or the lint reads it: ' + CHECKS],
  [/(^|\/)(\.gitignore|\.gitattributes|\.gitmodules)$/i, 'it tells git what to show and how, which the hooks read: ' + CHECKS],
  [/(^|\/)(\.github|\.husky|\.circleci)\/|(^|\/)\.gitlab-ci\.yml$/i, 'it is CI or a git hook, which checks the work: ' + CHECKS],
  // The runner's setup files by name (a test file itself, *.test.*, *.spec.*, *_test.*, is not one), and the build and test-run files.
  [/(^|\/)(jest|vitest)\.(setup|teardown)[^/]*$|(^|\/)(tests?|__tests__|spec|specs)\/(.+\/)?(setup|teardown|global-?setup|global-?teardown)(?![^/]*[._-](test|spec)\.)[^/]*$|(^|\/)(spec_helper|rails_helper)\.rb$/i, 'it is a setup file the test runner loads before every test: ' + CHECKS],
  [/(^|\/)(justfile|rakefile|taskfile(\.ya?ml)?|pom\.xml|build\.gradle(\.kts)?|settings\.gradle(\.kts)?|cargo\.toml|deno\.jsonc?|noxfile\.py|setup\.py|phpunit\.xml(\.dist)?|karma\.conf\.[^/]+|mypy\.ini|ruff\.toml|cmakelists\.txt|meson\.build|build\.(sbt|xml)|\.rspec)$/i, 'it is a build or test-run file, which decides what the checks run: ' + CHECKS],
];
// By shape too, since a name list always trails (vite.config.ts: vitest reads its test block; karma.conf.js, .nycrc, ruff.toml ...), but
// only where the tools read them: at the project root or a package root (ROOTS). Deeper, src/app/app.config.ts or locales/en.toml is the
// project's own code. A root dotfile too, but for a template (.env.example).
const SHAPES = [
  [/(^|\/)[^/]+\.(config|conf)\.[^/]+$|(^|\/)\.[^/]*rc(\.[^/]+)?$|(^|\/)[^/.]+rc$|\.(toml|ini|cfg)$/i, 'it is a tool\'s config at the project or a package root (*.config.*, *rc, .toml, .ini, .cfg), which may decide what the checks run or read: ' + CHECKS],
  [/^\.(?![^/]*\.(example|sample|template)$)[^/]+$/i, 'it is a dotfile at the project root, which tools read as their config: ' + CHECKS],
];
const ROOTS = ['package.json', 'pyproject.toml', 'Cargo.toml', 'go.mod', 'deno.json', 'deno.jsonc', 'pom.xml', 'build.gradle', 'build.gradle.kts', 'setup.py', 'composer.json', 'Gemfile', 'Makefile', 'CMakeLists.txt'];
/** `x` sits at the project root, or in a package's root folder (it holds a package or build file). */
const atRoot = (dir, x) => { const d = path.posix.dirname(x); return d === '.' || ROOTS.some((f) => fs.existsSync(path.join(dir, d, f))); };
/** The files a test runner's config names to load (setupFiles, setupFilesAfterEnv, globalSetup, globalTeardown, testEnvironment,
 *  snapshotResolver, resolver): read from jest/vitest/vite configs at the root and package.json "jest". Lower-cased project paths. */
function runnerFiles(dir) {
  const out = new Set(); let names = []; try { names = fs.readdirSync(dir).filter((f) => /^(jest|vitest|vite)\.(config|workspace)\.[^/]+$/i.test(f)); } catch (e) { /* none */ }
  const texts = names.map((f) => { try { return fs.readFileSync(dir + '/' + f, 'utf8').slice(0, 200000); } catch (e) { return ''; } }).concat(JSON.stringify(((L.readJson(dir + '/package.json', {}) || {}).jest) || {}));
  const KEY = /["']?(setupFiles(?:AfterEnv)?|globalSetup|globalTeardown|testEnvironment|snapshotResolver|resolver)["']?\s*[:=]\s*(\[[^\]]*\]|["'][^"']+["'])/g;
  for (const t of texts) for (const m of t.matchAll(KEY)) for (const q of m[2].matchAll(/["']([^"']+)["']/g)) { const r = L.rel(dir, L.norm(path.resolve(dir, q[1].replace(/^<rootDir>[\\/]/, '')))); if (r) out.add(L.lower(r)); }
  return out;
}
/** The project files its configured checks name: each word of commands.test|testChanged|typecheck|lint|e2e|smoke|format
 *  (agentio.config.json, .flow/config.json, the detected ones) and of package.json's test, pretest, posttest, typecheck, lint and
 *  e2e scripts that is an existing file inside the project. Lower-cased project paths. */
function commandFiles(dir) {
  const raw = ((L.readJson(dir + '/agentio.config.json', {}) || {}).commands) || {}; const cfg = L.readConfig(dir); const pkg = ((L.readJson(dir + '/package.json', {}) || {}).scripts) || {};
  const keys = ['test', 'testChanged', 'testFile', 'typecheck', 'lint', 'e2e', 'smoke', 'format'];
  const cmds = keys.map((k) => raw[k]).concat(keys.map((k) => cfg[k]), ['test', 'pretest', 'posttest', 'typecheck', 'lint', 'e2e'].map((k) => pkg[k])).filter((c) => typeof c === 'string');
  const out = new Set();
  for (const w of cmds.join(' ').split(/[\s;&|()<>]+/)) {
    const v = w.replace(/^["']+|["']+$/g, '').replace(/^--?[\w-]+=/, '').replace(/^["']+|["']+$/g, ''); if (!v || /^-/.test(v)) continue;
    const r = L.rel(dir, v); if (!r) continue;
    try { if (fs.statSync(path.resolve(dir, v)).isFile()) out.add(L.lower(r)); } catch (e) { /* not a file */ }
  }
  return out;
}

/** The project path of `raw`, or { error }: one file inside the project, no glob, no folder, no "..". */
function target(dir, raw) {
  const p = L.norm(String(raw || '').trim());
  if (!p) return { error: 'name the file: extra <file> "<why>".' };
  if (/[*?[\]{}]/.test(p)) return { error: p + ' is a glob: give one file (no *, ?, [ or {).' };
  if (p.split('/').includes('..')) return { error: p + ' has "..": give the file\'s path inside the project, without "..".' };
  const abs = L.norm(path.resolve(dir, p));
  if (L.rel(L.stateHome(), abs) !== null) return { error: p + ' is under the flow-state home (' + L.stateHome() + '): the hooks\' own records are never an extra file.' + LATER };
  const r = L.rel(dir, abs); const real = L.rel(L.real(dir), L.real(abs));
  if (!r || real === null) return { error: p + ' is not inside the project: an extra file is one file of this project.' };
  if (/\/$/.test(p) || (fs.existsSync(abs) && fs.statSync(abs).isDirectory())) return { error: p + ' is a folder: give one file.' };
  return { rel: r.replace(/^(\.\/)+/, ''), real };
}
/** Why `r` is never an extra file, or null. */
function refusedWhy(dir, state, r, real) {
  const KIT_SOURCE = require('./flow-guard').KIT_SOURCE; const cmdFiles = commandFiles(dir); const setups = runnerFiles(dir);
  for (const x of [r, real]) {
    const hit = REFUSED.find(([re]) => re.test(x)) || (atRoot(dir, x) && SHAPES.find(([re]) => re.test(x))); if (hit) return hit[1];
    if (setups.has(L.lower(x))) return 'the test runner\'s config loads it (setupFiles, globalSetup ...): ' + CHECKS;
    if (KIT_SOURCE.test(x)) return 'it is a source of the kit (install.js copies it over the live hooks, guards and pages): ' + CHECKS;
    if (cmdFiles.has(L.lower(x))) return 'a configured check command runs or reads it (commands in agentio.config.json, .flow/config.json or package.json): ' + CHECKS;
    const locked = (state.tasks || []).find((t) => t.locked && L.matchAny(t.tests, x));
    if (locked) return 'it is a locked test (it ran red for ' + locked.id + '): fix the code, not the test; if the test itself is wrong, note it in .flow/LATER.md.';
    const own = L.setting(dir, 'flow.checkFiles');
    if (own && L.matchAny(own, x)) return 'the project\'s flow.checkFiles names it (a file that checks your work).' + LATER;
  }
  return null;
}
/** STATE extra: { text } after recording (or saying it is already open), or { error }. Changes `state` in place; the caller saves. */
function record(dir, state, args) {
  if (!PHASES.includes(state.phase)) return { error: 'extra is for the tests, build, verify and simplify phases, with an approved plan (now: ' + state.phase + ').' };
  if (RP.waiting(state)) return { error: 'a replan is open, so the plan is not approved: no extra file until the changed plan is approved or the replan cancelled.' };
  if (!(state.approvals && state.approvals.plan)) return { error: 'extra needs a plan the user approved; this flow has none (' + state.type + '). Work without the file and note it in .flow/LATER.md.' };
  const cur = L.currentTask(state); if (!cur) return { error: 'no current task. Run: STATE task <id>' };
  const t = target(dir, args[0]); if (t.error) return { error: t.error };
  const no = refusedWhy(dir, state, t.rel, t.real); if (no) return { error: t.rel + ' is refused as an extra file: ' + no };
  if (L.matchAny([].concat(cur.files || [], cur.tests || []), t.rel)) return { text: t.rel + ' is already in task ' + cur.id + '\'s files: nothing to record.' };
  const why = args.slice(1).join(' ').trim().replace(/\s+/g, ' ');
  if (why.length < MIN_WHY || why.length > MAX_WHY) return { error: 'give the reason in at least ' + MIN_WHY + ' characters (at most ' + MAX_WHY + '): extra ' + t.rel + ' "<why the task needs it>".' };
  const at = new Date().toISOString();
  cur.files = (cur.files || []).concat(t.rel);
  state.extras = (state.extras || []).concat({ file: t.rel, why, task: cur.id, at });
  T.add(dir, { k: 'extra', file: t.rel, task: cur.id });
  return { changed: true, text: 'Extra file ' + t.rel + ' opened for task ' + cur.id + ' and recorded with its reason. The reviewers check it, and the result page lists it first (explain.json "extras").' };
}
/** The extras for STATE status: one line each. */
function lines(state) {
  const x = state.extras || [];
  return 'Extra files (not in the approved plan):\n' + (x.length ? x.map((e) => '- ' + e.file + ' (' + e.task + '): ' + e.why).join('\n') : '- none');
}
module.exports = { record, lines, refusedWhy, REFUSED, PHASES, MIN_WHY };

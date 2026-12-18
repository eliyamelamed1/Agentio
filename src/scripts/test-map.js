#!/usr/bin/env node
'use strict';
// Which test files cover a change (node run-tests.js --changed). While building only; verify runs the full set.
//   node src/scripts/test-map.js [--base <ref>] [--json]      prints the picked tests and why
// A changed file picks: (a) itself, when it is a test file; (b) every test that reaches it through the kit's own modules: a static
// scan of require/import strings, path.join(__dirname | ROOT, '...') literals and '/x/y.js' path strings, followed transitively (the
// map is cached by the files' size and time); (c) AREAS below, for what a scan cannot see (a rule loaded by folder, a guide read as
// text, a skill .md); (d) nothing at all: the full run, and the reason is said.
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process'); const crypto = require('crypto');
const SKIP = new Set(['.git', 'node_modules', 'projects', '.claude', 'temp', '.flow']);
const norm = (p) => String(p).replace(/\\/g, '/');
// Where the kit's tests live: each top folder (module) keeps its tests in its own test/ folder; test/ at the root holds the tests of the
// root files (install.js, run-tests.js), the installed-kit layer and the helpers every test shares.
const TEST_DIRS = ['test', 'src/workflow', 'src/guards/test', 'src/factory/test', 'src/evals/test', 'src/team/test', 'src/guides/test', 'src/scripts/test'];
const isTest = (f) => /\.test\.js$/.test(f) && TEST_DIRS.some((d) => f.startsWith(d + '/')) && !/\/fixtures\//.test(f);
// What a static scan cannot see, as explicit areas: [pattern, tests (regexes over test paths, or 'mention'), guide check?].
// 'direct': the tests that import the file themselves. A 4th item true: the area alone decides (no transitive import map).
// 'mention': the tests whose text names the changed file's base name in quotes (a rule id, a guide name).
const AREAS = [
  // A rule is loaded with its whole folder by the launcher, so every launcher test reaches it; its own tests are the ones naming it.
  [/^src\/guards\/rules\/[^/]+\.js$/, ['mention', 'direct'], false, true],
  [/^src\/guides\//, [/^src\/guides\/test\//, /^src\/scripts\/test\/guide\.test\.js$/, 'mention'], true],
  [/^src\/vendor\//, [/^(test|src\/scripts\/test)\/vendor[\w-]*\.test\.js$/], true],
  [/^src\/team\/(roles\/|roles\.json|models\.json|MODELS\.md|INDEPENDENCE\.md|README\.md)/, [/^src\/team\/test\//, /^src\/workflow\/hooks\/test\/independence[\w-]*\.test\.js$/], true],
  [/^docs\/decisions\//, [/^src\/scripts\/test\/decisions\.test\.js$/], true],
  [/^docs\/research\//, [/^src\/scripts\/test\/research\.test\.js$/, /^src\/scripts\/test\/facts\.test\.js$/], true],
  [/^docs\/[^/]+\.md$/, [/^src\/scripts\/test\/facts\.test\.js$/, 'mention'], true],
  [/^src\/evals\/(cases\/|CASES\.md|UNCOVERED\.md|baseline\.json|SKILL\.md|README\.md)/, [/^src\/evals\/test\/level1\.test\.js$/], true],
  [/^src\/factory\/(templates\/|trackers\/|weekly-check\/|[^/]+\.md$)/, [/^src\/factory\/test\//], true],
  [/^src\/(workflow|factory|team|guides|evals)\/.*\.md$|^README\.md$|^src\/guards\/README\.md$/, ['mention'], true],
  [/^src\/chat-pack\//, [/^src\/scripts\/test\/chat-pack\.test\.js$/], false],
  [/^src\/scripts\/(guide|guide-html)\.js$|^src\/scripts\/guide-enforcement\.json$|^docs\/guide\.html$/, [/^src\/scripts\/test\/guide\.test\.js$/], true],
  [/^src\/scripts\/(facts-scan\.js|facts-allow\.json)$/, [/^src\/scripts\/test\/facts\.test\.js$/], false],
  [/^(agentio\.config(\.example)?\.json|\.gitignore|LICENSE)$/, [/^test\/(install|home-install)\.test\.js$/, /^src\/scripts\/test\/(guide|facts)\.test\.js$/], true],
  [/(^|\/)fixtures\//, ['fixtures'], false],
];

function walk(root, rel, acc) {
  let es = []; try { es = fs.readdirSync(path.join(root, rel), { withFileTypes: true }); } catch (e) { return acc; }
  for (const e of es) { if (SKIP.has(e.name)) continue; const r = rel ? rel + '/' + e.name : e.name; if (e.isDirectory()) walk(root, r, acc); else acc.push(r); }
  return acc;
}
/** The modules a file names, as repo paths. */
function edges(root, file, text, all) {
  const out = new Set(); const dir = path.posix.dirname(file);   const readsDirs0 = /readdirSync\(/.test(text); const tryPath = (p, bases, dirOk) => { const readsDirs = readsDirs0 && dirOk;
    for (const b of bases) {
      for (const ext of ['', '.js', '/index.js']) { const r = path.posix.normalize(path.posix.join(b, p + ext)); if (all.has(r) && r !== file) { if (!isTest(r)) out.add(r); return; } } // a test file is never a module: naming one (run-tests.js) is no dependency
      // A folder the code reads whole (guards/rules): every .js file directly in it.
      const d = path.posix.normalize(path.posix.join(b, p)); if (!readsDirs || /\.js$/.test(p) || d === '.' || !all.dirs.has(d)) continue;
      for (const f of all.byDir[d] || []) if (/\.js$/.test(f) && !/\.test\.js$/.test(f)) out.add(f); return;
    }
  };
  for (const m of text.matchAll(/(?:require|import)\s*\(\s*['"]([^'"]+)['"]\s*\)|from\s+['"]([^'"]+)['"]/g)) { const s = m[1] || m[2]; if (/^\.{1,2}\//.test(s)) tryPath(s, [dir]); }
  // path.join(<anything>, 'a', 'b.js'): the literal tail, from the file's folder and from the root (and every folder in between).
  const ups = []; for (let d = dir; d && d !== '.'; d = path.posix.dirname(d)) ups.push(d); ups.push('');
  for (const m of text.matchAll(/path\.(?:join|resolve)\(([^()]*)\)/g)) {
    const lits = Array.from(m[1].matchAll(/['"]([^'"]*)['"]/g)).map((x) => x[1]); if (!lits.length) continue;
    tryPath(lits.join('/'), ups, true); if (lits[0] === '..' || lits[0] === '.') tryPath(lits.join('/'), [dir], true);
  }
  // '/guards/launch.js', 'evals/check.js': a path string of a kit file.
  for (const m of text.matchAll(/['"`/]((?:[\w.-]+\/)*[\w.-]+\.(?:js|json|md|html))['"`]/g)) tryPath(m[1].replace(/^\//, ''), ups);
  // The engine's own loaders: L.guard('independence'), engine('flow-lib').
  for (const m of text.matchAll(/\b(?:guard|engine)\(\s*['"]([\w-]+)['"]\s*\)/g)) for (const b of ['src/guards', 'src/workflow/hooks']) tryPath(b + '/' + m[1], ['']);
  return Array.from(out);
}
function treeKey(root, files) { const h = crypto.createHash('sha1'); for (const f of files) { try { const st = fs.statSync(path.join(root, f)); h.update(f + ':' + st.size + ':' + st.mtimeMs + '\n'); } catch (e) { /* gone */ } } return h.digest('hex').slice(0, 16); }
/** { file: [modules it names] } for every .js file and the text files a test reads; cached in the temp folder by the tree's key. */
function depMap(root) {
  const files = walk(root, '', []).sort(); const all = new Set(files); const key = treeKey(root, files);
  all.dirs = new Set(); all.byDir = {}; for (const f of files) { const d = path.posix.dirname(f); (all.byDir[d] = all.byDir[d] || []).push(f); for (let x = d; x !== '.'; x = path.posix.dirname(x)) all.dirs.add(x); }
  const cache = path.join(os.tmpdir(), 'agentio-depmap-' + key + '.json');
  try { return { files, map: JSON.parse(fs.readFileSync(cache, 'utf8')), cached: true }; } catch (e) { /* build it */ }
  const map = {};
  for (const f of files.filter((x) => /\.js$/.test(x) && !/^src\/vendor\//.test(x))) { let t = ''; try { t = fs.readFileSync(path.join(root, f), 'utf8'); } catch (e) { continue; } map[f] = edges(root, f, t, all); }
  try { fs.writeFileSync(cache, JSON.stringify(map)); } catch (e) { /* only a cache */ }
  return { files, map, cached: false };
}
/** The tests that reach each file: reverse edges, followed transitively. */
function testsReaching(map, target) {
  const rev = {}; for (const [f, es] of Object.entries(map)) for (const e of es) (rev[e] = rev[e] || []).push(f);
  const seen = new Set([target]); const q = [target]; const tests = new Set();
  while (q.length) { const x = q.shift(); for (const p of rev[x] || []) { if (seen.has(p)) continue; seen.add(p); if (isTest(p)) tests.add(p); q.push(p); } }
  return Array.from(tests).sort();
}
const git = (root, args) => cp.spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
/** Changed files since base (default: the merge-base with main), committed or not, and new untracked files. null: no git. */
function changedFiles(root, base) {
  let b = base;
  // The nearest merge-base with the main branch, local or remote (a stale local main would pull in old changes).
  if (!b) { let best = Infinity; for (const m of ['origin/main', 'main', 'origin/master', 'master']) { const r = git(root, ['merge-base', 'HEAD', m]); if (r.status !== 0) continue; const n = Number(git(root, ['rev-list', '--count', r.stdout.trim() + '..HEAD']).stdout); if (n < best) { best = n; b = r.stdout.trim(); } } }
  if (!b) return { noBase: true };
  const d = git(root, ['diff', '--name-only', b]); const o = git(root, ['ls-files', '-o', '--exclude-standard']);
  if (d.status !== 0 || o.status !== 0) return null;
  return { base: b, files: Array.from(new Set(d.stdout.split(/\r?\n/).concat(o.stdout.split(/\r?\n/)).map(norm).filter(Boolean))).filter((f) => !/^(\.claude|projects|temp|\.flow)\//.test(f)).sort() };
}
/** { full, tests, guide, why: [lines] } for the changes of root since base (or for opts.files). */
function pick(root, opts) {
  const o = opts || {}; const why = [];
  const ch = o.files ? { base: '(given)', files: o.files.map(norm) } : changedFiles(root, o.base);
  if (!ch) return { full: true, tests: [], guide: true, why: ['[test-map] No git here: the full run.'] };
  if (ch.noBase) return { full: true, tests: [], guide: true, why: ['[test-map] No main or master branch to compare with (give --base <ref>): the full run.'] };
  if (!ch.files.length) return { full: false, tests: [], guide: false, why: ['[test-map] Nothing changed since ' + ch.base.slice(0, 12) + '.'] };
  const { files, map } = depMap(root); const tests = new Set(); let guide = false; const unmapped = [];
  const allTests = files.filter(isTest); const text = {};
  const mentions = (name) => allTests.filter((t) => { if (!(t in text)) { try { text[t] = fs.readFileSync(path.join(root, t), 'utf8'); } catch (e) { text[t] = ''; } } return new RegExp('[\'"`/]' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[\'"`./]').test(text[t]); });
  for (const f of ch.files) {
    const got = new Set(); const how = [];
    if (isTest(f) && fs.existsSync(path.join(root, f))) { got.add(f); how.push('changed test'); }
    const own = AREAS.find((a) => a[3] && a[0].test(f)); // an area that knows a file's tests better than the import map
    const dep = own ? [] : map[f] !== undefined || /\.(js|json|md|html)$/.test(f) ? testsReaching(map, f) : [];
    if (dep.length) { dep.forEach((t) => got.add(t)); how.push('reached by import'); }
    for (const [re, picks, g] of AREAS) {
      if (!re.test(f)) continue;
      for (const p of picks) {
        const hit = p === 'direct' ? allTests.filter((t) => (map[t] || []).includes(f)) : p === 'mention' ? mentions(path.posix.basename(f).replace(/\.(js|md)$/, '')) : p === 'fixtures' ? allTests.filter((t) => t.startsWith(f.split('/fixtures/')[0] + '/') || mentions(path.posix.basename(f)).includes(t)) : allTests.filter((t) => p.test(t));
        hit.forEach((t) => got.add(t));
      }
      if (g) { guide = true; how.push("guide check"); } how.push('area ' + re.source.slice(0, 30)); break;
    }
    if (!got.size && !how.includes('guide check')) { unmapped.push(f); continue; }
    got.forEach((t) => tests.add(t)); why.push('[test-map] ' + f + ' → ' + (got.size ? got.size + ' test file' + (got.size > 1 ? 's' : '') : 'guide check') + ' (' + how.join(', ') + ')');
  }
  if (unmapped.length) return { full: true, tests: [], guide: true, why: why.concat('[test-map] Full run: no test is known to cover ' + unmapped.slice(0, 5).join(', ') + (unmapped.length > 5 ? ' +' + (unmapped.length - 5) : '') + '.') };
  why.push('[test-map] ' + tests.size + ' of ' + allTests.length + ' test files picked for ' + ch.files.length + ' changed file' + (ch.files.length > 1 ? 's' : '') + ' since ' + ch.base.slice(0, 12) + (guide ? ', plus the guide check' : '') + '.');
  return { full: false, tests: Array.from(tests).sort(), guide, why };
}
module.exports = { TEST_DIRS, isTest, pick, depMap, edges, testsReaching, changedFiles, AREAS };
if (require.main === module) {
  const a = process.argv.slice(2); const bi = a.indexOf('--base'); const r = pick(path.resolve(__dirname, '..', '..'), { base: bi >= 0 ? a[bi + 1] : null });
  if (a.includes('--json')) process.stdout.write(JSON.stringify(r, null, 2) + '\n'); else process.stdout.write(r.why.concat(r.full ? [] : r.tests.map((t) => '  ' + t)).join('\n') + '\n');
}

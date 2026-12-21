'use strict';
// node install.js --check / --home --check: is <target>/.claude/ what the sources would install, is the hook wired as strong as the
// kit's, and how much text loads on every turn (a warning for a user repo, never the reason for exit 1).
const fs = require('fs'); const path = require('path');
const { ROOT, U, fwd, hookDir } = require('./util');
const C = require('./copy');

/** Lists every file of <dir>/.claude/ that is missing, different or extra against the kit sources. */
function checkHome(dir, notes, home) {
  if (home === undefined) home = true;
  const c = path.join(dir, '.claude'); const problems = [];
  // The complete set the installer places (C.kitFiles(), the list the copy itself walks): each file exists and matches.
  const files = C.kitFiles();
  for (const k of files) {
    const dst = path.join(c, k.dst);
    if (!fs.existsSync(dst)) problems.push('missing  .claude/' + k.dst);
    else if (!fs.readFileSync(dst).equals(fs.readFileSync(k.src))) problems.push('differs  .claude/' + k.dst);
  }
  for (const p of C.KIT_PARTS) {
    if (C.KIT_PARTS.find((q) => q.to === p.to) !== p) continue;
    const all = files.filter((k) => k.part.to === p.to).map((k) => k.rel);
    for (const f of C.listRel(path.join(c, p.to), null, '', [])) if (p.mirror && !all.includes(f)) problems.push('extra    .claude/' + fwd(p.to) + '/' + f);
  }
  // The old engine's files in .claude/hooks/ are ours and unused: the next install removes them.
  for (const f of C.listRel(path.join(c, 'hooks'), null, '', [])) if (/^(flow-[^/]*|agentio-[^/]*|independence\.js)$/.test(f)) problems.push('extra    .claude/hooks/' + f + ' (the old engine; node install.js removes it)');
  // The guides and the roles: each file as a home install writes it. Extra files inside a guide's own folder count; the user's own
  // skills and agents beside them do not.
  const owned = {};
  for (const [set, want] of Object.entries(C.managedOutputs(dir, home))) {
    const { ours, kept } = C.classify(dir, set, want); const S = C.SETS[set]; owned[set] = ours;
    for (const [rel, data] of Object.entries(want)) {
      if (!ours.includes(S.name(rel))) continue;
      const dst = path.join(c, S.base, rel); const live = '.claude/' + S.base + '/' + rel;
      if (!fs.existsSync(dst)) problems.push('missing  ' + live);
      else if (!fs.readFileSync(dst).equals(data)) problems.push('differs  ' + live);
    }
    if (set === 'guides' || set === 'vendor') for (const n of ours) for (const f of C.listRel(path.join(c, 'skills', n), null, '', [])) if (!(n + '/' + f in want)) problems.push('extra    .claude/skills/' + n + '/' + f);
    notes.push(...kept.map(S.kept));
    // Ours by the manifest, gone from the kit, still on disk: the next install removes it.
    for (const n of C.obsolete(dir, set, want)) if (fs.existsSync(path.join(c, S.base, S.spot(n)))) problems.push('extra    .claude/' + S.base + '/' + S.spot(n) + (set === 'vendor' ? ' (a vendored skill that agentio.config.json no longer lists)' : ' (the kit no longer has it)'));
  }
  const mf = path.join(c, C.MANIFEST); const mfLive = '.claude/' + C.MANIFEST;
  if (!fs.existsSync(mf)) problems.push('missing  ' + mfLive);
  else if (fs.readFileSync(mf, 'utf8') !== C.manifestText(owned, C.hashesOf(C.managedOutputs(dir, home), owned))) problems.push('differs  ' + mfLive);
  const ret = C.retiredNames(dir);
  if (ret.length) notes.push('Kept in .claude/' + C.RETIRED + '/ (old files of ours that you had edited; Claude Code does not load them): ' + ret.join(', ') + '. Take what you need, then delete them.');
  // The copy alone does nothing: the hook must be wired and the config must say "home".
  const cfg = U.readSettings(path.join(dir, 'agentio.config.json'));
  if (home && (cfg.error || !cfg.s || cfg.s.home !== true)) problems.push('marker   agentio.config.json has no "home": true');
  // A home keeps its projects out of its own git (copy.js markHome writes these lines): a lost line would let a project's files into the home's commits.
  if (home) { const gi = path.join(dir, '.gitignore'); const have = fs.existsSync(gi) ? fs.readFileSync(gi, 'utf8').split(/\r?\n/) : []; for (const l of C.HOME_IGNORE) if (!have.includes(l)) problems.push('gitignore .gitignore has no line "' + l + '" (node install.js --home adds it)'); }
  // Weaker settings count as drift too: a missing hook, a narrower matcher, a shorter timeout, disableAllHooks (also in settings.local.json).
  const want = U.wanted(hookDir(dir));
  for (const [f, hooks] of [['settings.json', true], ['settings.local.json', false]]) {
    const rs = U.readSettings(path.join(c, f));
    if (rs.error) { problems.push('settings ' + rs.error); continue; }
    problems.push(...U.problems(rs.s, '.claude/' + f, want, hooks));
  }
  return problems;
}

/** One line when <dir> is installed in the other mode than the one asked: a home (marker "home": true in agentio.config.json) checked as a
 *  repo, or a repo install (kit installed, no marker, no projects/ folder) checked as a home. Else null. */
function modeMismatch(dir, home) {
  const cfg = U.readSettings(path.join(dir, 'agentio.config.json')); const marked = !!(cfg && !cfg.error && cfg.s && cfg.s.home === true);
  if (!home && marked) return 'this folder is an Agentio home: run `node install.js --home --check ' + fwd(dir) + '`';
  const installed = fs.existsSync(path.join(dir, '.claude', C.MANIFEST));
  if (home && !marked && installed && !fs.existsSync(path.join(dir, 'projects'))) return 'this folder is a repo install, not an Agentio home: run `node install.js --check ' + fwd(dir) + '`';
  return null;
}

/** Characters always loaded: the name and description lines of every skill and agent under <dir>/.claude/. */
function measure(dir) {
  const meta = (f) => { let t = ''; try { t = fs.readFileSync(f, 'utf8'); } catch (e) { return 0; } const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(t); return m ? m[1].split(/\r?\n/).filter((l) => /^(name|description):/.test(l)).join('\n').length : 0; };
  const c = path.join(dir, '.claude'); let skills = 0; let agents = 0;
  try { for (const e of fs.readdirSync(path.join(c, 'skills'), { withFileTypes: true })) if (e.isDirectory()) skills += meta(path.join(c, 'skills', e.name, 'SKILL.md')); } catch (e) { /* none */ }
  try { for (const f of fs.readdirSync(path.join(c, 'agents'))) if (f.endsWith('.md')) agents += meta(path.join(c, 'agents', f)); } catch (e) { /* none */ }
  return { skills, agents, total: skills + agents };
}
/** One line: the always-loaded total against contextBudget.alwaysLoadedTotalChars of the target's config. Never a failure: the
 *  user's own skills and agents count too, and they are theirs to keep. */
function budgetLine(dir) {
  const a = measure(dir); const cfg = C.readConfig(dir); const b = cfg && cfg.c.contextBudget && cfg.c.contextBudget.alwaysLoadedTotalChars;
  const parts = ' (skills ' + a.skills + ', agents ' + a.agents + ')';
  if (!Number.isInteger(b)) return 'Always-loaded text: ' + a.total + ' characters' + parts + '; no contextBudget.alwaysLoadedTotalChars in agentio.config.json.';
  return (a.total > b ? 'Warning: always-loaded text is over its budget: ' : 'Always-loaded text: ') + a.total + ' of ' + b + ' characters' + parts + (a.total > b ? '. Your own skills or agents may push it over; trim descriptions or raise contextBudget.alwaysLoadedTotalChars.' : '.');
}
/** What `node install.js --home --check` reads, as repo paths: a whole folder when the installer copies all of it, else the files it
 *  copies; the guides and roles it installs as skills and agents; the installed copy; the home's .gitignore. */
function checkedPaths() {
  const out = []; const files = C.kitFiles();
  for (const p of C.KIT_PARTS) {
    const mine = files.filter((k) => k.part === p); const all = C.listRel(p.from, null, '', []).filter((r) => !/^test(\/|$)/.test(r)); const rel = (f) => fwd(path.relative(ROOT, f));
    if (mine.length === all.length) out.push(rel(p.from)); else out.push(...mine.map((k) => rel(k.src)));
  }
  return out.concat(['src/guides', 'src/team/roles', '.claude', '.gitignore']);
}
const CHECKED = { cmd: 'node install.js --home --check', reads: checkedPaths() };
module.exports = { checkHome, modeMismatch, budgetLine, measure, CHECKED };

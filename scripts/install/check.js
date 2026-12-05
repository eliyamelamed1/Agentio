'use strict';
// node install.js --check / --home --check: is <target>/.claude/ what the sources would install, are the hooks wired as strong as
// the kit's, and how much text loads on every turn (a warning for a user repo; the kit's own tests fail on it).
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const { ROOT, U, fwd, REPO_CLAUDE } = require('./util');
const C = require('./copy');
const G = require(path.join(ROOT, 'guides', 'lib.js'));

/** Lists every file of <dir>/.claude/ that is missing, different or extra against the kit sources. LESSONS.md is edited in place, so only its presence counts. */
function checkHome(dir, notes, home) {
  if (home === undefined) home = true;
  const c = path.join(dir, '.claude'); const problems = [];
  // The complete set the installer places (C.kitFiles(), the list the copy itself walks): each file exists and matches.
  const files = C.kitFiles();
  for (const k of files) {
    const dst = path.join(c, k.dst);
    if (!fs.existsSync(dst)) problems.push('missing  .claude/' + k.dst);
    else if (!C.isLessons(k) && !fs.readFileSync(dst).equals(fs.readFileSync(k.src))) problems.push('differs  .claude/' + k.dst);
  }
  for (const p of C.KIT_PARTS) {
    const to = path.join(c, p.to); const shown = (f) => '.claude/' + fwd(p.to) + '/' + f;
    // Extra files: the hooks folder may hold the user's own hooks, so only ours count there; the flow's vendor folder is its own part.
    // Two parts can fill one folder (hooks/): its extras are counted once, against the files of both.
    if (C.KIT_PARTS.find((q) => q.to === p.to) !== p) continue;
    const all = files.filter((k) => k.part.to === p.to).map((k) => k.rel);
    const ours = p.to === 'hooks' ? (f) => /^(flow-[^/]*|agentio-[^/]*|independence\.js)$/.test(f) : (f) => !(p.to === path.join('skills', 'flow') && /^vendor(\/|$)/.test(f));
    for (const f of C.listRel(to, null, '', [])) if (ours(f) && !all.includes(f)) problems.push('extra    ' + shown(f));
  }
  // The guides and the roles: each file as a home install writes it. Extra files inside a guide's own folder count; the user's own
  // skills and agents beside them do not.
  const owned = {};
  for (const [set, want] of Object.entries(C.managedOutputs(dir, home))) {
    const { ours, kept } = C.classify(dir, set, want); const S = C.SETS[set]; owned[set] = ours;
    for (const [rel, data] of Object.entries(want)) {
      if (!ours.includes(S.name(rel))) continue;
      const dst = path.join(c, S.base, rel);
      if (!fs.existsSync(dst)) problems.push('missing  .claude/' + S.base + '/' + rel);
      else if (!fs.readFileSync(dst).equals(data)) problems.push('differs  .claude/' + S.base + '/' + rel);
    }
    if (set === 'guides' || set === 'vendor') for (const n of ours) for (const f of C.listRel(path.join(c, 'skills', n), null, '', [])) if (!(n + '/' + f in want)) problems.push('extra    .claude/skills/' + n + '/' + f);
    notes.push(...kept.map(S.kept));
    // Ours by the manifest, gone from the kit, still on disk: the next install removes it.
    for (const n of C.obsolete(dir, set, want)) if (fs.existsSync(path.join(c, S.base, S.spot(n)))) problems.push('extra    .claude/' + S.base + '/' + S.spot(n) + (set === 'vendor' ? ' (a vendored skill that agentio.config.json no longer lists under "vendor")' : ' (a ' + S.what.replace(/s$/, '') + ' the kit no longer has)'));
  }
  const mf = path.join(c, C.MANIFEST);
  if (!fs.existsSync(mf)) problems.push('missing  .claude/' + C.MANIFEST); else if (fs.readFileSync(mf, 'utf8') !== C.manifestText(owned, C.hashesOf(C.managedOutputs(dir, home), owned))) problems.push('differs  .claude/' + C.MANIFEST);
  const ret = C.retiredNames(dir);
  if (ret.length) notes.push('Kept in .claude/' + C.RETIRED + '/ (old files of ours that you had edited; Claude Code does not load them): ' + ret.join(', ') + '. Take what you need, then delete them.');
  // The copy alone does nothing: the hooks must be wired (or the cloud setup script present) and the config must say "home".
  const cfg = U.readSettings(path.join(dir, 'agentio.config.json'));
  if (home && (cfg.error || !cfg.s || cfg.s.home !== true)) problems.push('marker   agentio.config.json has no "home": true');
  // Weaker settings count as drift too: a narrower matcher, a shorter timeout, disableAllHooks (also in settings.local.json).
  const want = U.wanted(REPO_CLAUDE); const cloud = fs.existsSync(path.join(c, 'agentio-cloud-setup.sh'));
  for (const [f, hooks] of [['settings.json', !cloud], ['settings.local.json', false]]) {
    const rs = U.readSettings(path.join(c, f));
    if (rs.error) problems.push('settings ' + rs.error); else problems.push(...U.problems(rs.s, '.claude/' + f, want, hooks));
  }
  return problems;
}

/** One line when <dir> is installed in the other mode than the one asked: a home (marker "home": true in agentio.config.json) checked as a
 *  repo, or a repo install (kit installed, no marker, no projects/ folder) checked as a home. Else null. A home whose marker was lost
 *  still has projects/, so it keeps the "marker" problem of checkHome. */
function modeMismatch(dir, home) {
  const cfg = U.readSettings(path.join(dir, 'agentio.config.json')); const marked = !!(cfg && !cfg.error && cfg.s && cfg.s.home === true);
  if (!home && marked) return 'this folder is an Agentio home: run `node install.js --home --check ' + fwd(dir) + '`';
  const installed = fs.existsSync(path.join(dir, '.claude', C.MANIFEST));
  if (home && !marked && installed && !fs.existsSync(path.join(dir, 'projects'))) return 'this folder is a repo install, not an Agentio home: run `node install.js --check ' + fwd(dir) + '`';
  return null;
}

/** The text Claude Code loads in every session of <dir>: the name and description of every skill and agent installed under
 *  .claude/ (the user's own too), and what the hooks say on a prompt when no flow is open (their path left out). */
function alwaysLoaded(dir) {
  const c = path.join(dir, '.claude'); const meta = (f) => { try { const m = G.parse(fs.readFileSync(f, 'utf8')).meta; return (m.name || '').length + (m.description || '').length; } catch (e) { return 0; } };
  const list = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }); } catch (e) { return []; } };
  const skills = list(path.join(c, 'skills')).filter((e) => e.isDirectory()).reduce((n, e) => n + meta(path.join(c, 'skills', e.name, 'SKILL.md')), 0);
  const agents = list(path.join(c, 'agents')).filter((e) => e.isFile() && e.name.endsWith('.md')).reduce((n, e) => n + meta(path.join(c, 'agents', e.name)), 0);
  return { skills, agents, turn: noFlowText(c).length, get total() { return this.skills + this.agents + this.turn; } };
}
/** What the hooks in <claude dir> add to a prompt when no flow is open (the launcher, or flow-turn.js in an older copy), run on an
 *  empty folder with an empty home. */
function noFlowText(claude) {
  const launch = path.join(claude, 'guards', 'launch.js'); const turn = path.join(claude, 'hooks', 'flow-turn.js');
  const file = fs.existsSync(launch) ? launch : fs.existsSync(turn) ? turn : null; if (!file) return '';
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'agentio-budget-')); const env = Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: d, HOME: d, USERPROFILE: d }); delete env.FLOW_HOOK;
  const r = cp.spawnSync(process.execPath, [file, 'UserPromptSubmit'], { input: JSON.stringify({ cwd: d, hook_event_name: 'UserPromptSubmit', session_id: 'budget', prompt: 'hello' }), encoding: 'utf8', env });
  fs.rmSync(d, { recursive: true, force: true });
  const hooks = path.join(claude, 'hooks');
  return String(r.stdout || '').split(fwd(hooks)).join('').split(hooks).join('');
}
/** One line: the always-loaded total against contextBudget.alwaysLoadedTotalChars of the target's config. Never a failure: the
 *  user's own skills and agents count too, and they are theirs to keep. */
function budgetLine(dir) {
  const a = alwaysLoaded(dir); const cfg = C.readConfig(dir); const b = cfg && cfg.c.contextBudget && cfg.c.contextBudget.alwaysLoadedTotalChars;
  const parts = ' (skills ' + a.skills + ', agents ' + a.agents + ', flow-turn ' + a.turn + ')';
  if (!Number.isInteger(b)) return 'Always-loaded text: ' + a.total + ' characters' + parts + '; no contextBudget.alwaysLoadedTotalChars in agentio.config.json.';
  return (a.total > b ? 'Warning: always-loaded text is over its budget: ' : 'Always-loaded text: ') + a.total + ' of ' + b + ' characters' + parts + (a.total > b ? '. Your own skills or agents may push it over; trim descriptions or raise contextBudget.alwaysLoadedTotalChars.' : '.');
}
/** The full context check (guards/context.js): rule files and their imports too. Lines to print; a warning only. */
function contextLines(dir) {
  try {
    const X = require(path.join(ROOT, 'guards', 'context.js')); const m = X.measure(dir);
    return m.over.length ? ['Warning: over the context budget (guards/context.js): ' + X.overText(m).split('\n').join('; ')] : [];
  } catch (e) { return ['Note: the context check could not run (' + String(e.message || e).split('\n')[0] + ').']; }
}
module.exports = { checkHome, modeMismatch, alwaysLoaded, budgetLine, contextLines };

'use strict';
// node install.js --check / --home --check: is <target>/.claude/ what the sources would install, are the hooks wired as strong as
// the kit's, and how much text loads on every turn (a warning for a user repo; the kit's own tests fail on it).
const fs = require('fs'); const path = require('path'); const crypto = require('crypto');
const { ROOT, U, fwd, REPO_CLAUDE } = require('./util'); const Wt = require('./waiting');
const C = require('./copy'); const P = require(path.join(ROOT, 'src', 'workflow', 'hooks', 'agentio-packs.js'));

/** Lists every file of <dir>/.claude/ that is missing, different or extra against the kit sources. LESSONS.md is edited in place, so only its presence counts. */
function checkHome(dir, notes, home) {
  if (home === undefined) home = true;
  const c = path.join(dir, '.claude'); const problems = [];
  // The home's own open flow with an approved plan (waiting.js): a file of the plan whose live copy is as committed waits for the flow
  // to close instead of failing. Null (no such flow, or any doubt): every difference fails.
  const W = home ? Wt.waiter(dir) : null; const waits = []; const waitMf = {}; // waitMf: manifest key -> live bytes or null, as installed
  const add = (kind, live, srcs, key) => { if (W && W.wait(srcs, live)) { waits.push(live); if (key) waitMf[key] = fs.existsSync(path.join(dir, live)) ? fs.readFileSync(path.join(dir, live)) : null; } else problems.push(kind + live); };
  // The complete set the installer places (C.kitFiles(), the list the copy itself walks): each file exists and matches.
  const files = C.kitFiles();
  for (const k of files) {
    const dst = path.join(c, k.dst);
    if (!fs.existsSync(dst)) add('missing  ', '.claude/' + k.dst, k.src);
    else if (!C.isLessons(k) && !fs.readFileSync(dst).equals(fs.readFileSync(k.src))) add('differs  ', '.claude/' + k.dst, k.src);
  }
  for (const p of C.KIT_PARTS) {
    const to = path.join(c, p.to); const shown = (f) => '.claude/' + fwd(p.to) + '/' + f;
    // Extra files: the hooks folder may hold the user's own hooks, so only ours count there; the flow's vendor folder is its own part.
    // Two parts can fill one folder (hooks/): its extras are counted once, against the files of both.
    if (C.KIT_PARTS.find((q) => q.to === p.to) !== p) continue;
    const all = files.filter((k) => k.part.to === p.to).map((k) => k.rel);
    const ours = p.to === 'hooks' ? (f) => /^(flow-[^/]*|agentio-[^/]*|independence\.js)$/.test(f) : (f) => !(p.to === path.join('skills', 'flow') && /^vendor(\/|$)/.test(f));
    // An extra file's source is where a part that fills this folder would have taken it from (its source was deleted).
    const from = (f) => C.KIT_PARTS.filter((q) => q.to === p.to && !(q.skip && f.split('/').some((x, i, a) => q.skip(a.slice(0, i + 1).join('/'))))).map((q) => path.join(q.from, f));
    for (const f of C.listRel(to, null, '', [])) if (ours(f) && !all.includes(f)) add('extra    ', shown(f), from(f));
  }
  // The guides and the roles: each file as a home install writes it. Extra files inside a guide's own folder count; the user's own
  // skills and agents beside them do not.
  const owned = {};
  for (const [set, want] of Object.entries(C.managedOutputs(dir, home))) {
    const { ours, kept } = C.classify(dir, set, want); const S = C.SETS[set]; owned[set] = ours;
    for (const [rel, data] of Object.entries(want)) {
      if (!ours.includes(S.name(rel))) continue;
      const dst = path.join(c, S.base, rel); const live = '.claude/' + S.base + '/' + rel;
      if (!fs.existsSync(dst)) add('missing  ', live, Wt.managedSources(set, rel), S.base + '/' + rel);
      else if (!fs.readFileSync(dst).equals(data)) add('differs  ', live, Wt.managedSources(set, rel), S.base + '/' + rel);
    }
    if (set === 'guides' || set === 'vendor') for (const n of ours) for (const f of C.listRel(path.join(c, 'skills', n), null, '', [])) if (!(n + '/' + f in want)) add('extra    ', '.claude/skills/' + n + '/' + f, Wt.managedSources(set, n + '/' + f), 'skills/' + n + '/' + f);
    notes.push(...kept.map(S.kept));
    // Ours by the manifest, gone from the kit, still on disk: the next install removes it.
    for (const n of C.obsolete(dir, set, want)) if (fs.existsSync(path.join(c, S.base, S.spot(n)))) problems.push('extra    .claude/' + S.base + '/' + S.spot(n) + (set === 'vendor' ? ' (a vendored skill that agentio.config.json no longer lists under "vendor")' : ' (a ' + S.what.replace(/s$/, '') + ' the kit no longer has)'));
  }
  const mf = path.join(c, C.MANIFEST); const mfLive = '.claude/' + C.MANIFEST;
  if (!fs.existsSync(mf)) problems.push('missing  ' + mfLive);
  else if (fs.readFileSync(mf, 'utf8') !== C.manifestText(owned, C.hashesOf(C.managedOutputs(dir, home), owned))) {
    // The manifest waits only with files that wait, and only when it is exactly what the install wrote if those files were as installed
    // (their live bytes; a missing one and an item with no folder yet were not installed).
    const asInstalled = () => {
      const was = {}; for (const set of Object.keys(owned)) was[set] = owned[set].filter((n) => fs.existsSync(path.join(c, C.SETS[set].base, C.SETS[set].spot(n))));
      const h = C.hashesOf(C.managedOutputs(dir, home), was);
      for (const [key, bytes] of Object.entries(waitMf)) { if (bytes) h[key] = crypto.createHash('sha256').update(bytes).digest('hex'); else delete h[key]; }
      return C.manifestText(was, h);
    };
    if (W && waits.length && W.unchanged(mfLive) && fs.readFileSync(mf, 'utf8') === asInstalled()) waits.push(mfLive); else problems.push('differs  ' + mfLive);
  }
  notes.push(...waits.map(Wt.line));
  const ret = C.retiredNames(dir);
  if (ret.length) notes.push('Kept in .claude/' + C.RETIRED + '/ (old files of ours that you had edited; Claude Code does not load them): ' + ret.join(', ') + '. Take what you need, then delete them.');
  // The copy alone does nothing: the hooks must be wired (or the cloud setup script present) and the config must say "home".
  const cfg = U.readSettings(path.join(dir, 'agentio.config.json'));
  if (home && (cfg.error || !cfg.s || cfg.s.home !== true)) problems.push('marker   agentio.config.json has no "home": true');
  // A home keeps its projects out of its own git (copy.js markHome writes these lines): a lost line would let a project's files into the home's commits.
  if (home) { const gi = path.join(dir, '.gitignore'); const have = fs.existsSync(gi) ? fs.readFileSync(gi, 'utf8').split(/\r?\n/) : []; for (const l of C.HOME_IGNORE) if (!have.includes(l)) problems.push('gitignore .gitignore has no line "' + l + '" (node install.js --home adds it)'); }
  // Weaker settings count as drift too: a narrower matcher, a shorter timeout, disableAllHooks (also in settings.local.json).
  const want = U.wanted(REPO_CLAUDE); const cloud = fs.existsSync(path.join(c, 'agentio-cloud-setup.sh'));
  // The home's own flow adds a hook event (the sources wire it, the installed copy does not know it): with .claude/settings.json as at
  // the flow's start and agentio-user-hooks.js a plan file, only that event's missing entry waits. Any other settings drift fails.
  const fresh = W ? Wt.newEvents(dir) : []; const src = path.join(ROOT, 'src', 'workflow', 'hooks', 'agentio-user-hooks.js');
  // Likewise a PreToolUse matcher the flow widened (the prompt-scheduling tools): only the narrower matcher of our own group waits.
  const wider = W ? Wt.newMatcher(dir) : false;
  const waitsFor = (f, p) => { const m = /^hook +\.claude\/settings\.json has no (\w+) hook /.exec(p); if (f === 'settings.json' && wider && /^matcher +\.claude\/settings\.json hooks\.PreToolUse: /.test(p) && W.wait(src, '.claude/settings.json')) return 'PreToolUse matcher'; return f === 'settings.json' && m && fresh.includes(m[1]) && W.wait(src, '.claude/settings.json') ? m[1] : null; };
  for (const [f, hooks] of [['settings.json', !cloud], ['settings.local.json', false]]) {
    const rs = U.readSettings(path.join(c, f));
    if (rs.error) { problems.push('settings ' + rs.error); continue; }
    for (const p of U.problems(rs.s, '.claude/' + f, want, hooks)) { const ev = waitsFor(f, p); if (ev) notes.push(Wt.line('.claude/settings.json hooks.' + ev)); else problems.push(p); }
  }
  // Each project's pack (decision 0017): its copies, the pack manifest, and its hooks in settings.local.json (a cloud home: in the user settings at setup time, not checked here).
  if (home) problems.push(...P.check(dir, cloud ? null : path.join(c, 'settings.local.json')));
  const ob = home ? packOver(dir) : null; if (ob) problems.push(ob);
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

/** One line: the always-loaded total against contextBudget.alwaysLoadedTotalChars of the target's config. Never a failure: the
 *  user's own skills and agents count too, and they are theirs to keep. */
function budgetLine(dir) {
  // One function, one number: the total of guards/context.js (what evals/check.js prints as its cost), not a count of its own.
  const m = require(path.join(ROOT, 'src', 'guards', 'context.js')).measure(dir).totals;
  const a = { skills: m.skills, agents: m.agents, turn: m.hookNoFlow, rules: m.rules, total: m.total };
  const cfg = C.readConfig(dir); const b = cfg && cfg.c.contextBudget && cfg.c.contextBudget.alwaysLoadedTotalChars;
  const parts = ' (' + (a.rules ? 'rule files ' + a.rules + ', ' : '') + 'skills ' + a.skills + ', agents ' + a.agents + ', flow-turn ' + a.turn + ')';
  if (!Number.isInteger(b)) return 'Always-loaded text: ' + a.total + ' characters' + parts + '; no contextBudget.alwaysLoadedTotalChars in agentio.config.json.';
  return (a.total > b ? 'Warning: always-loaded text is over its budget: ' : 'Always-loaded text: ') + a.total + ' of ' + b + ' characters' + parts + (a.total > b ? '. Your own skills or agents may push it over; trim descriptions or raise contextBudget.alwaysLoadedTotalChars.' : '.');
}
/** Always-loaded characters per installed pack (name + description of each skill and agent): [{ name, chars, skills, agents }]. */
function packMeasure(home) {
  const mf = P.readManifest(home); const descLines = P.descLines; const c = path.join(home, '.claude'); const out = [];
  const meta = (f) => { let t = ''; try { t = fs.readFileSync(f, 'utf8'); } catch (e) { return 0; } const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(t); if (!m) return 0; const ls = m[1].split(/\r?\n/); const nm = ls.map((l) => /^name:\s*(.*)$/.exec(l)).find(Boolean); const d = descLines(ls); return (nm ? nm[1].trim().length : 0) + (d ? d.value.length : 0); };
  for (const p of Object.keys(mf.projects).sort()) {
    const x = mf.projects[p] || {}; const sk = Array.isArray(x.skills) ? x.skills : []; const ag = Array.isArray(x.agents) ? x.agents : [];
    out.push({ name: p, skills: sk.length, agents: ag.length, chars: sk.reduce((a, n) => a + meta(path.join(c, 'skills', n, 'SKILL.md')), 0) + ag.reduce((a, n) => a + meta(path.join(c, 'agents', n + '.md')), 0) });
  }
  return out;
}
/** The project packs' always-loaded characters, per project: never counted in the kit's budget (guards/context.js leaves them out),
 *  but they load in every session, so the line says the total with them, and warns when that passes alwaysLoadedTotalChars. */
function packBudget(dir) {
  const packs = packMeasure(dir); if (!packs.length) return null;
  const n = packs.reduce((a, x) => a + x.chars, 0); const kit = require(path.join(ROOT, 'src', 'guards', 'context.js')).measure(dir).totals.total;
  const cfg = C.readConfig(dir); const b = cfg && cfg.c.contextBudget && cfg.c.contextBudget.alwaysLoadedTotalChars;
  return { packs, n, kit, b, over: Number.isInteger(b) && kit + n > b };
}
/** The kit + packs total past alwaysLoadedTotalChars, as a --home --check problem (exit 1): the packs load in every session. Else null. */
function packOver(dir) { const x = packBudget(dir); return x && x.over ? 'budget  kit + project packs: ' + (x.kit + x.n) + ' > ' + x.b + ' always-loaded characters (packs ' + x.packs.map((p) => p.name + ' ' + p.chars).join(', ') + '). Trim the projects\' skill and agent descriptions, or raise contextBudget.alwaysLoadedTotalChars' : null; }
function packLines(dir) {
  const x = packBudget(dir); if (!x) return []; const { packs, n, kit, b, over } = x;
  return [(over ? 'Warning: ' : '') + 'Project packs: ' + n + ' always-loaded characters (' + packs.map((x) => x.name + ' ' + x.chars).join(', ') + '), not in the kit\'s budget; with them the total is ' + (kit + n) + (Number.isInteger(b) ? ' of ' + b : '') + '.' + (over ? ' Trim the projects\' skill and agent descriptions, or raise contextBudget.alwaysLoadedTotalChars.' : '')];
}
/** The full context check (guards/context.js): rule files and their imports too. Lines to print; a warning only. */
function contextLines(dir) {
  try {
    const X = require(path.join(ROOT, 'src', 'guards', 'context.js')); const m = X.measure(dir);
    return m.over.length ? ['Warning: over the context budget (guards/context.js): ' + X.overText(m).split('\n').join('; ')] : [];
  } catch (e) { return ['Note: the context check could not run (' + String(e.message || e).split('\n')[0] + ').']; }
}
/** What `node install.js --home --check` reads, as repo paths (scripts/guide.js shows it as the form check of what it names): a whole folder
 *  when the installer copies all of it, else the files it copies; the guides and roles it installs as skills and agents; the installed copy; the home's .gitignore. */
function checkedPaths() {
  const out = []; const files = C.kitFiles();
  for (const p of C.KIT_PARTS) {
    const mine = files.filter((k) => k.part === p); const all = C.listRel(p.from, null, '', []).filter((r) => !/^test(\/|$)/.test(r)); const rel = (f) => fwd(path.relative(ROOT, f));
    if (mine.length === all.length) out.push(rel(p.from)); else out.push(...mine.map((k) => rel(k.src)));
  }
  return out.concat(['src/guides', 'src/team/roles', '.claude', '.gitignore']);
}
const CHECKED = { cmd: 'node install.js --home --check', reads: checkedPaths() };
module.exports = { checkHome, modeMismatch, budgetLine, packLines, packOver, packMeasure, contextLines, CHECKED };

'use strict';
// node install.js --doctor [dir]: is the kit installed, wired, the same as the sources, working on this machine, and has it been
// seen firing in a real Claude Code session? One line per check, ✓ / ✗ / ? with the fix on the same line. Exit 1 on any ✗.
// Read-only: the smoke run uses a temp project and a temp HOME, and never counts as a real firing (AGENTIO_TEST, no transcript_path).
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const { ROOT, U, fwd, REPO_CLAUDE } = require('./util');
const MIN_NODE = 18;
const OK = '✓'; const BAD = '✗'; const UNK = '?';
const EV_SHORT = { UserPromptSubmit: 'prompt', PreToolUse: 'tool', Stop: 'stop', SubagentStart: 'helper start', SubagentStop: 'helper stop', PreCompact: 'compact', PostToolUse: 'page press', SessionStart: 'after compact' };
// "hooks seen" asks for these three: the helper events fire only when a sub-agent runs ("sub-agent ids" says whether one was seen), the
// compaction ones only when the session is shortened.
const SEEN = ['UserPromptSubmit', 'PreToolUse', 'Stop'];
const ago = (iso) => { const m = Math.round((Date.now() - Date.parse(iso)) / 60000); return m < 60 ? m + 'm ago' : m < 2880 ? Math.round(m / 60) + 'h ago' : Math.round(m / 1440) + 'd ago'; };

function modeOf(dir) {
  const cfg = U.readSettings(path.join(dir, 'agentio.config.json')); const c = path.join(dir, '.claude');
  if (!fs.existsSync(path.join(c, 'guards', 'launch.js'))) return null;
  const cloud = fs.existsSync(path.join(c, 'agentio-cloud-setup.sh'));
  return (cfg && !cfg.error && cfg.s && cfg.s.home === true ? 'home' : 'repo') + (cloud ? ' + cloud' : '');
}
/** The checks, as lines. */
function run(dir) {
  const lines = []; const say = (mark, what, text) => lines.push(mark + ' ' + what.padEnd(16) + ' ' + text);
  const major = Number(process.versions.node.split('.')[0]);
  say(major >= MIN_NODE ? OK : BAD, 'Node', process.versions.node + (major >= MIN_NODE ? '' : ' — fix: install Node ' + MIN_NODE + ' or newer'));
  const mode = modeOf(dir); const home = !!mode && /^home/.test(mode); const cloud = !!mode && /cloud/.test(mode);
  if (!mode) { say(BAD, 'installed', 'no kit in ' + fwd(dir) + '/.claude — fix: node install.js --home ' + fwd(dir) + '  (or node install.js <repo>)'); return lines; }
  say(OK, 'installed', mode + ' in ' + fwd(dir));
  const fix = 'node install.js ' + (home ? '--home ' : '') + fwd(dir);
  // Hooks: the launcher on each event, timeouts, onFailure; cloud installs wire the user settings through the setup script.
  const want = U.wanted(REPO_CLAUDE); const userFile = path.join(os.homedir(), '.claude', 'settings.json');
  const wired = cloud ? U.readSettings(userFile) : U.readSettings(path.join(dir, '.claude', 'settings.json'));
  const wp = wired.error ? [wired.error] : cloud ? U.problems(wired.s, '~/.claude/settings.json', U.wanted(fwd(path.join(dir, '.claude'))), true).filter((p) => !/^disable/.test(p)) : U.problems(wired.s, '.claude/settings.json', want, true).filter((p) => !/^disable/.test(p));
  const pre = ((wired.s && wired.s.hooks && wired.s.hooks.PreToolUse) || []).some((g) => (g.hooks || []).some((h) => U.OURS.test(h.command || '') && h.onFailure === 'block'));
  if (wp.length) say(BAD, 'hooks wired', wp.length + ' problem' + (wp.length > 1 ? 's' : '') + ': ' + wp[0].replace(/\s+/g, ' ').slice(0, 90) + ' — fix: ' + (cloud ? 'sh .claude/agentio-cloud-setup.sh' : fix));
  else say(pre ? OK : UNK, 'hooks wired', 'launcher on ' + U.EVENTS.map((e) => EV_SHORT[e]).join(', ') + (pre ? ', onFailure: block' : ' — onFailure: block missing on PreToolUse; fix: ' + fix));
  const off = [['.claude/settings.json', path.join(dir, '.claude', 'settings.json')], ['.claude/settings.local.json', path.join(dir, '.claude', 'settings.local.json')], ['~/.claude/settings.json', userFile]]
    .filter(([, f]) => { const r = U.readSettings(f); return !r.error && r.s && r.s.disableAllHooks === true; }).map(([n]) => n);
  say(off.length ? BAD : OK, 'hooks on', off.length ? 'disableAllHooks is true in ' + off.join(', ') + ' — fix: delete that line by hand (the installer never touches it)' : 'no disableAllHooks');
  // The copy against the sources (the same check as --check), files only.
  try {
    const K = require('./check'); const p = K.checkHome(dir, [], home).filter((x) => !/^(settings|disable|timeout|matcher|missing  hooks|old )/.test(x) && !/settings/.test(x.split(/\s+/)[0]));
    say(p.length ? BAD : OK, 'matches sources', p.length ? p.length + ' file' + (p.length > 1 ? 's' : '') + ' differ (' + p[0].replace(/\s+/g, ' ').slice(0, 60) + ') — fix: ' + fix : '.claude/ is what this kit installs');
  } catch (e) { say(UNK, 'matches sources', 'could not compare (' + String(e.message || e).split('\n')[0].slice(0, 80) + ')'); }
  lines.push(smoke(dir));
  // Real firings (guards/firings.js seen): per event the last time and how many.
  const F = require(path.join(ROOT, 'src', 'guards', 'firings.js'));
  let seen = {}; try { seen = JSON.parse(fs.readFileSync(F.seenPath(dir), 'utf8')) || {}; } catch (e) { seen = {}; }
  const ev = seen.events || {}; const missing = SEEN.filter((e) => !ev[e]);
  if (SEEN.every((e) => !ev[e])) say(UNK, 'hooks seen', 'never seen in a real Claude Code session yet: open Claude Code here and type any message, then run --doctor again');
  else say(missing.length ? UNK : OK, 'hooks seen', SEEN.filter((e) => ev[e]).map((e) => EV_SHORT[e] + ' ' + ev[e].count + 'x, last ' + ago(ev[e].last)).join(' · ') + (missing.length ? ' — not yet: ' + missing.map((e) => EV_SHORT[e]).join(', ') + (missing.includes('Stop') ? ' (let one reply finish)' : missing.includes('PreToolUse') ? ' (ask for a file edit)' : '') : ''));
  if (SEEN.some((e) => ev[e])) lines.push('  (recorded by the hooks; an agent with shell access could fake this file: the blocked edit in docs/VERIFY.md is the real proof)');
  say(seen.agents ? OK : UNK, 'sub-agent ids', seen.agents ? 'seen (' + seen.agents.count + ', last ' + ago(seen.agents.last) + '): strong independence mode is available' : 'not seen yet: the first flow review with a sub-agent shows it');
  try {
    const b = require('./check').budgetLine(dir); const over = /^Warning/.test(b); const m = /(\d+) of (\d+)/.exec(b) || /text: (\d+)/.exec(b);
    say(over ? UNK : OK, 'always-loaded', (m ? m[1] + (m[2] ? ' of ' + m[2] : '') + ' characters' : b.slice(0, 80)) + (over ? ' — over budget: trim descriptions or raise contextBudget.alwaysLoadedTotalChars' : ''));
  } catch (e) { say(UNK, 'always-loaded', 'could not measure'); }
  // The review depth the install came with (flow-pace.js): a baseline out of the repo, and no checklist id removed since.
  try {
    const P = require(path.join(ROOT, 'src', 'workflow', 'hooks', 'flow-pace.js')); const L = require(path.join(ROOT, 'src', 'workflow', 'hooks', 'flow-lib.js'));
    const f = P.baselinePath(L, fwd(dir)); const base = fs.existsSync(f) ? L.readJson(f, {}) || {} : null; const gone = base ? P.dropped(fwd(dir), base) : [];
    say(!base ? UNK : gone.length ? BAD : OK, 'review depth', !base ? 'no baseline (moved, re-cloned or an older install) — fix: ' + fix : gone.length ? 'removed since the install: ' + gone.slice(0, 3).join(', ') + ' — fix: put the lines back (git checkout), or re-run ' + fix + ' to accept' : Object.values(base).reduce((n, x) => n + x.length, 0) + ' checklist ids, none removed since the install');
  } catch (e) { say(UNK, 'review depth', 'could not read its baseline'); }
  // The weekly check's record (factory/weekly.js), per home or repo.
  try {
    const W = require(path.join(ROOT, 'src', 'factory', 'weekly.js')); const L = require(path.join(ROOT, 'src', 'workflow', 'hooks', 'flow-lib.js'));
    const rec = L.readJson(W.file(L, W.rootOf(dir)), null);
    say(rec && rec.lastRun ? OK : UNK, 'weekly check', rec && rec.lastRun ? 'last run ' + rec.lastRun.slice(0, 10) : 'never run yet — ask Claude: run the weekly check');
  } catch (e) { say(UNK, 'weekly check', 'could not read its record'); }
  const g = cp.spawnSync('git', ['--version'], { encoding: 'utf8' });
  say(g.status === 0 ? OK : BAD, 'git', g.status === 0 ? g.stdout.trim().replace(/^git version /, '') : 'not found — fix: install git (the seals and the review hashes use it)');
  if (home) {
    const ig = cp.spawnSync('git', ['check-ignore', '-q', 'projects/x/file'], { cwd: dir });
    const lines0 = (() => { try { return fs.readFileSync(path.join(dir, '.gitignore'), 'utf8').split(/\r?\n/); } catch (e) { return []; } })();
    const okIg = ig.status === 0 || (ig.status !== 1 && lines0.includes('projects/*'));
    say(okIg ? OK : BAD, 'projects/ ignored', okIg ? 'projects/ stays out of the home\'s git' : 'projects/ is not gitignored — fix: ' + fix);
  }
  return lines;
}
/** The installed launcher, once, with a fake prompt and a fake file write in a temp project (Windows paths too on win32). */
function smoke(dir) {
  const launcher = path.join(dir, '.claude', 'guards', 'launch.js');
  const t = fs.mkdtempSync(path.join(os.tmpdir(), 'agentio-doctor-')); const h = fs.mkdtempSync(path.join(os.tmpdir(), 'agentio-doctorhome-'));
  try {
    fs.mkdirSync(path.join(t, '.git'));
    const env = Object.assign({}, process.env, { HOME: h, USERPROFILE: h, AGENTIO_TEST: '1' }); delete env.FLOW_HOOK; delete env.CLAUDE_CONFIG_DIR;
    const forms = [fwd(t)].concat(process.platform === 'win32' ? [t.replace(/\//g, '\\')] : []); const bad = [];
    for (const p of forms) {
      const fire = (ev, extra) => cp.spawnSync(process.execPath, [launcher, ev], { input: JSON.stringify(Object.assign({ cwd: p, hook_event_name: ev, session_id: 'doctor' }, extra)), encoding: 'utf8', env: Object.assign({}, env, { CLAUDE_PROJECT_DIR: p }), cwd: t, timeout: 60000 });
      const a = fire('UserPromptSubmit', { prompt: 'hello' }); const b = fire('PreToolUse', { tool_name: 'Write', tool_input: { file_path: p + (p.includes('\\') ? '\\' : '/') + 'a.txt', content: 'x' } });
      if (a.status !== 0 || !/\[flow\]/.test(a.stdout)) bad.push('prompt (' + p + '): exit ' + a.status + ' ' + String(a.stderr).split('\n')[0].slice(0, 60));
      else if (b.status !== 0) bad.push('tool (' + p + '): exit ' + b.status + ' ' + String(b.stderr).split('\n')[0].slice(0, 60));
    }
    return (bad.length ? BAD : OK) + ' ' + 'runs here'.padEnd(16) + ' ' + (bad.length ? bad[0] + ' — fix: report this line (the kit does not run on ' + process.platform + ')' : 'the launcher answered a test prompt and a file write on ' + process.platform + (forms.length > 1 ? ', Windows paths too' : ''));
  } finally { for (const d of [t, h]) fs.rmSync(d, { recursive: true, force: true }); }
}
module.exports = { run, smoke, modeOf };

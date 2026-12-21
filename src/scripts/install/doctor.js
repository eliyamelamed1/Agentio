'use strict';
// node install.js --doctor [dir]: is the kit installed, wired, the same as the sources, and does the hook run on this machine?
// One line per check, ✓ / ✗ / ? with the fix on the same line. Exit 1 on any ✗.
// Read-only: the smoke run uses a temp project and a temp HOME.
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const { U, fwd, hookDir } = require('./util');
const MIN_NODE = 18;
const OK = '✓'; const BAD = '✗'; const UNK = '?';
const EV_SHORT = { UserPromptSubmit: 'prompt', PreToolUse: 'tool' };

function modeOf(dir) {
  const cfg = U.readSettings(path.join(dir, 'agentio.config.json')); const c = path.join(dir, '.claude');
  if (!fs.existsSync(path.join(c, 'core', 'hook.js'))) return null;
  return cfg && !cfg.error && cfg.s && cfg.s.home === true ? 'home' : 'repo';
}
/** The checks, as lines. */
function run(dir) {
  const lines = []; const say = (mark, what, text) => lines.push(mark + ' ' + what.padEnd(16) + ' ' + text);
  const major = Number(process.versions.node.split('.')[0]);
  say(major >= MIN_NODE ? OK : BAD, 'Node', process.versions.node + (major >= MIN_NODE ? '' : ' — fix: install Node ' + MIN_NODE + ' or newer'));
  const mode = modeOf(dir); const home = mode === 'home';
  if (!mode) { say(BAD, 'installed', 'no kit in ' + fwd(dir) + '/.claude — fix: node install.js --home ' + fwd(dir) + '  (or node install.js <repo>)'); return lines; }
  say(OK, 'installed', mode + ' in ' + fwd(dir));
  const fix = 'node install.js ' + (home ? '--home ' : '') + fwd(dir);
  const want = U.wanted(hookDir(dir)); const wired = U.readSettings(path.join(dir, '.claude', 'settings.json'));
  const wp = wired.error ? [wired.error] : U.problems(wired.s, '.claude/settings.json', want, true).filter((p) => !/^disable/.test(p));
  const pre = ((wired.s && wired.s.hooks && wired.s.hooks.PreToolUse) || []).some((g) => (g.hooks || []).some((h) => U.OURS.test(h.command || '') && h.onFailure === 'block'));
  if (wp.length) say(BAD, 'hooks wired', wp.length + ' problem' + (wp.length > 1 ? 's' : '') + ': ' + wp[0].replace(/\s+/g, ' ').slice(0, 90) + ' — fix: ' + fix);
  else say(pre ? OK : UNK, 'hooks wired', 'core hook on ' + U.EVENTS.map((e) => EV_SHORT[e]).join(', ') + (pre ? ', onFailure: block' : ' — onFailure: block missing on PreToolUse; fix: ' + fix));
  const off = [['.claude/settings.json', path.join(dir, '.claude', 'settings.json')], ['.claude/settings.local.json', path.join(dir, '.claude', 'settings.local.json')], ['~/.claude/settings.json', path.join(os.homedir(), '.claude', 'settings.json')]]
    .filter(([, f]) => { const r = U.readSettings(f); return !r.error && r.s && r.s.disableAllHooks === true; }).map(([n]) => n);
  say(off.length ? BAD : OK, 'hooks on', off.length ? 'disableAllHooks is true in ' + off.join(', ') + ' — fix: delete that line by hand (the installer never touches it)' : 'no disableAllHooks');
  try {
    const K = require('./check'); const p = K.checkHome(dir, [], home).filter((x) => !/^(settings|disable|timeout|matcher|hook |old )/.test(x));
    say(p.length ? BAD : OK, 'matches sources', p.length ? p.length + ' file' + (p.length > 1 ? 's' : '') + ' differ (' + p[0].replace(/\s+/g, ' ').slice(0, 60) + ') — fix: ' + fix : '.claude/ is what the sources would install');
  } catch (e) { say(UNK, 'matches sources', 'could not compare (' + String(e.message || e).split('\n')[0].slice(0, 80) + ')'); }
  lines.push(smoke(dir));
  try {
    const b = require('./check').budgetLine(dir); const over = /^Warning/.test(b); const m = /(\d+) of (\d+)/.exec(b) || /text: (\d+)/.exec(b);
    say(over ? UNK : OK, 'always-loaded', (m ? m[1] + (m[2] ? ' of ' + m[2] : '') + ' characters' : b.slice(0, 80)) + (over ? ' — over budget: trim descriptions or raise contextBudget.alwaysLoadedTotalChars' : ''));
  } catch (e) { say(UNK, 'always-loaded', 'could not measure'); }
  const g = cp.spawnSync('git', ['--version'], { encoding: 'utf8' });
  say(g.status === 0 ? OK : BAD, 'git', g.status === 0 ? g.stdout.trim().replace(/^git version /, '') : 'not found — fix: install git');
  if (home) {
    const ig = cp.spawnSync('git', ['check-ignore', '-q', 'projects/x/file'], { cwd: dir });
    const lines0 = (() => { try { return fs.readFileSync(path.join(dir, '.gitignore'), 'utf8').split(/\r?\n/); } catch (e) { return []; } })();
    const okIg = ig.status === 0 || (ig.status !== 1 && lines0.includes('projects/*'));
    say(okIg ? OK : BAD, 'projects/ ignored', okIg ? 'projects/ stays out of the home\'s git' : 'projects/ is not gitignored — fix: ' + fix);
  }
  return lines;
}
/** The installed hook, once, with a fake prompt and a fake file write in a temp project. */
function smoke(dir) {
  const hook = path.join(dir, '.claude', 'core', 'hook.js');
  const t = fs.mkdtempSync(path.join(os.tmpdir(), 'agentio-doctor-')); const h = fs.mkdtempSync(path.join(os.tmpdir(), 'agentio-doctorhome-'));
  try {
    fs.mkdirSync(path.join(t, '.git'));
    const env = Object.assign({}, process.env, { HOME: h, USERPROFILE: h, AGENTIO_TEST: '1', CLAUDE_PROJECT_DIR: t });
    const fire = (ev, extra) => cp.spawnSync(process.execPath, [hook, ev], { input: JSON.stringify(Object.assign({ cwd: t, hook_event_name: ev, session_id: 'doctor' }, extra)), encoding: 'utf8', env, timeout: 15000 });
    const a = fire('UserPromptSubmit', { prompt: 'hello' }); const b = fire('PreToolUse', { tool_name: 'Write', tool_input: { file_path: path.join(t, 'a.txt'), content: 'x' } });
    const bad = a.status !== 0 ? 'prompt: exit ' + a.status + ' ' + String(a.stderr).split('\n')[0].slice(0, 60) : b.status !== 0 ? 'tool: exit ' + b.status + ' ' + String(b.stderr).split('\n')[0].slice(0, 60) : null;
    return (bad ? BAD : OK) + ' ' + 'runs here'.padEnd(16) + ' ' + (bad ? bad + ' — fix: report this line (the kit does not run on ' + process.platform + ')' : 'the hook answered a prompt and a file write');
  } finally { for (const d of [t, h]) fs.rmSync(d, { recursive: true, force: true }); }
}
module.exports = { run, smoke, modeOf };

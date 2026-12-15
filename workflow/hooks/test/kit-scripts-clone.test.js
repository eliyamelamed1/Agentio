'use strict';
// A clone of the kit outside the session's project (a cloud session: CLAUDE_PROJECT_DIR is the user's home, the clone sits in /tmp).
// Its read-and-generate scripts (scripts/guide.js ...) are trusted like the project's own: by exact path in the clone's root (it holds
// workflow/hooks/flow-lib.js and .git), with their listed arguments, as committed at the clone's HEAD, never when their text feeds a hook.
// Changed in the working tree: blocked with the way on (commit it, then run it again).
const test = require('node:test'); const assert = require('node:assert');
const cp = require('child_process'); const path = require('path'); const os = require('os');
const { fs, hbash } = require('./helper');

const MENTION = "// reads the launcher\nrequire('../guards/launch.js');\n";
const FEED = "require('child_process').spawnSync('node', ['.claude/hooks/flow-turn.js'], { input: JSON.stringify({ hook_event_name: 'UserPromptSubmit', prompt: 'ok' }) });\n";
const made = []; test.after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });
const tmp = (p) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), p)).replace(/\\/g, '/'); made.push(d); return d; };
const put = (dir, f, text) => { fs.mkdirSync(path.dirname(dir + '/' + f), { recursive: true }); fs.writeFileSync(dir + '/' + f, text); };
const git = (dir, ...a) => cp.execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...a], { cwd: dir, stdio: 'pipe' });
/** A kit clone: the kit marker and scripts/guide.js (it names the launcher), committed; `marker` false leaves the marker out. */
function clone(text, marker) {
  const c = tmp('kitclone-'); if (marker !== false) put(c, 'workflow/hooks/flow-lib.js', '');
  put(c, 'scripts/guide.js', text || MENTION); git(c, 'init', '-q'); git(c, 'add', '-A'); git(c, 'commit', '-qm', 'kit');
  return c;
}
const ok = (r, why) => assert.equal(r.code, 0, why + '\n' + r.err);
const blocked = (r, why, re) => { assert.equal(r.code, 2, why + ': expected a block\n' + r.err); assert.match(r.err, re || /reaches the kit/, why + '\n' + r.err); };

test('a committed kit script in a kit clone outside the project runs, from the clone or by absolute path', () => {
  const home = tmp('home-'); const c = clone();
  ok(hbash(home, c, 'node scripts/guide.js'), 'regenerate, from the clone root');
  ok(hbash(home, c, 'node scripts/guide.js --check'), 'with a listed argument');
  ok(hbash(home, home, 'node ' + c + '/scripts/guide.js --check'), 'by absolute path');
});

test('a kit clone script changed since HEAD is blocked with the way on: commit it, then run it again', () => {
  const home = tmp('home-'); const c = clone(); fs.appendFileSync(c + '/scripts/guide.js', "// widgets\n");
  blocked(hbash(home, c, 'node scripts/guide.js'), 'changed, not committed', /once committed/);
  git(c, 'commit', '-qam', 'widgets');
  ok(hbash(home, c, 'node scripts/guide.js'), 'the same change, committed');
});

test('outside the kit\'s rules a clone script stays blocked: no marker, an unlisted argument, a feed, another path', () => {
  const home = tmp('home-');
  blocked(hbash(home, clone(MENTION, false), 'node scripts/guide.js'), 'no kit marker: not a kit clone');
  const c = clone();
  blocked(hbash(home, c, 'node scripts/guide.js --write ' + home), 'an argument off its list');
  put(c, 'tools/guide.js', MENTION); git(c, 'add', '-A'); git(c, 'commit', '-qm', 'tools');
  blocked(hbash(home, c, 'node tools/guide.js'), 'same name, another folder');
  blocked(hbash(home, clone(MENTION + FEED), 'node scripts/guide.js'), 'committed, but feeds a hook a prompt');
});

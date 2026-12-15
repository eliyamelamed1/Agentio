'use strict';
// The guard's side of the loose way (flow-loose.js): what flow-guard.js lets through past a rule, and the records it keeps for that.
// A PreToolUse rule saves its record only once no other rule blocked the call: the records wait here (later), and the launcher saves
// them in its commit (guards/rules/flow-guard.js); the guard run alone saves them at once (flow-guard.js run).
//  - ownTest: the agent fixes its own locked test with the Write or Edit tool. The system keeps the locked text in the state home,
//    records the change as an unlock ({ loose: true }: the result page shows its old and new lines) and as "test-changed", and the seal
//    takes the new text (flow-seal.js fixed). A fix with fewer test(/it( or assert/expect calls than the text it replaces (counted on code
//    without comments and strings, flow-unlock.js counts), or with more skips (guards/rules/no-skip-tests.js count), is not applied: it is
//    blocked and parked for the end (flow-park.js keep).
//  - file, folder, blind: after the plan approval, in tests, build, verify, simplify and review, a file outside the task or the
//    plan, a test setting (flow-extra.js refused list: "test-setting"), code before its test, a write to a folder and a command the guard
//    cannot read run and are recorded. What such a command changed is named after it runs: flow-seal.js keeps the tree as it was
//    (blindStart) and its next check names the changed files (blindSeen). A file changed outside the task is taken into the scope seal
//    and recorded (outsideSeen): no "scope ok". Never let through (the safety list): .git/, .claude/, the user's config, the
//    installer, CI and git hooks, .env files, a folder write that reaches a locked test, and an unreadable command that could carry
//    one of the list (unsafe: the command itself a variable, eval, sh -c "$X", a shell fed by a pipe, a line that names the list, also
//    in pieces: with git push, a bypassed git hook, a delete of a root or of the project, a locked test by its file name). The live kit, the records, transcripts and hooks run by hand are blocked before (flow-guard pass 1).
//  - late: after the review, in retro and explain, a file the plan names stays open; each change is recorded ("after-review") and
//    voids "verified", so the full run repeats (flow-loose-review.js).
// The strict way gets null from every check here, and the guard blocks as before.
const fs = require('fs'); const path = require('path');
const L =require('./flow-lib'); const LO = require('./flow-loose');

const pending = [];
/** A record to save once the call goes through: fn(state) changes the project's fresh state in place. */
const later = (dir, fn) => pending.push({ dir, fn });
/** The records this call made, taken out (the guard returns them; a blocked call drops them). */
const take = () => pending.splice(0);
/** Saves records taken with take(): each into its project's state as it is now. */
function commit(list) {
  for (const p of list || []) { const st = L.readState(p.dir); if (!st || st.corrupt || !L.isOn(st)) continue; p.fn(st); L.writeState(p.dir, st); }
}
const same = (a, b) => L.lower(a) === L.lower(b);
const WHY = 'my own fix in the loose way (no second agent signed it): the system kept the old and new lines';
/** The text a Write, Edit or MultiEdit leaves in a file that holds `was`, or null when an edit does not apply. */
function after(tool, ti, was) {
  if (tool === 'Write') return typeof (ti || {}).content === 'string' ? ti.content : null;
  const IND = L.guard('independence'); let text = was;
  for (const e of tool === 'Edit' ? [ti] : Array.isArray((ti || {}).edits) ? ti.edits : [null]) { text = IND.applyEdit(text, e); if (text === null) break; }
  return text;
}
const ownWay = (state) => LO.loose() && !!(state.approvals && state.approvals.plan) && !require('./flow-replan').waiting(state);
/** May the agent write this fix of its own locked test (task `owner`)? null: the strict way (blocked as before); true: through, its
 *  record waits for the commit; a text: blocked with that reason (a shell write, or fewer tests or checks: then parked for the end). */
function ownTest(dir, state, rel, owner, tool, ti, abs, who) {
  if (!ownWay(state)) return null;
  if (!['Write', 'Edit', 'MultiEdit'].includes(tool)) return rel + ' is locked (it ran red for ' + owner.id + '). In the loose way you fix your own test with the Write or Edit tool, and the system records its old and new lines; a shell write\'s text cannot be read before it runs.';
  let was = ''; try { was = fs.readFileSync(abs, 'utf8'); } catch (e) { /* a deleted test is written again */ }
  const text = after(tool, ti, was);
  if (text === null) return 'this edit does not apply to ' + rel + ' as it is now: read the file again, then write the fix.';
  if (text === was) return true;
  const U = require('./flow-unlock'); const [a, b] = [U.counts(was, rel), U.counts(text, rel)];
  const S = require('./flow-seal'); const sealed = ((L.readJson(S.sealPath(dir), {}) || {}).tests || {})[owner.id] || {};
  const key = Object.keys(sealed).find((f) => same(f, rel)) || rel;
  // A skip (test.skip, { skip: ... }, t.skip(), pytest.skip ...: the no-skip-tests rule's count, on the whole old and new text) is refused
  // the same way, even when that rule is off or the guard runs alone.
  const fewer = b[0] < a[0] || b[1] < a[1]; const sk = [was, text].map(L.guard('rules/no-skip-tests').count);
  if (fewer || sk[1] > sk[0]) {
    const nums = fewer ? a[0] + ' tests and ' + a[1] + ' checks before, ' + b[0] + ' and ' + b[1] + ' after' : sk[0] + ' skips before, ' + sk[1] + ' after';
    const what = (fewer ? 'allow fewer tests or checks in ' : 'allow a skipped test in ') + key; const st = L.readState(dir);
    if (st && !st.corrupt && require('./flow-park').keep(dir, st, what, 'my fix of this test of ' + owner.id + (fewer ? ' removes a test or a check (' : ' skips a test (') + nums + '); only you can allow that', owner.id)) {
      LO.loosened(dir, st, { kind: 'need', what, detail: 'a fix with ' + (fewer ? 'fewer tests or checks' : 'a skipped test') + ' was not applied; kept for the end' }); L.writeState(dir, st);
    }
    return rel + ': this fix ' + (fewer ? 'has fewer tests or checks than the text it replaces' : 'skips a test (skip, only, todo, fixme, xit, { skip: ... }, t.skip(), pytest skip or xfail)') + ' (' + nums + '), so it is not applied. The point is kept for the end: the user decides at the final approval (STATE status lists it). Fix the code, or fix the test without ' + (fewer ? 'removing a test or a check.' : 'skipping it.');
  }
  const sha = S.sha(Buffer.from(text, 'utf8'));
  later(dir, (st) => {
    const list = Array.isArray(st.unlocks) ? st.unlocks : []; let u = list.find((x) => x.loose && same(x.test, key));
    if (!u) {
      const wasSha = S.sha(Buffer.from(was, 'utf8')); const from = sealed[key] ? sealed[key].h : wasSha;
      try { const f = U.oldFile(from); if (!fs.existsSync(f) && wasSha === from) { fs.mkdirSync(L.stateHome(), { recursive: true }); fs.writeFileSync(f, was); } } catch (e) { /* the page then reads git */ }
      u = { test: key, task: owner.id, by: who || 'the main agent', at: null, sha, why: WHY, from, lines: null, loose: true }; st.unlocks = list.concat(u);
    }
    let old = was; try { const k = fs.readFileSync(U.oldFile(u.from), 'utf8'); if (S.sha(Buffer.from(k, 'utf8')) === u.from) old = k; } catch (e) { /* none kept */ }
    u.sha = sha; u.at = new Date().toISOString(); u.lines = require('./flow-supervisor').diffLines(old, text);
    const n = u.lines.minus.length + ' line' + (u.lines.minus.length === 1 ? '' : 's') + ' removed, ' + u.lines.plus.length + ' added';
    LO.loosened(dir, st, { kind: 'test-changed', what: key, detail: n + ' since it was locked (' + b[0] + ' tests and ' + b[1] + ' checks now, ' + a[0] + ' and ' + a[1] + ' before this fix)' });
    require('./flow-timeline').add(dir, { k: 'unlock', test: key, task: owner.id, loose: true });
  });
  return true;
}
const OPEN = ['tests', 'build', 'verify', 'simplify', 'review'];
const open = (state) => !!state && ownWay(state) && OPEN.includes(state.phase);
// The safety list by project path: never let through, never taken into the scope seal.
const KEEP = /^(\.git|\.claude)(\/|$)|(^|\/)agentio\.config\.json$|^install\.js$|(^|\/)(\.github|\.husky|\.circleci)(\/|$)|(^|\/)\.gitlab-ci\.yml$|(^|\/)\.env(?!\.(example|sample|template|dist)$)(\.[\w.-]+)?$/i;
const KEEP_AT = ['.git', '.claude', '.github', '.husky', '.circleci', '.gitlab-ci.yml', 'agentio.config.json', 'install.js'];
const setting = (dir, state, r) => { const w = require('./flow-extra').refusedWhy(dir, state, r, r); return w ? w.split(': ')[0] : null; };
/** A file past a task rule (kind outside-task or tests-first). null: the strict way or the safety list (blocked as before); true:
 *  through, its record waits for the commit. A file outside the task that checks the work is recorded as "test-setting". */
function file(dir, state, r, kind, detail) {
  if (!open(state) || !r || KEEP.test(r)) return null;
  const s = kind === 'outside-task' ? setting(dir, state, r) : null;
  later(dir, (st) => LO.loosened(dir, st, { kind: s ? 'test-setting' : kind, what: r, detail: detail + (s ? '; ' + s : '') }));
  return true;
}
/** After the review (retro, explain) a file the plan names stays open: through, recorded ("after-review": not reviewed), and
 *  "verified" voided, so the full run repeats (flow-loose-review.js). null: the strict way, research, a folder, or no file of the plan. */
function late(dir, state, r, it) {
  if (!ownWay(state) || state.type === 'research' || !['retro', 'explain'].includes(state.phase) || !r || !it || it.folder || it.glob || it.alt || KEEP.test(r) || !L.taskOf(state, r)) return null;
  later(dir, (st) => { LO.loosened(dir, st, { kind: 'after-review', what: r, detail: 'changed in ' + st.phase + ', after the last review: not reviewed; the full run repeats' }); st.verified = false; });
  return true;
}
/** A write to a folder the guard cannot name file by file (rm -r src/old, prettier --write .): through unless it reaches a locked
 *  test or the safety list; what it changed is named after it runs. */
function folder(dir, rdir, state, it, r, W) {
  if (!open(state) || KEEP.test(r || '')) return null;
  const pre = (g) => L.norm(g).replace(/^\.\//, '').split(/[*?{[]/)[0].replace(/\/+$/, '');
  if ((state.tasks || []).some((t) => t.locked && (t.tests || []).some((g) => W.reaches(it, rdir + '/' + pre(g))))) return null;
  if (KEEP_AT.some((x) => fs.existsSync(rdir + '/' + x) && W.reaches(it, rdir + '/' + x))) return null;
  track(dir, it.raw || r || '.', 'a folder write: the guard cannot name its files before it runs');
  return true;
}
// What an unreadable command may not carry in the loose way (the safety list), as far as a text check reads the line: each form of it
// (as typed, its string pieces joined, its quotes taken out) is checked. A disguise past these runs: a text check is no sandbox.
// [pattern, what, typed (the line as typed only), also (a pattern some form must match too)].
const CODE = /(\beval|(?<!\.)\bexec|execSync|execFileSync|execFile|spawnSync|\bspawn|\bsystem|\bpopen|Popen|check_output|check_call|subprocess\.\w+|\bFunction|runIn\w*Context)\s*\(\s*(?![rfbu]{0,2}['"`[])/i;
const DEL = /(?<!git\s+)\b(rm|rmSync|rmdir|rmdirSync|rmtree|rimraf(\.sync|Sync)?|removedirs|remove_tree|rm_rf|rmrf|Remove-Item|rd)\b/i;
const ROOT_AT = '(\\/\\*?|\\.\\.?(\\/\\.\\.)*\\/?|~[^\\s\'"`,)]*|[A-Za-z]:[\\\\/]*\\*?|\\$\\{?(HOME|PWD)\\}?\\/?\\*?)';
const RISKY = [
  [/(^|[^\w-])\.flow($|[^\w-])|explain\.html|VERIFY\.md|(^|[^\w.-])(state|plan|tasks)\.json\b/i, 'the hook-written .flow files'],
  [/\bclaude\b/i, 'Claude Code or its folder (.claude)'],
  [/flow-state|receipts|way\.json|push-ok|model-ok|rules-off|firings|homedir|expanduser|USERPROFILE|CLAUDE_CONFIG_DIR/i, 'the state home (receipts, way.json)'],
  [/\$\{?HOME\b|\bHOME\b|(^|[\s'"=(:,])~(\/|['"\s]|$)/, 'the home folder, where the state home is'],
  [/(?<![\w.$])push\b/i, 'git push', false, /\bgit\b/i],
  [/(^|[^\w-])flow-[\w-]+\.js|agentio-(user-hooks|packs)|independence\.js|launch\.js|(^|[^\w-])guards\/|hooksPath|settings(\.local)?\.json|install\.js/i, 'a hook or guard file'],
  [/(^|[^\w.-])\.git($|[^\w-])|\.github|\.husky|\.circleci|\.gitlab-ci|agentio\.config|(?<![\w$)\]])\.env\b/i, 'git\'s folder, CI, the config or an env file'],
  // -n also in a list (['commit','-n'] reads ,-n once the quotes are out); --no-verify as git abbreviates it (no-bypass.js NO_VERIFY).
  [new RegExp(L.guard('rules/no-bypass').NO_VERIFY + '(?![\\w-])|\\bHUSKY(_SKIP_HOOKS)?\\b|\\bSKIP_HOOKS?\\b|\\bcommit\\b[^;&|\\n]*?[\\s,]-[a-zA-Z]*n[a-zA-Z]*(?![\\w-])'), 'a bypassed git hook (--no-verify, commit -n, HUSKY=0, core.hooksPath)'],
  // The working folder by any of its names: cwd(), getcwd(), resolve(), curdir, $PWD, env.PWD, environ['PWD'], getenv('PWD').
  [new RegExp(DEL.source + '\\s*\\([^;\\n]{0,80}?([\'"`]' + ROOT_AT + '[\'"`]|([\\w$]+\\.)*(cwd|getcwd|home|resolve)\\s*\\(\\s*\\)|__dirname\\b|\\bcurdir\\b|\\$\\{?PWD\\b|env\\.PWD\\b|environ\\[\\s*[\'"]?PWD|getenv\\(\\s*[\'"]?PWD)', 'i'), 'a delete of a root or a folder above the project (/, .., ~, the project root)'],
  [new RegExp('(?<!git\\s+)\\b(rm|rmdir|Remove-Item|rd)([\\s,\'"]+-{1,2}[\\w-]+)*[\\s,\'"]+' + ROOT_AT + '(?=$|[\\s,\'"`;&|)\\]])', 'i'), 'a delete of a root or a folder above the project (/, .., ~, the project root)'],
  [/fromCharCode|\bchr\s*\(|base64|b64decode|atob\s*\(|\\x[0-9a-f]{2}|\\u\{?[0-9a-f]{4}|fromhex|\\[0-7]{3}|rot13|(?<!\.)\breverse\s*\(|\bjoin\s*\(\s*reversed\s*\(|\[\s*::\s*-1\s*\]/i, 'text built from codes or an encoding'],
  [/\.reverse\s*\(/, 'text built from codes or an encoding', false, /\.split\s*\(|\[\s*\.\.\.|Array\.from/],
  [CODE, 'code it reads from elsewhere, run as code', true],
  [/\.exec\s*\(\s*(?![rfbu]{0,2}['"`[])/, 'code it reads from elsewhere, run as code', true, /child_process/i],
];
const forms = (s) => [s, s.replace(/['"`]\s*[+.]?\s*['"`]/g, ''), s.replace(/['"`]\s*[+.,]?\s*['"`]/g, ''), s.replace(/['"`\\]/g, '')];
/** A delete in the line next to an absolute path that is the project root or a folder above it. */
function rootPath(flows, all) {
  if (!all.some((x) => DEL.test(x))) return false;
  const roots = flows.flatMap((f) => [f.dir, L.real(f.dir)]).map((d) => L.lower(L.norm(d)).replace(/\/+$/, ''));
  return all.some((x) => (x.match(/(?<![\w.~-])(\/|[A-Za-z]:[\\/])[^\s'"`,;&|()[\]{}]*/g) || []).some((p) => {
    const t = L.lower(path.posix.normalize(L.norm(p).replace(/\/\*$/, ''))).replace(/\/+$/, ''); return roots.some((r) => r === t || r.startsWith(t + '/'));
  }));
}
/** The locked tests of the open flows by file name: the plain names of their test lists and the files their seal keeps. */
function lockedNames(flows) {
  const S = require('./flow-seal');
  return flows.flatMap((f) => { const seal = (L.readJson(S.sealPath(f.dir), {}) || {}).tests || {};
    return ((f.state || {}).tasks || []).filter((t) => t.locked).flatMap((t) => (t.tests || []).filter((g) => !/[*?{[]/.test(g)).concat(Object.keys(seal[t.id] || {}))); })
    .map((p) => L.lower(L.norm(p).split('/').pop())).filter((n) => n.length > 2);
}
const SHELL_FED = /^(bash|sh|zsh|dash|ksh|fish|ash|mksh|csh|tcsh|yash|hush|pwsh|powershell|cmd|eval|su)(\.exe)? runs another program/i;
/** Why an unreadable command does not run in the loose way, or null. cwd: the folder it starts in. */
function unsafe(flows, it, cmd, cwd) {
  if (/^the command itself is a variable/.test(it.why || '')) return 'the command itself is a variable (eval "$C", sh -c "$X", $CMD): it could be any command, the safety list among them';
  if (SHELL_FED.test(it.why || '') && !/<<-?\s*(['"]\w+['"]|\\\w+)/.test(cmd)) return 'a shell reads its program from a pipe, which the guard cannot read (a heredoc with a quoted end word, <<\'EOF\', is read)';
  const home = L.real(L.home() + '/.claude');
  if (cwd && (L.rel(home, cwd) !== null || flows.some((f) => /^\.(flow|claude|git)(\/|$)/.test(L.rel(L.real(f.dir), cwd) || '')))) return 'it runs inside .flow, .claude or .git';
  const all = forms(cmd);
  for (const [re, what, typed, also] of RISKY) if ((typed ? [cmd] : all).some((x) => re.test(x)) && (!also || all.some((x) => also.test(x)))) return 'the line names ' + what + ', which only the hooks or the user may touch';
  if (rootPath(flows, all)) return 'the line names a delete of a root or a folder above the project (the project root\'s path), which only the user may do';
  const lk = lockedNames(flows).find((n) => all.some((x) => L.lower(x).includes(n)));
  if (lk) return 'the line names ' + lk + ', a locked test: fix your own test with the Write or Edit tool, where the system records its old and new lines';
  return null;
}
/** A command the guard cannot read (a variable, an inline script ...). null: the strict way (blocked as before); a text: blocked in the
 *  loose way (unsafe); true: through, when every open flow is past its plan approval in a phase where files change. */
function blind(flows, it, cmd, cwd) {
  if (!flows.length || flows.some((f) => f.corrupt || !open(f.state))) return null;
  const why = unsafe(flows, it, String(cmd || ''), cwd); if (why) return why;
  for (const f of flows) if (!pending.some((p) => p.dir === f.dir && p.cmd === cmd)) track(f.dir, String(cmd), it.why);
  return true;
}
const AFTER = 'what it changed is named after it runs';
function track(dir, cmd, why) {
  later(dir, (st) => { const e = LO.loosened(dir, st, { kind: 'unreadable', what: cmd, detail: why + '; ' + AFTER }); require('./flow-seal').blindStart(dir, e ? e.what : LO.cut(cmd)); });
  pending[pending.length - 1].cmd = cmd;
}
/** Adds to the passed state (the caller may save it) and to the state as saved now. */
function persist(dir, state, apply) {
  if (state) apply(state);
  const fresh = L.readState(dir); if (fresh && !fresh.corrupt && L.isOn(fresh)) { apply(fresh); L.writeState(dir, fresh); }
}
const few = (list) => (list.length ? list.slice(0, 5).join(', ') + (list.length > 5 ? ' and ' + (list.length - 5) + ' more' : '') : 'no file');
/** flow-seal.js check: what the commands tracked above changed ([{ what, changed }]), written into their records. */
function blindSeen(dir, state, done) {
  if (!done.length) return;
  persist(dir, state, (st) => { for (const b of done) {
    const rec = (st.loosened || []).filter((x) => x.kind === 'unreadable' && x.what === b.what && !x.seen).pop();
    if (rec) { rec.detail = LO.cut(String(rec.detail).replace(AFTER, 'it changed: ' + few(b.changed))); rec.seen = true; } else LO.loosened(dir, st, { kind: 'unreadable', what: b.what, detail: 'it changed: ' + few(b.changed) });
  } });
}
/** flow-seal.js check, the loose way: files changed outside the task. Those on the safety list stay a scope alarm (returned); the rest are
 *  recorded (once per file) and the caller takes them into the scope seal. */
function outsideSeen(dir, state, files) {
  if (!open(state)) return files;
  const keep = files.filter((f) => KEEP.test(f)); const ok = files.filter((f) => !KEEP.test(f));
  if (ok.length) persist(dir, state, (st) => { for (const f of ok) if (!(st.loosened || []).some((x) => (x.kind === 'outside-task' || x.kind === 'test-setting') && x.what === f)) { const s = setting(dir, st, f); LO.loosened(dir, st, { kind: s ? 'test-setting' : 'outside-task', what: f, detail: 'changed outside the task, seen after it ran (the scope seal)' + (s ? '; ' + s : '') }); } });
  return keep;
}
module.exports = { take, commit, ownTest, WHY, file, late, folder, blind, blindSeen, outsideSeen, open, persist };

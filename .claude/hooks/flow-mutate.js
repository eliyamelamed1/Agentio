#!/usr/bin/env node
'use strict';
// The planted bug: would the tests catch a wrong change? Flips the FIRST of === / !==, < / >=, && / ||, true / false found outside
// comments and strings in one changed source file (not a test), runs the project's testChanged command (else test), and puts the
// file back byte for byte (and its time), also when the run throws. Killed = the tests failed; survived = they still pass.
//   node flow-mutate.js --dir <project> <file>      (also: flow-state.js mutate <file>)
// One line out, the VERIFY.md style. Exit 0 killed, 1 survived, timed out or not proven, 2 refused. With a flow open, each run that
// flipped a file is also one timeline event { k: 'mutate', result, ms } (the record's value block counts them).
// Safe: the tests run once on the unchanged file first (red before = refused). While the flipped file is in place its original bytes
// wait in .flow/mutate-backup.json (created only if absent: the lock), so a run killed hard is put back by the next mutate or STATE
// command (recover); a backup of a live run = refused.
// Honest limits: one flip per run; JS/TS files only (// and /* */ comments, ' " ` strings); a regex literal is not skipped;
// < and >= are flipped only with a space on both sides (never a generic or a tag); a flip that breaks the build counts as killed.
const fs = require('fs'); const path = require('path');
const L = require('./flow-lib');

const PAIRS = [['===', '!=='], ['!==', '==='], ['>=', '<'], ['&&', '||'], ['||', '&&'], ['<', '>=']];
const WORDS = [['true', 'false'], ['false', 'true']];
const ID = /[\w$]/;
/** The first flip in the text: { text, at, line, from, to }, or null when there is nothing to flip. */
function flip(src) {
  const n = src.length;
  for (let i = 0; i < n; i++) {
    const c = src[i]; const nx = src[i + 1];
    if (c === '/' && nx === '/') { const j = src.indexOf('\n', i); if (j < 0) return null; i = j; continue; }
    if (c === '/' && nx === '*') { const j = src.indexOf('*/', i + 2); if (j < 0) return null; i = j + 1; continue; }
    if (c === '"' || c === "'" || c === '`') { let j = i + 1; while (j < n && src[j] !== c) { if (src[j] === '\\') j++; else if (c !== '`' && src[j] === '\n') break; j++; } i = j; continue; }
    const prev = src[i - 1] || '';
    for (const [from, to] of PAIRS) {
      if (!src.startsWith(from, i)) continue;
      const after = src[i + from.length] || '';
      if (from === '===' || from === '!==') { if (after === '=') continue; }
      else if ((from === '<' || from === '>=') && (!/\s/.test(prev) || !/\s/.test(after))) continue; // < and >= only as `a < b`: never Promise<void>, <div>, =>, <=, >>=
      return done(src, i, from, to);
    }
    if (ID.test(prev)) continue;
    for (const [from, to] of WORDS) if (src.startsWith(from, i) && !ID.test(src[i + from.length] || '')) return done(src, i, from, to);
  }
  return null;
}
const done = (src, at, from, to) => ({ text: src.slice(0, at) + to + src.slice(at + from.length), at, line: src.slice(0, at).split('\n').length, from, to });

const SRC = /\.[cm]?[jt]sx?$/; const SAFE = /^[\w.@+/-]+$/; const NOT_SOURCE = /^(\.flow|\.claude|\.git|node_modules)\//i;
// The kit's hook and guard sources: flipped only when the approved plan of the open flow names the file (never the live .claude/ copy).
const KIT_SRC = /^src\/(guards|workflow\/hooks)\//i;
const planNames = (dir, rel) => { const st = L.readState(dir); return L.isOn(st) && !!(st.approvals && st.approvals.plan) && !!L.taskOf(st, rel); };
const backupPath = (dir) => path.join(L.flowDir(dir), 'mutate-backup.json');
const LIVE_MS = 3 * 3600 * 1000; // a backup older than this is a dead run's even if its process id was reused
const alive = (rec) => { if (!(Date.now() - (Number(rec.at) || 0) < LIVE_MS)) return false; try { process.kill(rec.pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
/** Why dir/file may not be flipped (or written back), or null: inside the project, a plain name, project source, no test, no link out. */
function refusal(dir, file, back) {
  const abs = path.resolve(dir, String(file || '')); const rel = L.norm(path.relative(dir, abs));
  if (!file || rel === '' || rel.startsWith('../') || rel === '..' || path.isAbsolute(rel)) return (file || '(no file)') + ' is outside the project. Give a changed source file of the project.';
  let real; try { real = L.norm(path.relative(fs.realpathSync(dir), fs.realpathSync(abs))); } catch (e) { return rel + ' cannot be read (' + e.code + ').'; }
  if (real.startsWith('../') || path.isAbsolute(real)) return rel + ' links outside the project.';
  if (!SAFE.test(rel)) return rel + ': only letters, digits and . _ - @ + / in the file name.';
  if (L.isTestFile(rel)) return rel + ' is a test file. Give the source file the tests should guard.';
  if (NOT_SOURCE.test(rel) || !SRC.test(rel)) return rel + ' is not project source code (JS or TS only; never .flow, .claude, .git or the kit itself).';
  // A backup (back) is put back whatever the plan says now: a flipped kit source is never left behind.
  if (KIT_SRC.test(rel) && !back && !planNames(dir, rel)) return rel + ' is a kit source (src/guards/, src/workflow/hooks/): it is flipped only when the approved plan of the open flow names it; the live .claude/ copy never.';
  return null;
}
/** Puts back the file a mutate run left flipped (killed hard). A line when it did, '' when nothing waited, null when that run is live.
 *  The backup is checked like a mutate request (the guard also keeps agents from writing it): it can only put back project source. */
function recover(dir) {
  const b = backupPath(dir); if (!fs.existsSync(b)) return '';
  let rec = null; try { rec = JSON.parse(fs.readFileSync(b, 'utf8')); } catch (e) { /* unreadable: dropped below */ }
  if (rec && rec.pid && rec.pid !== process.pid && alive(rec)) return null;
  const bad = !rec || typeof rec.bytes !== 'string' ? 'it cannot be read' : refusal(dir, rec.file, true);
  if (bad) { fs.unlinkSync(b); return 'mutate: dropped a broken backup (' + bad + '). If a run was killed, check its file with git diff.'; }
  const abs = path.resolve(dir, rec.file); fs.writeFileSync(abs, Buffer.from(rec.bytes, 'base64'));
  try { fs.utimesSync(abs, rec.atime / 1000, rec.mtime / 1000); } catch (e) { /* the bytes are back; the time is a courtesy */ }
  fs.unlinkSync(b); return 'mutate: put ' + rec.file + ' back from an interrupted run.';
}
/** Plants the flip in dir/file, runs the tests, restores the file. Returns { result: killed | survived | timeout | unproven | none | refused, line, code }. */
function mutate(dir, file, opts) {
  const run = (opts && opts.run) || L.run;
  const say = (result, code, text) => ({ result, code, line: 'mutate: ' + text });
  const busy = () => say('refused', 2, 'another mutate run is going in this project. Wait for it.');
  if (recover(dir) === null) return busy();
  const no = refusal(dir, file); if (no) return say('refused', 2, no);
  const abs = path.resolve(dir, String(file)); const rel = L.norm(path.relative(dir, abs));
  const fl = L.readState(dir); if (fl && fl.active && ['questions', 'plan', 'reproduce'].includes(fl.phase)) return say('refused', 2, 'the flow is in ' + fl.phase + ': project files are locked until the plan is approved.');
  const orig = fs.readFileSync(abs); const f = flip(orig.toString('utf8'));
  if (!f) return say('none', 2, rel + ': nothing to flip (no === !== && || true false, or < >= with spaces around, outside comments and strings).');
  const cfg = L.readConfig(dir); const own = require('./flow-own').plan(dir, cfg, fl); // flow.localTests "own": the open flow's own tests
  if (own && own.none) return say('refused', 2, own.line + ', so no test here could catch a planted bug.');
  const base = own && own.cmd ? own.cmd : cfg.testChanged || cfg.test;
  if (!base) return say('refused', 2, 'no test command. Set commands.test (or testChanged) in agentio.config.json.');
  const cmd = base.includes('{files}') ? base.replace('{files}', () => '"' + rel + '"') : base;
  const t0 = Date.now(); const before = run(cmd, dir, cfg.timeoutSec); // a failure proves something only if the unchanged file passes
  if (!before.ok) return say('refused', 2, 'the tests are not green on the unchanged file (' + (before.timedOut ? 'timed out' : 'exit ' + before.code) + '), so a failure would prove nothing · `' + cmd + '`');
  const st = fs.statSync(abs); fs.mkdirSync(L.flowDir(dir), { recursive: true });
  try { fs.writeFileSync(backupPath(dir), JSON.stringify({ pid: process.pid, at: Date.now(), file: rel, bytes: orig.toString('base64'), atime: st.atimeMs, mtime: st.mtimeMs }), { flag: 'wx' }); }
  catch (e) { return busy(); }
  let r;
  try { fs.writeFileSync(abs, f.text); r = run(cmd, dir, cfg.timeoutSec); }
  finally { recover(dir); }
  const where = rel + ':' + f.line + ' `' + f.from + '` → `' + f.to + '`: ';
  // Each run's result goes on the open flow's timeline (flow-timeline.js): the record counts the planted bugs caught and missed.
  const out = r.timedOut ? say('timeout', 1, where + 'timed out (not proven either way) · `' + cmd + '`')
    : r.code === null || r.code === undefined ? say('unproven', 1, where + 'the run stopped with no exit code (not proven either way) · `' + cmd + '`')
      : !r.ok ? say('killed', 0, where + 'killed (the tests failed) · `' + cmd + '`')
        : say('survived', 1, where + 'survived (the tests still pass: no test catches this change) · `' + cmd + '`');
  if (L.isOn(fl)) require('./flow-timeline').add(dir, { k: 'mutate', result: out.result, ms: Date.now() - t0 });
  return out;
}
module.exports = { flip, mutate, recover };

if (require.main === module) {
  const args = process.argv.slice(2); const di = args.indexOf('--dir');
  const dir = (di >= 0 ? args[di + 1] : process.env.CLAUDE_PROJECT_DIR || process.cwd()) || process.cwd();
  const file = args.find((a, i) => di < 0 || (i !== di && i !== di + 1));
  try { const r = mutate(dir, file); process.stdout.write(r.line + '\n'); process.exit(r.code); }
  catch (e) { process.stderr.write('mutate: the test run failed to start (' + String(e.message || e).split('\n')[0] + '). The file was put back.\n'); process.exit(2); }
}

'use strict';
// How flow-walk reads the spelling of a path a command writes: Git Bash's /c/... and //?/ forms and 8.3 short names on Windows, and
// links made earlier on the same command line (ln -s target link). Each one could name a protected folder by another name.
const fs = require('fs'); const path = require('path');
const L = require('./flow-lib'); const { longName } = require('./flow-shell');
const win = () => process.platform === 'win32';
const isAbs = (p) => /^([A-Za-z]:)?\//.test(p);
const base = (w) => String(w || '').replace(/^.*[\\/]/, '');
/** A Windows path as Git Bash writes it, in the form Windows reads: /c/dir/x is C:/dir/x (path.win32 would read it as \c\dir\x on
 *  the current drive), and the //?/ and //./ prefixes go. Only on Windows: elsewhere /c/x is a real folder named c. */
const winPath = (p) => String(p).replace(/^\/\/[?.]\/(?=[A-Za-z]:)/, '').replace(/^\/([A-Za-z])(?=\/|$)/, (m, d) => d.toUpperCase() + ':').replace(/^([A-Za-z]:)$/, '$1/');
// A Windows 8.3 short name (FLOW-S~1 is flow-state, CLAUDE~1 is .claude): up to six characters, ~ and a number, an optional extension.
const SHORT = /^[^~/*?[\]]{1,6}~\d+(\.[^.~/]{0,3})?$/;
/** The short name as a glob that matches every long name it can stand for: its characters in order, anything between them
 *  (Windows drops dots and spaces and cuts the rest), case ignored on Windows. */
const shortGlob = (s) => '*' + s.replace(/~\d+(\.[^.]*)?$/, '').split('').map((c) => (/[A-Za-z0-9_-]/.test(c) ? c : '?')).join('*') + '*';
/** Through the links this command line made, then the real path again. Bounded: a loop of links stops. */
function follow(abs, made) {
  for (let n = 0; n < 8; n++) {
    const l = made.find((x) => L.rel(x.from, abs) !== null); if (!l) break;
    abs = L.real(L.clean(l.to + abs.slice(l.from.length)));
  }
  return abs;
}
/** On Windows, the 8.3 short names the command wrote (not those of the folder it runs in): one that exists is read back as its long
 *  path (realpath.native); one that does not is a glob over the names it can stand for, so a protected folder it may name still blocks. */
function longNames(raw, p, cwd) {
  const typed = L.norm(raw).split('/').filter((s) => SHORT.test(s));
  if (!win() || !typed.length) return { p };
  const segs = p.split('/'); let short = null;
  const native = (q) => { try { return L.norm(fs.realpathSync.native(path.resolve(cwd || '/', q))); } catch (e) { return null; } };
  for (let i = 0; i < segs.length; i++) {
    if (!typed.includes(segs[i])) continue;
    const pre = segs.slice(0, i + 1).join('/') || '/'; const long = native(pre);
    if (long && !SHORT.test(path.basename(long))) {
      const up = native(segs.slice(0, i).join('/') || (isAbs(p) ? '/' : '.'));
      // The entry's own long name under the same folder; a link (its target elsewhere) is replaced by where it leads.
      if (up && L.lower(L.norm(path.dirname(long))) === L.lower(up)) segs[i] = path.basename(long); else { segs.splice(0, i + 1, long); i = 0; }
      continue;
    }
    short = short || segs[i]; segs[i] = shortGlob(segs[i]);
  }
  return { p: segs.join('/'), short };
}
// The long options of cp, mv, install and ln (GNU): a prefix of one (--li, --sym) is that option; any other --x cannot be read.
const LONGS = {
  cp: ['archive', 'attributes-only', 'backup', 'copy-contents', 'debug', 'dereference', 'force', 'interactive', 'link', 'no-dereference', 'no-clobber', 'preserve', 'no-preserve',
    'parents', 'recursive', 'reflink', 'remove-destination', 'sparse', 'strip-trailing-slashes', 'suffix', 'symbolic-link', 'target-directory', 'no-target-directory', 'update',
    'verbose', 'one-file-system', 'context', 'keep-directory-symlink', 'help', 'version'],
  mv: ['backup', 'debug', 'exchange', 'force', 'interactive', 'no-clobber', 'no-copy', 'strip-trailing-slashes', 'suffix', 'target-directory', 'no-target-directory', 'update',
    'verbose', 'context', 'help', 'version'],
  install: ['backup', 'compare', 'debug', 'directory', 'group', 'mode', 'owner', 'preserve-timestamps', 'strip', 'strip-program', 'suffix', 'target-directory',
    'no-target-directory', 'verbose', 'preserve-context', 'context', 'help', 'version'],
  ln: ['backup', 'directory', 'force', 'interactive', 'logical', 'no-dereference', 'physical', 'relative', 'symbolic', 'suffix', 'target-directory', 'no-target-directory', 'verbose', 'help', 'version'],
};
/** cp/mv/install/ln words with each long option written in full: { words } or { unsure }. Other commands come back as they are. */
function longOpts(verb, words) {
  const names = LONGS[String(verb).toLowerCase()]; if (!names) return { words };
  const out = [words[0]];
  for (let i = 1; i < words.length; i++) {
    const a = words[i]; if (a === '--') { out.push(...words.slice(i)); break; }
    const m = /^--([^=]+)(=.*)?$/s.exec(a); if (!m) { out.push(a); continue; }
    const name = longName(m[1], names); if (!name) return { unsure: verb + ' with an option it does not know (' + a + ')' };
    out.push('--' + name + (m[2] || ''));
  }
  return { words: out };
}
// cp flags that make links instead of copies: -l / --link (hard), -s / --symbolic-link (symbolic), alone or in a cluster (-rs, -lf).
const CP_LINK = /^(--link|--symbolic-link|-[a-zA-Z]*[ls][a-zA-Z]*)$/;
/** Does this command make links (ln, link, cp -l / -s)? */
const makesLinks = (verb, args) => /^(ln|link)$/i.test(verb) || (/^cp$/i.test(verb) && args.some((a) => CP_LINK.test(a) && !/^--(?!link$|symbolic-link$)/.test(a)));
/** ln target link, ln t1 t2 dir/, ln -t dir t, link a b, cp -l / cp -s: records each link made (from: the link, to: what it leads to) for
 *  the rest of the line. A symbolic link's relative target counts from the link's folder; a hard link's from the folder it runs in.
 *  A hard link is a second name for the same file: writing through it later (in this call or the next) writes the file, so its
 *  target counts as written now. Returns those writes and unsure items. */
function linksOf(args, here, R, links, verb) {
  let dirOpt = null; let noDir = false; const ps = []; let sym = false; let after = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (after || !/^-./.test(a)) { ps.push(a); continue; }
    if (a === '--') { after = true; continue; }
    if (a === '--target-directory') { dirOpt = args[++i]; continue; }
    if (/^--target-directory=/.test(a)) { dirOpt = a.slice(a.indexOf('=') + 1); continue; }
    if (a === '--suffix') { i++; continue; }
    if (/^--(symbolic|symbolic-link)$/.test(a)) sym = true;
    if (a === '--no-target-directory') noDir = true;
    if (/^--/.test(a)) continue;
    // A short cluster (-sfT, -sft dir, -tdir): t takes the rest or the next word, S (suffix) the same; the letters before them are flags.
    for (let j = 1; j < a.length; j++) {
      if (a[j] === 's') sym = true; if (a[j] === 'T') noDir = true;
      if (a[j] === 't' || a[j] === 'S') { const v = j < a.length - 1 ? a.slice(j + 1) : args[++i]; if (a[j] === 't') dirOpt = v; break; }
    }
  }
  if (here === null) return ps.length ? [{ kind: 'unsure', why: 'a link made where the folder is not known' }] : [];
  let pairs;
  const into = (dir) => ps.map((src) => [src, L.norm(dir).replace(/\/+$/, '') + '/' + base(L.norm(src).replace(/\/+$/, ''))]);
  if (dirOpt !== null) pairs = into(dirOpt);
  else if (ps.length === 1) pairs = [[ps[0], base(L.norm(ps[0]).replace(/\/+$/, ''))]];
  else if (ps.length >= 2) {
    const dest = ps[ps.length - 1]; const destDir = R.dir(dest, here); let isDir = false; try { isDir = !!destDir && fs.statSync(destDir).isDirectory(); } catch (e) { /* new */ }
    pairs = !noDir && (isDir || /[\\/]$/.test(dest)) ? into(dest).slice(0, -1) : [[ps[0], dest]];
  } else pairs = [];
  const out = [];
  for (const [src, link] of pairs) {
    const from = R.dir(link, here);
    const to = from === null ? null : R.dir(src, sym ? L.norm(path.dirname(from)) : here); // an absolute src ignores the folder
    if (from === null || to === null) { out.push({ kind: 'unsure', why: 'a link whose ends cannot be read (' + src + ' -> ' + link + ')' }); continue; }
    if (from !== to) links.push({ from, to });
    if (!sym) out.push(...R.target(src, here).map((t) => Object.assign(t, { hardLink: true })));
  }
  return out;
}
module.exports = { winPath, shortGlob, longNames, follow, linksOf, makesLinks, longOpts };

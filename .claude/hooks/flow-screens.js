'use strict';
// UI work is seen on a desktop AND a phone before it passes (guides/design-workflow, docs/decisions/0019). A code flow whose tasks
// changed a UI file (a component, a style or a page: .tsx .jsx .vue .svelte .astro .css .scss .sass .less .html, test files aside) cannot
// leave verify, simplify or review until .flow/screens.json names two real screenshots: { "desktop": "<file>", "phone": "<file>" }.
// Each must be a PNG or JPEG (read from its header, not its name) of at least MIN_BYTES, the desktop at least DESKTOP_MIN pixels wide
// and wider than the phone, and both written after the last UI edit. Honest limit: a file's time can be set by hand (touch), and an
// old screenshot of the same size passes; the check proves a picture was taken after the change, not what it shows.
const fs = require('fs'); const path = require('path');
const UI = /\.(tsx|jsx|vue|svelte|astro|css|scss|sass|less|html?)$/i;
const MIN_BYTES = 1024; const DESKTOP_MIN = 1000;
const RECORD = '.flow/screens.json';
/** { w, h } of a PNG or JPEG file, or null when it is neither. */
function size(file) {
  let b; try { b = fs.readFileSync(file); } catch (e) { return null; }
  if (b.length >= 24 && b.readUInt32BE(0) === 0x89504e47 && b.toString('latin1', 12, 16) === 'IHDR') return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), bytes: b.length };
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    for (let i = 2; i + 9 < b.length;) {
      if (b[i] !== 0xff) return null;
      const m = b[i + 1]; const len = b.readUInt16BE(i + 2);
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5), bytes: b.length };
      i += 2 + len;
    }
  }
  return null;
}
/** The UI files the flow's tasks reach that exist now (globs walked once), newest first: [{ rel, t }]. */
function uiFiles(L, dir, state) {
  const globs = []; const plain = [];
  for (const t of state.tasks || []) for (const f of t.files || []) if (!L.isTestFile(f)) (/[*?[]/.test(f) ? globs : plain).push(L.norm(f).replace(/^\.\//, ''));
  const all = plain.concat(globs.length ? L.walkFiles(dir, '', []).filter((r) => L.matchAny(globs, r)) : []);
  const out = [];
  for (const rel of Array.from(new Set(all))) {
    if (!UI.test(rel) || L.isTestFile(rel)) continue;
    try { out.push({ rel, t: fs.statSync(dir + '/' + rel).mtimeMs }); } catch (e) { /* listed, never written: nothing to see */ }
  }
  return out.sort((a, b) => b.t - a.t);
}
/** Why the flow may not leave its phase for want of screenshots, or null. */
function why(L, dir, state) {
  if (!state || state.type === 'research') return null;
  const ui = uiFiles(L, dir, state); if (!ui.length) return null;
  const last = ui[0]; const names = ui.slice(0, 3).map((x) => x.rel).join(', ') + (ui.length > 3 ? ' +' + (ui.length - 3) : '');
  const how = 'Take a desktop and a phone screenshot of the changed screen after the last UI edit and name them in ' + RECORD + ': { "desktop": "<png or jpg>", "phone": "<png or jpg>" } (paths from the project root).';
  const rec = L.readJson(dir + '/' + RECORD, null);
  if (!rec || typeof rec !== 'object') return 'this flow changed UI files (' + names + '), and ' + RECORD + ' does not name a desktop and a phone screenshot. ' + how;
  const shot = {};
  for (const k of ['desktop', 'phone']) {
    if (typeof rec[k] !== 'string' || !rec[k].trim()) return RECORD + ' has no "' + k + '" screenshot. ' + how;
    const abs = path.resolve(dir, rec[k]);
    if (!fs.existsSync(abs)) return 'the ' + k + ' screenshot ' + rec[k] + ' does not exist. ' + how;
    const s = size(abs); if (!s) return 'the ' + k + ' screenshot ' + rec[k] + ' is not a PNG or JPEG image (read from its header). ' + how;
    if (s.bytes < MIN_BYTES) return 'the ' + k + ' screenshot ' + rec[k] + ' is too small to be a screenshot (' + s.bytes + ' bytes). ' + how;
    if (fs.statSync(abs).mtimeMs <= last.t) return 'the ' + k + ' screenshot ' + rec[k] + ' was taken before the last UI edit (' + last.rel + '). ' + how;
    shot[k] = s;
  }
  if (shot.desktop.w < DESKTOP_MIN) return 'the desktop screenshot is ' + shot.desktop.w + ' pixels wide: a desktop view is at least ' + DESKTOP_MIN + '. ' + how;
  if (shot.phone.w >= shot.desktop.w) return 'the phone screenshot (' + shot.phone.w + ' px) must be narrower than the desktop one (' + shot.desktop.w + ' px). ' + how;
  return null;
}
module.exports = { why, size, uiFiles, RECORD, UI };

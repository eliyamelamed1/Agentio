'use strict';
// UI work is seen on a desktop AND a phone before it passes (guides/design-workflow, docs/decisions/0019). A code flow whose tasks
// changed a UI file (a component, a style or a page: .tsx .jsx .vue .svelte .astro .css .scss .sass .less .html, test files aside) cannot
// leave verify, simplify or review until .flow/screens.json names two real screenshots: { "desktop": "<file>", "phone": "<file>" }.
// Each must be a file inside the project that decodes as an image (not read from its name): a PNG whose chunks all carry valid CRCs,
// IHDR first, at least one IDAT that inflates to the full pixel data, then IEND; or a JPEG from SOI to EOI with a frame header (SOF).
// The desktop is at least MIN_BYTES.desktop and DESKTOP_MIN pixels wide, the phone narrower; both written after the last UI edit.
// Honest limits: a file's time can be set by hand (touch), and an agent could render a fake screenshot of the right shape; the check
// proves a real picture of the right size was written after the change, not that it shows the changed screen.
const fs = require('fs'); const path = require('path'); const zlib = require('zlib');
const TABLE = (() => { const t = new Int32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c; } return t; })();
const crc32 = (b) => { let c = -1; for (let i = 0; i < b.length; i++) c = TABLE[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ -1) >>> 0; };
const CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
/** { w, h } of a PNG that decodes: every chunk's CRC, IHDR first, IDAT inflating to the whole image (or an interlaced one inflating), IEND last. */
function pngSize(b) {
  if (b.length < 45 || b.readUInt32BE(0) !== 0x89504e47 || b.readUInt32BE(4) !== 0x0d0a1a0a) return null;
  let i = 8; let ihdr = null; const idat = []; let end = false;
  while (i + 12 <= b.length) {
    const len = b.readUInt32BE(i); const type = b.toString('latin1', i + 4, i + 8); if (i + 12 + len > b.length) return null;
    if (crc32(b.subarray(i + 4, i + 8 + len)) !== b.readUInt32BE(i + 8 + len)) return null;
    if (!ihdr && type !== 'IHDR') return null;
    if (type === 'IHDR') ihdr = b.subarray(i + 8, i + 8 + len); else if (type === 'IDAT') idat.push(b.subarray(i + 8, i + 8 + len)); else if (type === 'IEND') { end = true; break; }
    i += 12 + len;
  }
  if (!ihdr || ihdr.length !== 13 || !idat.length || !end) return null;
  const w = ihdr.readUInt32BE(0); const h = ihdr.readUInt32BE(4); const ch = CHANNELS[ihdr[9]]; if (!w || !h || !ch) return null;
  let raw; try { raw = zlib.inflateSync(Buffer.concat(idat)); } catch (e) { return null; }
  if (ihdr[12] === 0 && raw.length !== h * (1 + Math.ceil((w * ch * ihdr[8]) / 8))) return null;
  return { w, h };
}
/** { w, h } of a JPEG from SOI to EOI with a frame header before its scan. */
function jpgSize(b) {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8 || b[b.length - 2] !== 0xff || b[b.length - 1] !== 0xd9) return null;
  for (let i = 2; i + 4 <= b.length;) {
    if (b[i] !== 0xff) return null;
    const m = b[i + 1]; if (m === 0xda || m === 0xd9) return null; // a scan (or the end) before any frame header
    const len = b.readUInt16BE(i + 2); if (len < 2 || i + 2 + len > b.length) return null;
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) { const h = b.readUInt16BE(i + 5); const w = b.readUInt16BE(i + 7); return w && h ? { w, h } : null; }
    i += 2 + len;
  }
  return null;
}
const UI = /\.(tsx|jsx|vue|svelte|astro|css|scss|sass|less|html?)$/i;
const MIN_BYTES = { desktop: 10 * 1024, phone: 5 * 1024 }; const DESKTOP_MIN = 1000;
const RECORD = '.flow/screens.json';
/** { w, h, bytes } of a PNG or JPEG file that decodes, or null. */
function size(file) {
  let b; try { b = fs.readFileSync(file); } catch (e) { return null; }
  const s = pngSize(b) || jpgSize(b); return s ? Object.assign(s, { bytes: b.length }) : null;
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
    const abs = path.resolve(dir, rec[k]); const inside = L.rel(L.real(dir), L.real(abs)); // both real: a project reached through a link
    if (inside === null || inside === '' || inside.startsWith('..')) return 'the ' + k + ' screenshot ' + rec[k] + ' is outside the project: keep it under .flow/screens/. ' + how;
    if (!fs.existsSync(abs)) return 'the ' + k + ' screenshot ' + rec[k] + ' does not exist. ' + how;
    const s = size(abs); if (!s) return 'the ' + k + ' screenshot ' + rec[k] + ' is not a decodable PNG or JPEG image. ' + how;
    if (s.bytes < MIN_BYTES[k]) return 'the ' + k + ' screenshot ' + rec[k] + ' is too small to be a screenshot (' + s.bytes + ' bytes). ' + how;
    if (fs.statSync(abs).mtimeMs <= last.t) return 'the ' + k + ' screenshot ' + rec[k] + ' was taken before the last UI edit (' + last.rel + '). ' + how;
    shot[k] = s;
  }
  if (shot.desktop.w < DESKTOP_MIN) return 'the desktop screenshot is ' + shot.desktop.w + ' pixels wide: a desktop view is at least ' + DESKTOP_MIN + '. ' + how;
  if (shot.phone.w >= shot.desktop.w) return 'the phone screenshot (' + shot.phone.w + ' px) must be narrower than the desktop one (' + shot.desktop.w + ' px). ' + how;
  return null;
}
module.exports = { why, size, crc32, uiFiles, RECORD, UI };

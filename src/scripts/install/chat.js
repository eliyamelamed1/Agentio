'use strict';
// The chat pack for Claude app conversations (no hooks there): flow-chat.skill, a ZIP with one top folder, written by hand (store or
// deflate, no dependency), and the project rules template.
const fs = require('fs'); const path = require('path'); const zlib = require('zlib');
const { ROOT, KIT, fwd, die } = require('./util');

const CRC_TABLE = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t.push(c >>> 0); } return t; })();
function crc32(buf) { let c = 0xffffffff; for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
/** entries: [{ name (forward slashes), data (Buffer) }] -> ZIP Buffer. Fixed time stamp so the same input gives the same bytes. */
function zip(entries) {
  const DOS_TIME = 0, DOS_DATE = (0 << 9) | (1 << 5) | 1; // 1980-01-01
  const parts = []; const central = []; let offset = 0;
  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, 'utf8'); const packed = zlib.deflateRawSync(data); const useDeflate = packed.length < data.length;
    const body = useDeflate ? packed : data; const crc = crc32(data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(useDeflate ? 8 : 0, 8);
    lh.writeUInt16LE(DOS_TIME, 10); lh.writeUInt16LE(DOS_DATE, 12); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(body.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(nameBuf.length, 26); lh.writeUInt16LE(0, 28);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(useDeflate ? 8 : 0, 10);
    ch.writeUInt16LE(DOS_TIME, 12); ch.writeUInt16LE(DOS_DATE, 14); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(body.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(nameBuf.length, 28); ch.writeUInt32LE(offset, 42);
    parts.push(lh, nameBuf, body); central.push(ch, nameBuf);
    offset += 30 + nameBuf.length + body.length;
  }
  const cd = Buffer.concat(central); const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat(parts.concat([cd, end]));
}
function listFiles(dir, prefix, acc) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    if (e.isDirectory()) listFiles(path.join(dir, e.name), prefix + e.name + '/', acc); else acc.push({ name: prefix + e.name, data: fs.readFileSync(path.join(dir, e.name)) });
  }
  return acc;
}
const CHAT_SHARED = ['build-page.js']; // plus every file of parts/ (the pages' code, look and font), taken whole below
function buildChat(out, usage) {
  if (!out) die('Give the folder to write the chat pack to.\n\n' + usage);
  const dir = path.resolve(out); fs.mkdirSync(dir, { recursive: true });
  const rules = fs.readFileSync(path.join(ROOT, 'src', 'chat-pack', 'PROJECT-RULES.template.md'));
  const entries = listFiles(path.join(KIT, 'skills', 'flow-chat'), 'flow-chat/', []).filter((e) => e.name !== 'flow-chat/PROJECT-RULES.template.md');
  // The page builder and its parts are the flow skill's own files, taken here so the chat can never keep an older copy.
  for (const f of CHAT_SHARED) entries.push({ name: 'flow-chat/' + f, data: fs.readFileSync(path.join(KIT, 'skills', 'flow', f)) });
  entries.push(...listFiles(path.join(KIT, 'skills', 'flow', 'parts'), 'flow-chat/parts/', []));
  // The model table, so a ticket with no model on the chat's plan page falls back to it as in a repo.
  for (const f of ['lib.js', 'models.json']) entries.push({ name: 'flow-chat/team/' + f, data: fs.readFileSync(path.join(ROOT, 'src', 'team', f)) });
  entries.push({ name: 'flow-chat/PROJECT-RULES.template.md', data: rules });
  fs.writeFileSync(path.join(dir, 'flow-chat.skill'), zip(entries));
  fs.writeFileSync(path.join(dir, 'PROJECT-RULES.template.md'), rules);
  console.log('Chat pack in ' + fwd(dir) + ':\n  flow-chat.skill              add it as a skill in the Claude app\n  PROJECT-RULES.template.md    fill it in once per project and paste it into the chat or project instructions');
}
module.exports = { buildChat, zip, crc32 };

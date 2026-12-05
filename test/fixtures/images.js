'use strict';
// Real, decodable screenshots for the tests (flow-screens.js decodes what it is given): a PNG with valid CRCs and pixel data that
// inflates to the full image, and a baseline JPEG from SOI to EOI. Noisy pixels keep the files at a realistic size.
const zlib = require('zlib'); const crypto = require('crypto');
const TABLE = (() => { const t = new Int32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c; } return t; })();
const crc32 = (buf) => { let c = -1; for (let i = 0; i < buf.length; i++) c = TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ -1) >>> 0; };
function chunk(type, data) { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type, 'latin1'), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, crc]); }
/** A w x h RGB PNG; noise: the share of rows with random pixels (the rest flat), so the size can be set. */
function png(w, h, noise) {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const row = 1 + w * 3; const raw = Buffer.alloc(row * h); const noisy = Math.ceil(h * (noise === undefined ? 0.02 : noise));
  for (let y = 0; y < noisy; y++) crypto.randomFillSync(raw, y * row + 1, row - 1);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
/** A baseline JPEG's structure: SOI, APP0, SOF0 (w x h), SOS, entropy-coded bytes (no 0xFF), EOI. */
function jpg(w, h, bytes) {
  const seg = (m, data) => { const b = Buffer.alloc(4); b[0] = 0xff; b[1] = m; b.writeUInt16BE(data.length + 2, 2); return Buffer.concat([b, data]); };
  const sof = Buffer.from([8, 0, 0, 0, 0, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]); sof.writeUInt16BE(h, 1); sof.writeUInt16BE(w, 3);
  const data = crypto.randomBytes(bytes || 20000); for (let i = 0; i < data.length; i++) if (data[i] === 0xff) data[i] = 0xfe;
  return Buffer.concat([Buffer.from([0xff, 0xd8]), seg(0xe0, Buffer.from('JFIF\0\x01\x01\0\0\x01\0\x01\0\0', 'latin1')), seg(0xc0, sof), seg(0xda, Buffer.from([3, 1, 0, 2, 0x11, 3, 0x11, 0, 0x3f, 0])), data, Buffer.from([0xff, 0xd9])]);
}
module.exports = { png, jpg, crc32, chunk };

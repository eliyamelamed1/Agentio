'use strict';
// Durations written by people ("1h30m", "250ms") read into milliseconds. Units ms, s, m, h, d; parts are summed; a bare number is ms.
const UNIT = { ms: 1, s: 1000, m: 60000, h: 3600000, d: 86400000 };
const PART = /\s*(\d+(?:\.\d+)?)\s*(ms|s|m|h|d)?\s*/y;

/** The duration `text` in milliseconds; an Error naming the text when it cannot be read. */
function parse(text) {
  const bad = () => new Error('cannot read the duration ' + JSON.stringify(text));
  if (typeof text !== 'string' || !text.trim()) throw bad();
  const s = text.toLowerCase(); let ms = 0; let at = 0;
  while (at < s.length) {
    PART.lastIndex = at; const m = PART.exec(s); if (!m || m[0].length === 0) throw bad();
    ms += Number(m[1]) * UNIT[m[2] || 'ms']; at = PART.lastIndex;
  }
  return ms;
}

module.exports = { parse };

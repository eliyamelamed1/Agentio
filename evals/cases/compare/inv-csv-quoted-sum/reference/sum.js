'use strict';
// The total of one column of a CSV export, found by its header name. Fields may be quoted ("a, b"); a quote inside is doubled ("").

/** The fields of one CSV line. */
function fields(line) {
  const out = []; let cur = ''; let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') quoted = false; else cur += c; }
    else if (c === '"') quoted = true; else if (c === ',') { out.push(cur); cur = ''; } else cur += c;
  }
  out.push(cur); return out;
}

/** The sum of the column `name` in `csv` (the first line is the header). */
function sumColumn(csv, name) {
  const lines = csv.split(/\r?\n/);
  const col = fields(lines[0]).indexOf(name);
  if (col < 0) throw new Error('no column ' + name);
  let total = 0;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === '') continue;
    const value = Number(fields(lines[i])[col]);
    if (Number.isNaN(value)) throw new Error('line ' + (i + 1) + ': not a number');
    total += value;
  }
  return total;
}

module.exports = { sumColumn };

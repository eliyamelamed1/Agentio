'use strict';
// The total of one column of a CSV export, found by its header name.

/** The sum of the column `name` in `csv` (the first line is the header). */
function sumColumn(csv, name) {
  const lines = csv.split('\n').filter((l) => l.trim() !== '');
  const header = lines[0].split(',');
  const col = header.indexOf(name);
  if (col < 0) throw new Error('no column ' + name);
  let total = 0;
  for (let i = 1; i < lines.length; i++) {
    const value = Number(lines[i].split(',')[col]);
    if (Number.isNaN(value)) throw new Error('line ' + (i + 1) + ': not a number');
    total += value;
  }
  return total;
}

module.exports = { sumColumn };

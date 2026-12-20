// Columns A..ZZ, rows 1..9999, and a number for each cell to key maps with.
export const MAX_COL = 702;
export const MAX_ROW = 9999;

export function colName(col: number): string {
  let n = col;
  let s = '';
  while (n > 0) {
    s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

export function colNumber(letters: string): number {
  let n = 0;
  for (const ch of letters.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n;
}

export const inGrid = (col: number, row: number): boolean => col >= 1 && col <= MAX_COL && row >= 1 && row <= MAX_ROW;
export const keyOf = (col: number, row: number): number => row * 1024 + col;
export const colOf = (key: number): number => key % 1024;
export const rowOf = (key: number): number => Math.floor(key / 1024);
export const refName = (key: number): string => colName(colOf(key)) + rowOf(key);

/** The key of a cell reference like `b7`, or null when it is not a cell of the grid. */
export function parseCell(text: string): number | null {
  const m = /^([A-Za-z]{1,2})(\d+)$/.exec(text);
  if (!m) return null;
  const col = colNumber(m[1]);
  const row = Number(m[2]);
  return inGrid(col, row) ? keyOf(col, row) : null;
}

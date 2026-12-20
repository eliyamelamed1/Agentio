import { inGrid, MAX_ROW, colOf, keyOf, parseCell, refName, rowOf } from './refs.ts';
import { createSheet as createBase, type Sheet } from './sheet.ts';
import { rewrite } from './shift.ts';

export type EditSheet = Sheet & {
  copy(from: string, to: string): string[];
  insertRow(at: number): string[];
};

export function createSheet(): EditSheet {
  const sheet = createBase();
  const cell = (ref: string): number => {
    const k = typeof ref === 'string' ? parseCell(ref) : null;
    if (k === null) throw new RangeError(`not a cell: ${String(ref)}`);
    return k;
  };
  return Object.assign(sheet, {
    copy(from: string, to: string): string[] {
      const a = cell(from);
      const b = cell(to);
      const input = sheet.input(from);
      if (input === null) return sheet.set(to, '');
      const dc = colOf(b) - colOf(a);
      const dr = rowOf(b) - rowOf(a);
      const move = (t: { col: number; row: number; colAbs: boolean; rowAbs: boolean }) => {
        const col = t.colAbs ? t.col : t.col + dc;
        const row = t.rowAbs ? t.row : t.row + dr;
        return inGrid(col, row) ? { col, row } : null;
      };
      return sheet.set(to, input[0] === '=' ? rewrite(input, move) : input);
    },
    insertRow(at: number): string[] {
      if (!Number.isInteger(at) || at < 1 || at > MAX_ROW) throw new RangeError(`not a row: ${String(at)}`);
      const entries = sheet.entries();
      if (entries.some(([r]) => rowOf(cell(r)) === MAX_ROW)) throw new RangeError('the last row is in use');
      const move = (t: { col: number; row: number }) => (t.row >= at ? (t.row + 1 <= MAX_ROW ? { col: t.col, row: t.row + 1 } : null) : { col: t.col, row: t.row });
      const moved = entries.map(([r, input]): [string, string] => {
        const k = cell(r);
        const row = rowOf(k) >= at ? rowOf(k) + 1 : rowOf(k);
        return [refName(keyOf(colOf(k), row)), input[0] === '=' ? rewrite(input, move) : input];
      });
      return sheet.replaceAll(moved);
    },
  });
}

export type { Sheet };
export { type CellError, type ErrorCode, isError, type Value } from './types.ts';

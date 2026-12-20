// CSV in and out.
import { fmtNum } from './eval.ts';
import { colOf, keyOf, rowOf } from './refs.ts';
import { isError, type Value } from './types.ts';

const text = (v: Value): string => (v === null ? '' : isError(v) ? v.error : typeof v === 'number' ? fmtNum(v) : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : v);
const quote = (s: string): string => (/[,"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

export function toCSV(keys: number[], valueOf: (key: number) => Value): string {
  if (keys.length === 0) return '';
  const cols = Math.max(...keys.map(colOf));
  const rows = Math.max(...keys.map(rowOf));
  const used = new Set(keys);
  const lines: string[] = [];
  for (let r = 1; r <= rows; r++) {
    const fields: string[] = [];
    for (let c = 1; c <= cols; c++) fields.push(used.has(keyOf(c, r)) ? quote(text(valueOf(keyOf(c, r)))) : '');
    lines.push(fields.join(','));
  }
  return lines.join('\n');
}

export function parseCSV(input: string): string[][] {
  const src = input.endsWith('\r\n') ? input.slice(0, -2) : input.endsWith('\n') ? input.slice(0, -1) : input;
  if (src === '' && input === '') return [];
  const records: string[][] = [];
  let record: string[] = [];
  let field = '';
  let quoted = false;
  let started = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') { if (src[i + 1] === '"') { field += '"'; i++; } else quoted = false; }
      else field += ch;
    } else if (ch === '"' && field === '' && !started) { quoted = true; started = true; }
    else if (ch === ',') { record.push(field); field = ''; started = false; }
    else if (ch === '\n' || (ch === '\r' && src[i + 1] === '\n')) {
      if (ch === '\r') i++;
      record.push(field); records.push(record); record = []; field = ''; started = false;
    } else field += ch;
  }
  record.push(field);
  records.push(record);
  return records;
}

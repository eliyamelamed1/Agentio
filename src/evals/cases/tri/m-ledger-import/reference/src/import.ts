// CSV import: header by name, row checks, totals per category.
import { parseCsv } from './csv.ts';
import type { Transaction } from './ledger.ts';

export type ImportResult = { rows: Transaction[]; errors: { line: number; message: string }[]; totals: Record<string, number> };

const COLUMNS = ['date', 'description', 'category', 'amount'] as const;
const AMOUNT = /^(-?)(\d+)(?:\.(\d{1,2}))?$/;

function realDate(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

function agorot(s: string): number | null {
  const m = AMOUNT.exec(s);
  if (!m) return null;
  const value = Number(m[2]) * 100 + Number((m[3] ?? '').padEnd(2, '0'));
  return m[1] ? -value : value;
}

export function importCsv(text: string): ImportResult {
  const [head, ...records] = parseCsv(text);
  const names = (head?.fields ?? []).map((n) => n.trim().toLowerCase());
  const at = Object.fromEntries(COLUMNS.map((c) => [c, names.indexOf(c)]));
  for (const c of COLUMNS) if (at[c] < 0) throw new Error(`missing column: ${c}`);
  const result: ImportResult = { rows: [], errors: [], totals: {} };
  const seen = new Map<string, number>();
  for (const r of records) {
    const bad = (message: string) => result.errors.push({ line: r.line, message });
    if (r.fields.length !== names.length) { bad(`expected ${names.length} fields, got ${r.fields.length}`); continue; }
    const [date, description, category, amount] = COLUMNS.map((c) => r.fields[at[c]].trim());
    if (!realDate(date)) { bad(`bad date: ${date}`); continue; }
    const a = agorot(amount);
    if (a === null) { bad(`bad amount: ${amount}`); continue; }
    if (!category) { bad('empty category'); continue; }
    const row: Transaction = { date, description, category: category.toLowerCase(), amountAgorot: a };
    const key = JSON.stringify(row);
    const first = seen.get(key);
    if (first !== undefined) { bad(`duplicate of line ${first}`); continue; }
    seen.set(key, r.line);
    result.rows.push(row);
    result.totals[row.category] = (result.totals[row.category] ?? 0) + a;
  }
  return result;
}

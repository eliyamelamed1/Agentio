import { QueryError } from './errors.ts';

export type Doc = { id: string; _v: number; [k: string]: unknown };
export type Filter = { [k: string]: unknown };
export type Query = { filter?: Filter; sort?: { field: string; dir?: 'asc' | 'desc' }[]; limit?: number; offset?: number };

const OPS = new Set(['$eq', '$ne', '$gt', '$gte', '$lt', '$lte', '$in']);
const isPrim = (v: unknown) => v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean';
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export function getPath(o: unknown, path: string): unknown {
  let cur: unknown = o;
  for (const k of path.split('.')) {
    if (!isObj(cur) || !Object.hasOwn(cur, k)) return undefined;
    cur = cur[k];
  }
  return cur;
}

export function validate(f: unknown): void {
  if (!isObj(f)) throw new QueryError('filter must be an object');
  for (const [k, v] of Object.entries(f)) {
    if (k === '$and' || k === '$or') {
      if (!Array.isArray(v)) throw new QueryError(k + ' needs an array');
      for (const s of v) validate(s);
    } else if (k === '$not') validate(v);
    else if (k.startsWith('$')) throw new QueryError('unknown key ' + k);
    else if (isObj(v)) {
      const keys = Object.keys(v);
      if (keys.length === 0 || keys.some((x) => !OPS.has(x))) throw new QueryError('bad operators for ' + k);
      for (const op of keys) {
        if (op === '$in') { if (!Array.isArray(v[op]) || !v[op].every(isPrim)) throw new QueryError('$in needs an array of primitives'); }
        else if (!isPrim(v[op])) throw new QueryError(op + ' needs a primitive');
      }
    } else if (!isPrim(v)) throw new QueryError('equality needs a primitive');
  }
}

const norm = (v: unknown) => (v === undefined ? null : v);
const cmp = (a: unknown, b: unknown): number | undefined =>
  (typeof a === 'number' && typeof b === 'number') || (typeof a === 'string' && typeof b === 'string') ? (a < b ? -1 : a > b ? 1 : 0) : undefined;

function field(doc: Doc, k: string, c: unknown): boolean {
  const v = norm(getPath(doc, k));
  if (!isObj(c)) return v === c;
  for (const [op, x] of Object.entries(c)) {
    let ok: boolean;
    if (op === '$eq') ok = v === x;
    else if (op === '$ne') ok = v !== x;
    else if (op === '$in') ok = (x as unknown[]).includes(v);
    else { const r = cmp(v, x); ok = r !== undefined && (op === '$gt' ? r > 0 : op === '$gte' ? r >= 0 : op === '$lt' ? r < 0 : r <= 0); }
    if (!ok) return false;
  }
  return true;
}

export function matches(doc: Doc, f: Filter): boolean {
  for (const [k, v] of Object.entries(f)) {
    if (k === '$and') { if (!(v as Filter[]).every((s) => matches(doc, s))) return false; }
    else if (k === '$or') { if (!(v as Filter[]).some((s) => matches(doc, s))) return false; }
    else if (k === '$not') { if (matches(doc, v as Filter)) return false; }
    else if (!field(doc, k, v)) return false;
  }
  return true;
}

/** Index candidates: [field, values] for the first top-level equality or $in condition on an indexed field. */
export function indexable(f: Filter, indexes: string[]): { field: string; values: unknown[] } | undefined {
  for (const [k, v] of Object.entries(f)) {
    if (!indexes.includes(k)) continue;
    if (isPrim(v)) return { field: k, values: [v] };
    if (isObj(v)) {
      if (Array.isArray(v.$in)) return { field: k, values: v.$in as unknown[] };
      if ('$eq' in v) return { field: k, values: [v.$eq] };
    }
  }
  return undefined;
}

export function order(rows: { doc: Doc; seq: number }[], q: Query): Doc[] {
  const sort = q.sort ?? [];
  const rank = (v: unknown) => (v === undefined || v === null ? 1 : 0);
  if (sort.length) {
    rows.sort((a, b) => {
      for (const s of sort) {
        const x = getPath(a.doc, s.field), y = getPath(b.doc, s.field);
        const rx = rank(x), ry = rank(y);
        if (rx !== ry) return rx - ry;
        if (rx === 1) continue;
        const c = (x as string | number) < (y as string | number) ? -1 : (x as string | number) > (y as string | number) ? 1 : 0;
        if (c) return s.dir === 'desc' ? -c : c;
      }
      return a.seq - b.seq;
    });
  }
  return rows.map((r) => r.doc);
}

export function checkPaging(q: Query): void {
  for (const k of ['limit', 'offset'] as const) {
    const v = q[k];
    if (v !== undefined && (!Number.isInteger(v) || (v as number) < 0)) throw new QueryError(k + ' must be a non-negative integer');
  }
}

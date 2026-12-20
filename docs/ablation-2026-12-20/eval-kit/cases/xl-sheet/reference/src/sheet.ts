// The cells, what depends on what, and recalculation.
import { parseCSV, toCSV } from './csv.ts';
import { evaluate, type Reader } from './eval.ts';
import { names, type Node, parseFormula } from './parse.ts';
import { colOf, keyOf, MAX_COL, MAX_ROW, parseCell, refName, rowOf } from './refs.ts';
import { isError, type Value } from './types.ts';

type Box = { c1: number; r1: number; c2: number; r2: number };
type Cell = { input: string; value: Value; ast: Node | null; formula: boolean; refs: number[]; ranges: Box[]; order: string[] };

export type Sheet = {
  set(ref: string, input: string): string[];
  get(ref: string): Value;
  input(ref: string): string | null;
  precedents(ref: string): string[];
  dependents(ref: string): string[];
  toCSV(): string;
  loadCSV(text: string): void;
  /** Every non-empty cell and its input, by row then column. */
  entries(): [string, string][];
  /** Replaces the whole sheet; returns the references whose value is different afterwards. */
  replaceAll(entries: [string, string][]): string[];
};

const NUMBER = /^[-+]?(\d+(\.\d*)?|\.\d+)$/;
const sameValue = (a: Value, b: Value): boolean => (isError(a) && isError(b) ? a.error === b.error : a === b);
const rowMajor = (a: number, b: number) => rowOf(a) - rowOf(b) || colOf(a) - colOf(b);

function plainValue(input: string): Value {
  const t = input.trim();
  if (NUMBER.test(t)) return Number(t);
  if (/^true$/i.test(t)) return true;
  if (/^false$/i.test(t)) return false;
  return input;
}

export function createSheet(): Sheet {
  let cells = new Map<number, Cell>();
  let users = new Map<number, Set<number>>(); // a cell -> the formulas that name it by itself
  let rangeUsers = new Set<number>(); // the formulas that name a range

  const keyFor = (ref: string): number => {
    const k = typeof ref === 'string' ? parseCell(ref) : null;
    if (k === null) throw new RangeError(`not a cell: ${String(ref)}`);
    return k;
  };

  const make = (input: string): Cell => {
    if (input[0] !== '=') return { input, value: plainValue(input), ast: null, formula: false, refs: [], ranges: [], order: [] };
    const ast = parseFormula(input.slice(1));
    const n = ast ? names(ast) : { refs: [], ranges: [], order: [] };
    return { input, value: null, ast, formula: true, refs: n.refs, ranges: n.ranges, order: n.order };
  };

  const link = (key: number, c: Cell) => {
    for (const r of c.refs) { let s = users.get(r); if (!s) users.set(r, (s = new Set())); s.add(key); }
    if (c.ranges.length) rangeUsers.add(key);
  };
  const unlink = (key: number, c: Cell) => {
    for (const r of c.refs) users.get(r)?.delete(key);
    rangeUsers.delete(key);
  };

  /** The formulas that read this cell directly. */
  const succ = (key: number): number[] => {
    const out = new Set(users.get(key));
    const col = colOf(key), row = rowOf(key);
    for (const u of rangeUsers) {
      if (out.has(u)) continue;
      for (const b of cells.get(u)?.ranges ?? []) if (col >= b.c1 && col <= b.c2 && row >= b.r1 && row <= b.r2) { out.add(u); break; }
    }
    return [...out];
  };

  const reader: Reader = {
    cell: (key) => cells.get(key)?.value ?? null,
    range(c1, r1, c2, r2) {
      const found: number[] = [];
      if ((c2 - c1 + 1) * (r2 - r1 + 1) <= cells.size) {
        for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) if (cells.has(keyOf(c, r))) found.push(keyOf(c, r));
      } else {
        for (const k of cells.keys()) if (colOf(k) >= c1 && colOf(k) <= c2 && rowOf(k) >= r1 && rowOf(k) <= r2) found.push(k);
        found.sort(rowMajor);
      }
      return found.map((k) => (cells.get(k) as Cell).value);
    },
  };

  /** Recomputes `start` and everything that depends on it, each cell after what it reads; returns the keys whose value changed. */
  function recompute(start: Iterable<number>, before: Map<number, Value>): number[] {
    const affected = new Set<number>();
    const stack = [...start];
    for (const k of stack) affected.add(k);
    const next = new Map<number, number[]>();
    while (stack.length) {
      const k = stack.pop() as number;
      const s = succ(k);
      next.set(k, s);
      for (const d of s) if (!affected.has(d)) { affected.add(d); stack.push(d); }
    }
    for (const k of affected) if (!before.has(k)) before.set(k, cells.get(k)?.value ?? null);

    // Tarjan, iterative: components come out last-reader-first, so the reverse is an order where each cell follows what it reads.
    const index = new Map<number, number>();
    const low = new Map<number, number>();
    const onStack = new Set<number>();
    const comp: number[] = [];
    const comps: number[][] = [];
    let counter = 0;
    for (const root of affected) {
      if (index.has(root)) continue;
      const frames: { k: number; i: number }[] = [{ k: root, i: 0 }];
      index.set(root, counter); low.set(root, counter++); comp.push(root); onStack.add(root);
      while (frames.length) {
        const f = frames[frames.length - 1];
        const out = next.get(f.k) as number[];
        if (f.i < out.length) {
          const w = out[f.i++];
          if (!index.has(w)) {
            index.set(w, counter); low.set(w, counter++); comp.push(w); onStack.add(w);
            frames.push({ k: w, i: 0 });
          } else if (onStack.has(w)) {
            low.set(f.k, Math.min(low.get(f.k) as number, index.get(w) as number));
          }
        } else {
          frames.pop();
          if (frames.length) { const p = frames[frames.length - 1].k; low.set(p, Math.min(low.get(p) as number, low.get(f.k) as number)); }
          if (low.get(f.k) === index.get(f.k)) {
            const members: number[] = [];
            let w: number;
            do { w = comp.pop() as number; onStack.delete(w); members.push(w); } while (w !== f.k);
            comps.push(members);
          }
        }
      }
    }
    for (let i = comps.length - 1; i >= 0; i--) {
      const members = comps[i];
      const k = members[0];
      const cyclic = members.length > 1 || (next.get(k) as number[]).includes(k);
      for (const m of members) {
        const c = cells.get(m);
        if (!c || !c.formula) continue;
        if (cyclic) c.value = { error: '#CYCLE' };
        else {
          const v = c.ast ? evaluate(c.ast, reader) : { error: '#PARSE' as const };
          c.value = v === null ? 0 : v;
        }
      }
    }
    return [...affected].filter((k) => !sameValue(before.get(k) ?? null, cells.get(k)?.value ?? null)).sort(rowMajor);
  }

  const sheet: Sheet = {
    set(ref, input) {
      const key = keyFor(ref);
      const old = cells.get(key);
      const before = new Map<number, Value>([[key, old?.value ?? null]]);
      if (old) unlink(key, old);
      if (input === '') cells.delete(key);
      else { const c = make(input); cells.set(key, c); link(key, c); }
      return recompute([key], before).map(refName);
    },
    get: (ref) => cells.get(keyFor(ref))?.value ?? null,
    input: (ref) => cells.get(keyFor(ref))?.input ?? null,
    precedents: (ref) => cells.get(keyFor(ref))?.order.slice() ?? [],
    dependents(ref) {
      const key = keyFor(ref);
      const seen = new Set<number>();
      const stack = succ(key);
      while (stack.length) {
        const k = stack.pop() as number;
        if (seen.has(k)) continue;
        seen.add(k);
        stack.push(...succ(k));
      }
      return [...seen].sort(rowMajor).map(refName);
    },
    toCSV: () => toCSV([...cells.keys()], (k) => (cells.get(k) as Cell).value),
    loadCSV(text) {
      const records = parseCSV(text);
      if (records.length > MAX_ROW || records.some((r) => r.length > MAX_COL)) throw new RangeError('the CSV does not fit the grid');
      const entries: [string, string][] = [];
      records.forEach((r, i) => r.forEach((f, j) => { if (f !== '') entries.push([refName(keyOf(j + 1, i + 1)), f]); }));
      sheet.replaceAll(entries);
    },
    entries: () => [...cells.keys()].sort(rowMajor).map((k) => [refName(k), (cells.get(k) as Cell).input]),
    replaceAll(entries) {
      const keyed = entries.map(([r, i]) => [keyFor(r), i] as const);
      const before = new Map<number, Value>();
      for (const [k, c] of cells) before.set(k, c.value);
      cells = new Map(); users = new Map(); rangeUsers = new Set();
      for (const [k, i] of keyed) if (i !== '') { const c = make(i); cells.set(k, c); link(k, c); }
      for (const k of cells.keys()) if (!before.has(k)) before.set(k, null);
      return recompute([...cells.keys(), ...before.keys()], before).map(refName);
    },
  };
  return sheet;
}

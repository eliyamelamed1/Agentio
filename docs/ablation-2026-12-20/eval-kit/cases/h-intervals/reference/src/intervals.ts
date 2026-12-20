export type Range = [number, number];
export interface IntervalSet {
  add(start: number, end: number): number;
  remove(start: number, end: number): number;
  has(n: number): boolean;
  size(): number;
  ranges(): Range[];
  gaps(start: number, end: number): Range[];
  at(k: number): number | undefined;
  rank(n: number): number;
  toString(): string;
}
const LIMIT = 1e15;
const check = (start: number, end: number): void => {
  for (const v of [start, end]) if (!Number.isInteger(v) || Math.abs(v) > LIMIT) throw new RangeError(`bad bound ${v}`);
  if (start > end) throw new RangeError('start is after end');
};

// Sorted, disjoint, non-touching ranges in two parallel arrays; `prefix[i]` is the count of integers in ranges before i (kept lazily).
export function createIntervalSet(): IntervalSet {
  let lo: number[] = [];
  let hi: number[] = [];
  let prefix: number[] = [0]; // prefix[i] = sum of sizes of ranges 0..i-1, valid for i <= validTo
  let validTo = 0;
  let total = 0;
  // first index whose end is >= x (the first range that could touch or follow x)
  const firstEndAtLeast = (x: number): number => { let a = 0; let b = hi.length; while (a < b) { const m = (a + b) >> 1; if (hi[m] < x) a = m + 1; else b = m; } return a; };
  const touch = (from: number) => { if (validTo > from) validTo = from; };
  const sumTo = (i: number): number => { while (validTo < i) { prefix[validTo + 1] = prefix[validTo] + hi[validTo] - lo[validTo]; validTo++; } return prefix[i]; };
  return {
    add(start, end) {
      check(start, end);
      if (start === end) return 0;
      const i = firstEndAtLeast(start); // ranges i.. j-1 overlap or touch [start,end)
      let j = i;
      let covered = 0;
      let s = start;
      let e = end;
      while (j < lo.length && lo[j] <= end) { covered += Math.min(hi[j], end) - Math.max(lo[j], start) > 0 ? Math.min(hi[j], end) - Math.max(lo[j], start) : 0; s = Math.min(s, lo[j]); e = Math.max(e, hi[j]); j++; }
      const added = end - start - covered;
      lo.splice(i, j - i, s); hi.splice(i, j - i, e);
      total += added; touch(i);
      return added;
    },
    remove(start, end) {
      check(start, end);
      if (start === end) return 0;
      const i = firstEndAtLeast(start + 1); // first range with end > start
      let j = i;
      let removed = 0;
      const keepL: Range[] = [];
      while (j < lo.length && lo[j] < end) {
        removed += Math.min(hi[j], end) - Math.max(lo[j], start);
        if (lo[j] < start) keepL.push([lo[j], start]);
        if (hi[j] > end) keepL.push([end, hi[j]]);
        j++;
      }
      lo.splice(i, j - i, ...keepL.map((r) => r[0])); hi.splice(i, j - i, ...keepL.map((r) => r[1]));
      total -= removed; touch(i);
      return removed;
    },
    has(n) { if (!Number.isInteger(n)) return false; const i = firstEndAtLeast(n + 1); return i < lo.length && lo[i] <= n; },
    size() { return total; },
    ranges() { return lo.map((l, i): Range => [l, hi[i]]); },
    gaps(start, end) {
      check(start, end);
      const out: Range[] = [];
      let cur = start;
      for (let i = firstEndAtLeast(start + 1); i < lo.length && lo[i] < end && cur < end; i++) {
        if (lo[i] > cur) out.push([cur, lo[i]]);
        cur = Math.max(cur, hi[i]);
      }
      if (cur < end) out.push([cur, end]);
      return out;
    },
    at(k) {
      if (!Number.isInteger(k) || k < 0 || k >= total) return undefined;
      let a = 0; let b = lo.length - 1; // last i with sumTo(i) <= k
      while (a < b) { const m = (a + b + 1) >> 1; if (sumTo(m) <= k) a = m; else b = m - 1; }
      return lo[a] + (k - sumTo(a));
    },
    rank(n) {
      if (!Number.isInteger(n)) throw new RangeError('n is not an integer');
      const i = firstEndAtLeast(n + 1); // ranges before i end at or before n
      let r = sumTo(i);
      if (i < lo.length && lo[i] < n) r += n - lo[i];
      return r;
    },
    toString() { return lo.map((l, i) => `[${l},${hi[i]})`).join(' '); },
  };
}

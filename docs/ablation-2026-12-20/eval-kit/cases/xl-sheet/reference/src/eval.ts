// Evaluating a tree. A cell it reads comes from `Reader`; empty is null, turned into 0 only by the caller at the very end.
import type { Node } from './parse.ts';
import { type CellError, type ErrorCode, isError, type Value } from './types.ts';

export type Reader = {
  cell(key: number): Value;
  /** The non-empty cells of a range, by row then column. */
  range(c1: number, r1: number, c2: number, r2: number): Value[];
};

const err = (code: ErrorCode): CellError => ({ error: code });
const NUM = /^[-+]?(\d+(\.\d*)?|\.\d+)$/;

export const fmtNum = (n: number): string => String(Number(n.toPrecision(12)));

function toNum(v: Value): number | CellError {
  if (isError(v)) return v;
  if (v === null) return 0;
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  const s = v.trim();
  return NUM.test(s) ? Number(s) : err('#VALUE');
}

function toText(v: Value): string | CellError {
  if (isError(v)) return v;
  if (v === null) return '';
  if (typeof v === 'number') return fmtNum(v);
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  return v;
}

function toBool(v: Value): boolean | CellError {
  if (isError(v)) return v;
  if (v === null) return false;
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  return err('#VALUE');
}

const finite = (n: number): Value => (Number.isFinite(n) ? n : err('#VALUE'));

function compare(op: string, a: Value, b: Value): Value {
  let x = a;
  let y = b;
  if (x === null && y !== null) x = typeof y === 'number' ? 0 : typeof y === 'string' ? '' : false;
  if (y === null && x !== null) y = typeof x === 'number' ? 0 : typeof x === 'string' ? '' : false;
  if (x === null && y === null) { x = 0; y = 0; }
  if (typeof x === 'string' && typeof y === 'string') { x = x.toLowerCase(); y = y.toLowerCase(); }
  if (typeof x !== typeof y) return err('#VALUE');
  const p = x as number | string | boolean;
  const q = y as number | string | boolean;
  switch (op) {
    case '=': return p === q;
    case '<>': return p !== q;
    case '<': return p < q;
    case '<=': return p <= q;
    case '>': return p > q;
    default: return p >= q;
  }
}

/** Round half away from zero on the decimal text of the number. */
function round(x: number, digits: number): number {
  const sign = x < 0 ? -1 : 1;
  const text = Math.abs(x).toString();
  if (/e/i.test(text)) return sign * (Math.round(Math.abs(x) * 10 ** digits) / 10 ** digits);
  return sign * Number(`${Math.round(Number(`${text}e${digits}`))}e${-digits}`);
}

export function evaluate(n: Node, rd: Reader): Value {
  switch (n.t) {
    case 'num': case 'str': case 'bool': return n.v;
    case 'err': return err(n.code);
    case 'ref': return n.ok ? rd.cell(n.key) : err('#REF');
    case 'range': return n.ok ? err('#VALUE') : err('#REF');
    case 'un': {
      const a = evaluate(n.a, rd);
      if (isError(a)) return a;
      const x = toNum(a);
      if (typeof x !== 'number') return x;
      return n.op === '-' ? -x : x;
    }
    case 'bin': {
      const a = evaluate(n.a, rd);
      if (isError(a)) return a;
      const b = evaluate(n.b, rd);
      if (isError(b)) return b;
      if (n.op === '&') {
        const s = toText(a);
        if (typeof s !== 'string') return s;
        const t = toText(b);
        return typeof t !== 'string' ? t : s + t;
      }
      if ('= <> < <= > >='.split(' ').includes(n.op)) return compare(n.op, a, b);
      const x = toNum(a);
      if (typeof x !== 'number') return x;
      const y = toNum(b);
      if (typeof y !== 'number') return y;
      if (n.op === '/') return y === 0 ? err('#DIV/0') : finite(x / y);
      if (n.op === '+') return finite(x + y);
      if (n.op === '-') return finite(x - y);
      if (n.op === '*') return finite(x * y);
      return finite(x ** y);
    }
    case 'call': return call(n.name, n.args, rd);
  }
}

function call(name: string, args: Node[], rd: Reader): Value {
  const ev = (a: Node) => evaluate(a, rd);
  const arity = (min: number, max = min) => args.length >= min && args.length <= max;
  /** The numbers of the arguments of SUM and the like; a range gives its numbers, a value is turned into one. */
  const numbers = (): number[] | CellError => {
    const out: number[] = [];
    for (const a of args) {
      if (a.t === 'range') {
        if (!a.ok) return err('#REF');
        for (const v of rd.range(a.c1, a.r1, a.c2, a.r2)) { if (isError(v)) return v; if (typeof v === 'number') out.push(v); }
      } else {
        const v = ev(a);
        if (isError(v)) return v;
        const x = toNum(v);
        if (typeof x !== 'number') return x;
        out.push(x);
      }
    }
    return out;
  };
  switch (name) {
    case 'SUM': case 'MIN': case 'MAX': case 'AVERAGE': {
      if (!arity(1, Infinity)) return err('#VALUE');
      const xs = numbers();
      if (!Array.isArray(xs)) return xs;
      if (name === 'AVERAGE') return xs.length === 0 ? err('#DIV/0') : finite(xs.reduce((s, x) => s + x, 0) / xs.length);
      if (name === 'SUM') return finite(xs.reduce((s, x) => s + x, 0));
      if (xs.length === 0) return 0;
      return name === 'MIN' ? xs.reduce((m, x) => Math.min(m, x)) : xs.reduce((m, x) => Math.max(m, x));
    }
    case 'COUNT': {
      if (!arity(1, Infinity)) return err('#VALUE');
      let c = 0;
      for (const a of args) {
        if (a.t === 'range') { if (!a.ok) continue; c += rd.range(a.c1, a.r1, a.c2, a.r2).filter((v) => typeof v === 'number').length; }
        else if (typeof ev(a) === 'number') c++;
      }
      return c;
    }
    case 'IF': {
      if (!arity(2, 3)) return err('#VALUE');
      const t = toBool(ev(args[0]));
      if (typeof t !== 'boolean') return t;
      if (t) return ev(args[1]);
      return args[2] ? ev(args[2]) : false;
    }
    case 'AND': case 'OR': {
      if (!arity(1, Infinity)) return err('#VALUE');
      const flags: boolean[] = [];
      for (const a of args) {
        if (a.t === 'range') {
          if (!a.ok) return err('#REF');
          for (const v of rd.range(a.c1, a.r1, a.c2, a.r2)) { if (isError(v)) return v; if (typeof v === 'boolean' || typeof v === 'number') flags.push(toBool(v) as boolean); }
        } else {
          const b = toBool(ev(a));
          if (typeof b !== 'boolean') return b;
          flags.push(b);
        }
      }
      return name === 'AND' ? flags.every(Boolean) : flags.some(Boolean);
    }
    case 'NOT': {
      if (!arity(1)) return err('#VALUE');
      const b = toBool(ev(args[0]));
      return typeof b === 'boolean' ? !b : b;
    }
    case 'IFERROR': {
      if (!arity(2)) return err('#VALUE');
      const v = ev(args[0]);
      return isError(v) ? ev(args[1]) : v;
    }
    case 'ABS': {
      if (!arity(1)) return err('#VALUE');
      const x = toNum(ev(args[0]));
      return typeof x === 'number' ? Math.abs(x) : x;
    }
    case 'ROUND': {
      if (!arity(2)) return err('#VALUE');
      const x = toNum(ev(args[0]));
      if (typeof x !== 'number') return x;
      const d = toNum(ev(args[1]));
      if (typeof d !== 'number') return d;
      return finite(round(x, Math.trunc(d)));
    }
    case 'LEN': case 'UPPER': case 'LOWER': {
      if (!arity(1)) return err('#VALUE');
      const s = toText(ev(args[0]));
      if (typeof s !== 'string') return s;
      return name === 'LEN' ? s.length : name === 'UPPER' ? s.toUpperCase() : s.toLowerCase();
    }
    case 'CONCAT': {
      if (!arity(1, Infinity)) return err('#VALUE');
      let out = '';
      for (const a of args) {
        const parts = a.t === 'range' ? (a.ok ? rd.range(a.c1, a.r1, a.c2, a.r2) : [err('#REF')]) : [ev(a)];
        for (const v of parts) { const s = toText(v); if (typeof s !== 'string') return s; out += s; }
      }
      return out;
    }
    default: return err('#NAME');
  }
}

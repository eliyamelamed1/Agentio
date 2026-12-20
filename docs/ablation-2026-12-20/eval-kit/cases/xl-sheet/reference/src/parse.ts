// Tokens to a tree. A formula is parsed once, when it is set.
import type { ErrorCode } from './types.ts';
import { type Token, tokenize } from './lex.ts';
import { colName, keyOf } from './refs.ts';

export type Node =
  | { t: 'num'; v: number }
  | { t: 'str'; v: string }
  | { t: 'bool'; v: boolean }
  | { t: 'ref'; key: number; ok: boolean; text: string }
  | { t: 'range'; c1: number; r1: number; c2: number; r2: number; ok: boolean; text: string }
  | { t: 'err'; code: ErrorCode }
  | { t: 'un'; op: string; a: Node }
  | { t: 'bin'; op: string; a: Node; b: Node }
  | { t: 'call'; name: string; args: Node[] };

class Bad extends Error {}


/** The tree of the text after the `=`, or null when it does not parse. */
export function parseFormula(text: string): Node | null {
  const toks = tokenize(text);
  if (!toks) return null;
  let p = 0;
  const peek = (): Token | undefined => toks[p];
  const isOp = (...ops: string[]) => { const t = peek(); return t?.type === 'op' && ops.includes(t.op); };

  const refOf = (t: Extract<Token, { type: 'ref' }>) => t;

  function primary(): Node {
    const t = toks[p++];
    if (!t) throw new Bad();
    switch (t.type) {
      case 'num': return { t: 'num', v: t.value };
      case 'str': return { t: 'str', v: t.value };
      case 'bool': return { t: 'bool', v: t.value };
      case 'referr': return { t: 'err', code: '#REF' };
      case 'name': return { t: 'err', code: '#NAME' };
      case 'ref': {
        const a = refOf(t);
        if (peek()?.type === 'colon') {
          p++;
          const b = toks[p++];
          if (!b || b.type !== 'ref') throw new Bad();
          const c1 = Math.min(a.col, b.col), c2 = Math.max(a.col, b.col), r1 = Math.min(a.row, b.row), r2 = Math.max(a.row, b.row);
          const ok = a.valid && b.valid;
          return { t: 'range', c1, r1, c2, r2, ok, text: `${colName(c1)}${r1}:${colName(c2)}${r2}` };
        }
        return { t: 'ref', key: keyOf(a.col, a.row), ok: a.valid, text: `${colName(a.col)}${a.row}` };
      }
      case 'func': {
        if (toks[p++]?.type !== 'lp') throw new Bad();
        const args: Node[] = [];
        if (peek()?.type === 'rp') { p++; return { t: 'call', name: t.name, args }; }
        for (;;) {
          args.push(compare());
          const n = toks[p++];
          if (n?.type === 'rp') break;
          if (n?.type !== 'comma') throw new Bad();
        }
        return { t: 'call', name: t.name, args };
      }
      case 'lp': {
        const e = compare();
        if (toks[p++]?.type !== 'rp') throw new Bad();
        return e;
      }
      default: throw new Bad();
    }
  }
  function unary(): Node {
    if (isOp('-', '+')) { const op = (toks[p++] as { op: string }).op; return { t: 'un', op, a: unary() }; }
    return primary();
  }
  const left = (next: () => Node, ...ops: string[]) => () => {
    let a = next();
    while (isOp(...ops)) { const op = (toks[p++] as { op: string }).op; a = { t: 'bin', op, a, b: next() }; }
    return a;
  };
  const power = left(unary, '^');
  const mul = left(power, '*', '/');
  const add = left(mul, '+', '-');
  const concat = left(add, '&');
  const compare = left(concat, '=', '<>', '<', '<=', '>', '>=');

  try {
    const tree = compare();
    return p === toks.length ? tree : null;
  } catch (e) {
    if (e instanceof Bad) return null;
    throw e;
  }
}

/** The cells and ranges a tree names, in order of first appearance. */
export function names(tree: Node): { refs: number[]; ranges: { c1: number; r1: number; c2: number; r2: number }[]; order: string[] } {
  const refs: number[] = [];
  const ranges: { c1: number; r1: number; c2: number; r2: number }[] = [];
  const order: string[] = [];
  const walk = (n: Node) => {
    if (n.t === 'ref' && n.ok) { refs.push(n.key); if (!order.includes(n.text)) order.push(n.text); }
    else if (n.t === 'range' && n.ok) { ranges.push(n); if (!order.includes(n.text)) order.push(n.text); }
    else if (n.t === 'un') walk(n.a);
    else if (n.t === 'bin') { walk(n.a); walk(n.b); }
    else if (n.t === 'call') for (const a of n.args) walk(a);
  };
  walk(tree);
  return { refs, ranges, order };
}

export interface Match { start: number; end: number }
export interface Regex {
  test(text: string): boolean;
  search(text: string, from?: number): Match | null;
  findAll(text: string): Match[];
}

type Pred = (c: number) => boolean;
type Node =
  | { t: 'pred'; p: Pred }
  | { t: 'bol' }
  | { t: 'eol' }
  | { t: 'cat'; xs: Node[] }
  | { t: 'alt'; xs: Node[] }
  | { t: 'rep'; x: Node; min: number; max: number }; // max -1 = unbounded

const isDigit: Pred = (c) => c >= 48 && c <= 57;
const isWord: Pred = (c) => isDigit(c) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95;
const isSpace: Pred = (c) => c === 32 || c === 9 || c === 10 || c === 13;
const not = (p: Pred): Pred => (c) => !p(c);
const CLASSES: Record<string, Pred> = { d: isDigit, w: isWord, s: isSpace, D: not(isDigit), W: not(isWord), S: not(isSpace) };
const CTRL: Record<string, number> = { n: 10, t: 9, r: 13 };

function parse(src: string): Node {
  let i = 0;
  const fail = (m: string): never => { throw new SyntaxError(`${m} at ${i} in /${src}/`); };
  const escape = (): { pred?: Pred; ch?: number } => {
    i++; // the backslash
    if (i >= src.length) fail('trailing backslash');
    const c = src[i++];
    if (CLASSES[c]) return { pred: CLASSES[c] };
    return { ch: c in CTRL ? CTRL[c] : c.charCodeAt(0) };
  };
  const set = (): Node => {
    i++; // [
    const neg = src[i] === '^';
    if (neg) i++;
    const parts: Pred[] = [];
    let first = true;
    for (;;) {
      if (i >= src.length) fail('unclosed set');
      let c = src[i];
      if (c === ']' && !first) { i++; break; }
      first = false;
      let lo: number;
      if (c === '\\') { const e = escape(); if (e.pred) { parts.push(e.pred); continue; } lo = e.ch as number; } else { lo = c.charCodeAt(0); i++; }
      if (src[i] === '-' && i + 1 < src.length && src[i + 1] !== ']') {
        i++;
        c = src[i];
        let hi: number;
        if (c === '\\') { const e = escape(); if (e.pred) fail('class in a range'); hi = e.ch as number; } else { hi = c.charCodeAt(0); i++; }
        if (lo > hi) fail('range out of order');
        parts.push((x) => x >= lo && x <= hi);
      } else parts.push((x) => x === lo);
    }
    const any: Pred = (x) => parts.some((p) => p(x));
    return { t: 'pred', p: neg ? not(any) : any };
  };
  const count = (): { min: number; max: number } => {
    const m = /^\{(\d+)(,(\d*))?\}/.exec(src.slice(i));
    if (!m) return fail('bad {');
    const min = Number(m[1]);
    const max = m[2] === undefined ? min : m[3] === '' ? -1 : Number(m[3]);
    if (min > 1000 || max > 1000 || (max !== -1 && max < min)) fail('bad count');
    i += m[0].length;
    return { min, max };
  };
  const alt = (depth: number): Node => {
    const alts: Node[] = [];
    let cat: Node[] = [];
    let last: 'atom' | 'rep' | 'none' = 'none';
    for (;;) {
      if (i >= src.length) break;
      const c = src[i];
      if (c === '|') { i++; alts.push({ t: 'cat', xs: cat }); cat = []; last = 'none'; continue; }
      if (c === ')') { if (depth === 0) fail('unbalanced )'); break; }
      if (c === '*' || c === '+' || c === '?' || c === '{') {
        if (last !== 'atom') fail('nothing to repeat');
        let r: { min: number; max: number };
        if (c === '{') r = count(); else { i++; r = c === '*' ? { min: 0, max: -1 } : c === '+' ? { min: 1, max: -1 } : { min: 0, max: 1 }; }
        cat.push({ t: 'rep', x: cat.pop() as Node, ...r });
        last = 'rep';
        continue;
      }
      if (c === '(') { i++; const inner = alt(depth + 1); if (src[i] !== ')') fail('unbalanced ('); i++; cat.push(inner); last = 'atom'; continue; }
      if (c === '[') { cat.push(set()); last = 'atom'; continue; }
      if (c === '^' || c === '$') { i++; cat.push({ t: c === '^' ? 'bol' : 'eol' }); last = 'none'; continue; }
      if (c === '.') { i++; cat.push({ t: 'pred', p: (x) => x !== 10 }); last = 'atom'; continue; }
      if (c === '\\') { const e = escape(); const p = e.pred ?? ((ch: number) => (x: number) => x === ch)(e.ch as number); cat.push({ t: 'pred', p }); last = 'atom'; continue; }
      const code = c.charCodeAt(0); i++;
      cat.push({ t: 'pred', p: (x) => x === code }); last = 'atom';
    }
    alts.push({ t: 'cat', xs: cat });
    return alts.length === 1 ? alts[0] : { t: 'alt', xs: alts };
  };
  const tree = alt(0);
  return tree;
}

type Ins = { op: 'pred'; p: Pred } | { op: 'split'; a: number; b: number } | { op: 'jmp'; a: number } | { op: 'bol' } | { op: 'eol' } | { op: 'match' };

function compileProgram(tree: Node): Ins[] {
  const prog: Ins[] = [];
  const emit = (n: Node): void => {
    switch (n.t) {
      case 'pred': prog.push({ op: 'pred', p: n.p }); break;
      case 'bol': prog.push({ op: 'bol' }); break;
      case 'eol': prog.push({ op: 'eol' }); break;
      case 'cat': for (const x of n.xs) emit(x); break;
      case 'alt': {
        const jumps: number[] = [];
        n.xs.forEach((x, k) => {
          if (k < n.xs.length - 1) { const sp = prog.length; prog.push({ op: 'split', a: sp + 1, b: -1 }); emit(x); jumps.push(prog.length); prog.push({ op: 'jmp', a: -1 }); (prog[sp] as { b: number }).b = prog.length; } else emit(x);
        });
        for (const j of jumps) (prog[j] as { a: number }).a = prog.length;
        break;
      }
      case 'rep': {
        for (let k = 0; k < n.min; k++) emit(n.x);
        if (n.max === -1) { const sp = prog.length; prog.push({ op: 'split', a: sp + 1, b: -1 }); emit(n.x); prog.push({ op: 'jmp', a: sp }); (prog[sp] as { b: number }).b = prog.length; }
        else { const splits: number[] = []; for (let k = n.min; k < n.max; k++) { splits.push(prog.length); prog.push({ op: 'split', a: prog.length + 1, b: -1 }); emit(n.x); } for (const s of splits) (prog[s] as { b: number }).b = prog.length; }
        break;
      }
    }
  };
  emit(tree);
  prog.push({ op: 'match' });
  return prog;
}

export function compile(pattern: string): Regex {
  const prog = compileProgram(parse(pattern));
  const n = prog.length;
  // one pass over the text with all threads at once; each thread carries the index where its match started
  const run = (text: string, from: number, anchored: boolean): Match | null => {
    const len = text.length;
    let mark = new Int32Array(n).fill(-1);
    let cpc = new Int32Array(n); let cst = new Int32Array(n); let cn = 0;
    let npc = new Int32Array(n); let nst = new Int32Array(n); let nn = 0;
    const stack = new Int32Array(n + 1);
    const add = (pcs: Int32Array, sts: Int32Array, count: number, pc0: number, start: number, at: number, gen: number): number => {
      let sp = 0; stack[sp++] = pc0;
      while (sp) {
        const pc = stack[--sp];
        if (mark[pc] === gen) continue;
        mark[pc] = gen;
        const ins = prog[pc];
        if (ins.op === 'jmp') stack[sp++] = ins.a;
        else if (ins.op === 'split') { stack[sp++] = ins.b; stack[sp++] = ins.a; }
        else if (ins.op === 'bol') { if (at === 0) stack[sp++] = pc + 1; }
        else if (ins.op === 'eol') { if (at === len) stack[sp++] = pc + 1; }
        else { pcs[count] = pc; sts[count] = start; count++; }
      }
      return count;
    };
    let best: Match | null = null;
    let gen = 0;
    for (let i = from; ; i++) {
      // threads at position i are in (cpc, cst, cn) already closed over; seed a new start here
      if (best === null && (!anchored || i === from)) { gen = i * 2 + 1; /* a new mark generation for this position */ }
      if (best === null && (!anchored || i === from)) {
        // the marks of the threads carried over are in generation i*2+1 too (added with it), so a state is held once
        cn = add(cpc, cst, cn, 0, i, i, i * 2 + 1);
      }
      for (let k = 0; k < cn; k++) if (prog[cpc[k]].op === 'match') {
        const s = cst[k];
        if (best === null || s < best.start || (s === best.start && i > best.end)) best = { start: s, end: i };
      }
      if (i === len) break;
      if (cn === 0 && (best !== null || anchored)) break;
      const c = text.charCodeAt(i);
      nn = 0; const g2 = (i + 1) * 2 + 1;
      for (let k = 0; k < cn; k++) { const ins = prog[cpc[k]]; if (ins.op === 'pred' && ins.p(c) && (best === null || cst[k] <= best.start)) nn = add(npc, nst, nn, cpc[k] + 1, cst[k], i + 1, g2); }
      [cpc, npc] = [npc, cpc]; [cst, nst] = [nst, cst]; cn = nn;
    }
    return best;
  };
  const check = (text: string, from: number) => { if (!Number.isInteger(from) || from < 0 || from > text.length) throw new RangeError(`bad from ${from}`); };
  return {
    test(text) { const m = run(text, 0, true); return m !== null && m.end === text.length; },
    search(text, from = 0) { check(text, from); return run(text, from, false); },
    findAll(text) {
      const out: Match[] = [];
      for (let from = 0; from <= text.length;) { const m = run(text, from, false); if (!m) break; out.push(m); from = m.end === m.start ? m.end + 1 : m.end; }
      return out;
    },
  };
}

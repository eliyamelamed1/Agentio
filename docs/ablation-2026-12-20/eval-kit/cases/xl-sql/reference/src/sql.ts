export type Value = string | number | boolean | null;
export type Row = Record<string, Value>;
export class SqlError extends Error {
  constructor(message: string) { super(message); this.name = 'SqlError'; }
}
const fail = (m: string): never => { throw new SqlError(m); };

// ---------- tokens ----------
type Tok = { k: 'num' | 'str' | 'id' | 'op' | 'end'; v: string };
const KEYWORDS = new Set(['SELECT', 'DISTINCT', 'FROM', 'AS', 'INNER', 'LEFT', 'OUTER', 'JOIN', 'ON', 'WHERE', 'GROUP', 'BY', 'HAVING', 'ORDER', 'ASC', 'DESC', 'LIMIT', 'OFFSET', 'AND', 'OR', 'NOT', 'IS', 'NULL', 'LIKE', 'IN', 'BETWEEN', 'TRUE', 'FALSE']);
function lex(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    let m: RegExpExecArray | null;
    const rest = src.slice(i);
    if ((m = /^(\d+\.?\d*|\.\d+)/.exec(rest))) { out.push({ k: 'num', v: m[1] }); i += m[1].length; }
    else if (c === "'") { let j = i + 1; let s = ''; for (;;) { if (j >= src.length) fail('unclosed string'); if (src[j] === "'") { if (src[j + 1] === "'") { s += "'"; j += 2; continue; } break; } s += src[j++]; } out.push({ k: 'str', v: s }); i = j + 1; }
    else if ((m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(rest))) { out.push({ k: 'id', v: m[0] }); i += m[0].length; }
    else if ((m = /^(<=|>=|<>|!=|[=<>+\-*/%(),.;])/.exec(rest))) { out.push({ k: 'op', v: m[1] }); i += m[1].length; }
    else fail(`unexpected character ${c}`);
  }
  out.push({ k: 'end', v: '' });
  return out;
}

// ---------- syntax tree ----------
type Expr =
  | { t: 'lit'; v: Value }
  | { t: 'col'; table: string | null; name: string }
  | { t: 'bin'; op: string; l: Expr; r: Expr }
  | { t: 'not'; x: Expr }
  | { t: 'neg'; x: Expr }
  | { t: 'isnull'; x: Expr; neg: boolean }
  | { t: 'like'; x: Expr; p: Expr; neg: boolean }
  | { t: 'in'; x: Expr; list: Expr[]; neg: boolean }
  | { t: 'between'; x: Expr; lo: Expr; hi: Expr; neg: boolean }
  | { t: 'fn'; name: string; args: Expr[]; star: boolean; distinct: boolean };
interface TableRef { table: string; alias: string }
interface Join { kind: 'inner' | 'left'; ref: TableRef; on: Expr }
interface Item { star: string | null | undefined; expr?: Expr; as?: string } // star: undefined = not a star; null = all; string = table
interface Ast { distinct: boolean; items: Item[]; from: TableRef; joins: Join[]; where: Expr | null; groupBy: Expr[]; having: Expr | null; order: { e: Expr; desc: boolean }[]; limit: number | null; offset: number }
const AGG = new Set(['COUNT', 'SUM', 'AVG', 'MIN', 'MAX']);
const FUNCS: Record<string, number> = { COALESCE: -1, UPPER: 1, LOWER: 1, LENGTH: 1, ABS: 1 };

function parseQuery(src: string): Ast {
  const toks = lex(src);
  let p = 0;
  const peek = () => toks[p];
  const kw = (w: string) => peek().k === 'id' && peek().v.toUpperCase() === w;
  const op = (o: string) => peek().k === 'op' && peek().v === o;
  const eatKw = (w: string) => (kw(w) ? (p++, true) : false);
  const eatOp = (o: string) => (op(o) ? (p++, true) : false);
  const needKw = (w: string) => { if (!eatKw(w)) fail(`expected ${w}`); };
  const needOp = (o: string) => { if (!eatOp(o)) fail(`expected ${o}`); };
  const ident = (): string => { const t = peek(); if (t.k !== 'id' || KEYWORDS.has(t.v.toUpperCase())) return fail(`expected a name, got ${t.v || 'the end'}`); p++; return t.v; };
  const isName = () => peek().k === 'id' && !KEYWORDS.has(peek().v.toUpperCase());
  const int = (): number => { const t = peek(); if (t.k !== 'num' || !/^\d+$/.test(t.v)) return fail('expected a whole number'); p++; return Number(t.v); };

  const primary = (): Expr => {
    const t = peek();
    if (t.k === 'num') { p++; return { t: 'lit', v: Number(t.v) }; }
    if (t.k === 'str') { p++; return { t: 'lit', v: t.v }; }
    if (eatOp('(')) { const e = or(); needOp(')'); return e; }
    if (t.k === 'id') {
      const up = t.v.toUpperCase();
      if (up === 'NULL') { p++; return { t: 'lit', v: null }; }
      if (up === 'TRUE' || up === 'FALSE') { p++; return { t: 'lit', v: up === 'TRUE' }; }
      if (KEYWORDS.has(up)) return fail(`unexpected ${t.v}`);
      p++;
      if (eatOp('(')) {
        if (!(up in FUNCS) && !AGG.has(up)) fail(`unknown function ${t.v}`);
        if (eatOp('*')) { needOp(')'); if (up !== 'COUNT') fail('only COUNT takes *'); return { t: 'fn', name: up, args: [], star: true, distinct: false }; }
        const distinct = AGG.has(up) && eatKw('DISTINCT');
        const args: Expr[] = [];
        if (!op(')')) { do args.push(or()); while (eatOp(',')); }
        needOp(')');
        const want = AGG.has(up) ? 1 : FUNCS[up];
        if (distinct && up !== 'COUNT') fail('DISTINCT only in COUNT');
        if (want >= 0 ? args.length !== want : args.length < 1) fail(`wrong number of arguments for ${up}`);
        return { t: 'fn', name: up, args, star: false, distinct };
      }
      if (eatOp('.')) return { t: 'col', table: t.v, name: ident() };
      return { t: 'col', table: null, name: t.v };
    }
    return fail(`unexpected ${t.v || 'end of query'}`);
  };
  const unary = (): Expr => (eatOp('-') ? { t: 'neg', x: unary() } : primary());
  const mul = (): Expr => { let l = unary(); while (op('*') || op('/') || op('%')) { const o = toks[p++].v; l = { t: 'bin', op: o, l, r: unary() }; } return l; };
  const add = (): Expr => { let l = mul(); while (op('+') || op('-')) { const o = toks[p++].v; l = { t: 'bin', op: o, l, r: mul() }; } return l; };
  const cmp = (): Expr => {
    let l = add();
    for (;;) {
      if (['=', '<>', '!=', '<', '<=', '>', '>='].some(op)) { const o = toks[p++].v; l = { t: 'bin', op: o === '!=' ? '<>' : o, l, r: add() }; continue; }
      if (eatKw('IS')) { const neg = eatKw('NOT'); needKw('NULL'); l = { t: 'isnull', x: l, neg }; continue; }
      const save = p;
      const neg = eatKw('NOT');
      if (eatKw('LIKE')) { l = { t: 'like', x: l, p: add(), neg }; continue; }
      if (eatKw('IN')) { needOp('('); const list: Expr[] = []; do list.push(or()); while (eatOp(',')); needOp(')'); l = { t: 'in', x: l, list, neg }; continue; }
      if (eatKw('BETWEEN')) { const lo = add(); needKw('AND'); const hi = add(); l = { t: 'between', x: l, lo, hi, neg }; continue; }
      p = save;
      return l;
    }
  };
  const not = (): Expr => (eatKw('NOT') ? { t: 'not', x: not() } : cmp());
  const and = (): Expr => { let l = not(); while (eatKw('AND')) l = { t: 'bin', op: 'AND', l, r: not() }; return l; };
  function or(): Expr { let l = and(); while (eatKw('OR')) l = { t: 'bin', op: 'OR', l, r: and() }; return l; }
  const tableRef = (): TableRef => { const table = ident(); eatKw('AS'); const alias = isName() ? ident() : table; return { table, alias }; };

  needKw('SELECT');
  const distinct = eatKw('DISTINCT');
  const items: Item[] = [];
  do {
    if (eatOp('*')) { items.push({ star: null }); continue; }
    if (isName() && toks[p + 1].v === '.' && toks[p + 2].v === '*') { const t = ident(); p += 2; items.push({ star: t }); continue; }
    const expr = or();
    items.push({ star: undefined, expr, as: eatKw('AS') ? ident() : undefined });
  } while (eatOp(','));
  needKw('FROM');
  const from = tableRef();
  const joins: Join[] = [];
  for (;;) {
    let kind: 'inner' | 'left' = 'inner';
    if (eatKw('LEFT')) { kind = 'left'; eatKw('OUTER'); needKw('JOIN'); } else if (eatKw('INNER')) needKw('JOIN'); else if (!eatKw('JOIN')) break;
    const ref = tableRef(); needKw('ON'); joins.push({ kind, ref, on: or() });
  }
  const where = eatKw('WHERE') ? or() : null;
  const groupBy: Expr[] = [];
  if (eatKw('GROUP')) { needKw('BY'); do groupBy.push(or()); while (eatOp(',')); }
  const having = eatKw('HAVING') ? or() : null;
  const order: { e: Expr; desc: boolean }[] = [];
  if (eatKw('ORDER')) { needKw('BY'); do { const e = or(); const desc = eatKw('DESC'); if (!desc) eatKw('ASC'); order.push({ e, desc }); } while (eatOp(',')); }
  let limit: number | null = null; let offset = 0;
  if (eatKw('LIMIT')) { limit = int(); if (eatKw('OFFSET')) offset = int(); }
  eatOp(';');
  if (peek().k !== 'end') fail(`unexpected ${peek().v}`);
  return { distinct, items, from, joins, where, groupBy, having, order, limit, offset };
}

// ---------- evaluation ----------
interface Scope { alias: string; table: string; cols: string[] }
type Tuple = (Row | null)[];
const typeOf = (v: Exclude<Value, null>) => typeof v;

function compareValues(a: Value, b: Value): number | null { // null when either is null
  if (a === null || b === null) return null;
  if (typeOf(a) !== typeOf(b)) return fail('comparison of different types');
  if (typeof a === 'boolean') return Number(a) - Number(b);
  return a < b ? -1 : a > b ? 1 : 0;
}
const likeRegex = (p: string): RegExp => new RegExp(`^${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '[\\s\\S]*').replace(/_/g, '[\\s\\S]')}$`);
const truth = (v: Value): boolean | null => (v === null ? null : typeof v === 'boolean' ? v : fail('not a boolean'));

const hasAgg = (e: Expr): boolean => {
  switch (e.t) {
    case 'fn': return AGG.has(e.name) || e.args.some(hasAgg);
    case 'bin': return hasAgg(e.l) || hasAgg(e.r);
    case 'not': case 'neg': case 'isnull': return hasAgg(e.x);
    case 'like': return hasAgg(e.x) || hasAgg(e.p);
    case 'in': return hasAgg(e.x) || e.list.some(hasAgg);
    case 'between': return hasAgg(e.x) || hasAgg(e.lo) || hasAgg(e.hi);
    default: return false;
  }
};

export function query(tables: Record<string, Row[]>, sql: string): Row[] {
  const ast = parseQuery(sql);
  const scopes: Scope[] = [];
  const addScope = (r: TableRef) => {
    const rows = Object.hasOwn(tables, r.table) ? tables[r.table] : fail(`no table ${r.table}`);
    const cols: string[] = [];
    for (const row of rows) for (const k of Object.keys(row)) if (!cols.includes(k)) cols.push(k);
    if (scopes.some((s) => s.alias === r.alias)) fail(`alias ${r.alias} used twice`);
    scopes.push({ alias: r.alias, table: r.table, cols });
    return rows;
  };
  const resolve = (e: { table: string | null; name: string }, limit = scopes.length): [number, string] => {
    const hits: number[] = [];
    scopes.slice(0, limit).forEach((s, i) => { if ((e.table === null || e.table === s.alias) && s.cols.includes(e.name)) hits.push(i); });
    if (e.table !== null && !scopes.slice(0, limit).some((s) => s.alias === e.table)) fail(`no table ${e.table}`);
    if (hits.length !== 1) fail(hits.length ? `ambiguous column ${e.name}` : `no column ${e.name}`);
    return [hits[0], e.name];
  };
  // check names in an expression against the first `limit` scopes
  const check = (e: Expr, limit: number): void => {
    switch (e.t) {
      case 'col': resolve(e, limit); break;
      case 'fn': e.args.forEach((a) => check(a, limit)); break;
      case 'bin': check(e.l, limit); check(e.r, limit); break;
      case 'not': case 'neg': case 'isnull': check(e.x, limit); break;
      case 'like': check(e.x, limit); check(e.p, limit); break;
      case 'in': check(e.x, limit); e.list.forEach((a) => check(a, limit)); break;
      case 'between': check(e.x, limit); check(e.lo, limit); check(e.hi, limit); break;
      default: break;
    }
  };

  const baseRows = addScope(ast.from);
  let tuples: Tuple[] = baseRows.map((r) => [r]);
  const ev = (e: Expr, tuple: Tuple, group: Tuple[] | null): Value => {
    switch (e.t) {
      case 'lit': return e.v;
      case 'col': { const cached = (e as { _r?: [number, string] })._r; const [i, n] = cached ?? ((e as { _r?: [number, string] })._r = resolve(e)); const row = tuple[i]; return row && n in row ? row[n] : null; }
      case 'neg': { const v = ev(e.x, tuple, group); return v === null ? null : typeof v === 'number' ? -v : fail('not a number'); }
      case 'not': { const v = truth(ev(e.x, tuple, group)); return v === null ? null : !v; }
      case 'isnull': return (ev(e.x, tuple, group) === null) !== e.neg;
      case 'bin': {
        if (e.op === 'AND' || e.op === 'OR') {
          const l = truth(ev(e.l, tuple, group)); const r = truth(ev(e.r, tuple, group));
          if (e.op === 'AND') return l === false || r === false ? false : l === null || r === null ? null : true;
          return l === true || r === true ? true : l === null || r === null ? null : false;
        }
        const l = ev(e.l, tuple, group); const r = ev(e.r, tuple, group);
        if (['+', '-', '*', '/', '%'].includes(e.op)) {
          if (l === null || r === null) { if ((l !== null && typeof l !== 'number') || (r !== null && typeof r !== 'number')) fail('not a number'); return null; }
          if (typeof l !== 'number' || typeof r !== 'number') return fail('not a number');
          switch (e.op) { case '+': return l + r; case '-': return l - r; case '*': return l * r; case '/': return r === 0 ? null : l / r; default: return r === 0 ? null : l % r; }
        }
        const c = compareValues(l, r);
        if (c === null) return null;
        switch (e.op) { case '=': return c === 0; case '<>': return c !== 0; case '<': return c < 0; case '<=': return c <= 0; case '>': return c > 0; default: return c >= 0; }
      }
      case 'like': {
        const x = ev(e.x, tuple, group); const pt = ev(e.p, tuple, group);
        if ((x !== null && typeof x !== 'string') || (pt !== null && typeof pt !== 'string')) fail('LIKE needs strings');
        if (x === null || pt === null) return null;
        return likeRegex(pt as string).test(x as string) !== e.neg;
      }
      case 'in': {
        const x = ev(e.x, tuple, group);
        let res: boolean | null = false;
        const vals = e.list.map((a) => ev(a, tuple, group));
        if (x === null) return null;
        for (const v of vals) { const c = compareValues(x, v); if (c === null) res = res === true ? true : null; else if (c === 0) { res = true; break; } }
        return res === null ? null : res !== e.neg;
      }
      case 'between': {
        const x = ev(e.x, tuple, group); const lo = ev(e.lo, tuple, group); const hi = ev(e.hi, tuple, group);
        const a = compareValues(x, lo); const b = compareValues(x, hi);
        const l = a === null ? null : a >= 0; const h = b === null ? null : b <= 0;
        const r = l === false || h === false ? false : l === null || h === null ? null : true;
        return r === null ? null : r !== e.neg;
      }
      case 'fn': {
        if (AGG.has(e.name)) {
          if (!group) return fail(`aggregate ${e.name} not allowed here`);
          if (e.star) return group.length;
          if (e.args.some(hasAgg)) fail('nested aggregate');
          let vals = group.map((t) => ev(e.args[0], t, null)).filter((v) => v !== null) as Exclude<Value, null>[];
          if (e.distinct) vals = [...new Map(vals.map((v) => [`${typeof v}:${v}`, v])).values()];
          if (e.name === 'COUNT') return vals.length;
          if (!vals.length) return null;
          if (e.name === 'SUM' || e.name === 'AVG') { if (vals.some((v) => typeof v !== 'number')) fail('not a number'); const s = (vals as number[]).reduce((a, b) => a + b, 0); return e.name === 'SUM' ? s : s / vals.length; }
          let best = vals[0];
          for (const v of vals) { const c = compareValues(v, best) as number; if (e.name === 'MIN' ? c < 0 : c > 0) best = v; }
          return best;
        }
        const a = e.args.map((x) => ev(x, tuple, group));
        if (e.name === 'COALESCE') return a.find((v) => v !== null) ?? null;
        if (a[0] === null) return null;
        if (e.name === 'ABS') return typeof a[0] === 'number' ? Math.abs(a[0]) : fail('not a number');
        if (typeof a[0] !== 'string') return fail('not a string');
        return e.name === 'UPPER' ? a[0].toUpperCase() : e.name === 'LOWER' ? a[0].toLowerCase() : a[0].length;
      }
    }
  };

  // joins
  ast.joins.forEach((j) => {
    const rightRows = addScope(j.ref);
    const k = scopes.length;
    check(j.on, k);
    if (hasAgg(j.on)) fail('aggregate in ON');
    const on = j.on;
    // an equality between a left column and a right column, at the top level of ANDs, is hashed
    const conj: Expr[] = [];
    const split = (e: Expr) => { if (e.t === 'bin' && e.op === 'AND') { split(e.l); split(e.r); } else conj.push(e); };
    split(on);
    let key: { l: Expr; r: Expr } | null = null;
    for (const c of conj) {
      if (c.t === 'bin' && c.op === '=' && c.l.t === 'col' && c.r.t === 'col') {
        const li = resolve(c.l, k)[0]; const ri = resolve(c.r, k)[0];
        if (li < k - 1 && ri === k - 1) { key = { l: c.l, r: c.r }; break; }
        if (ri < k - 1 && li === k - 1) { key = { l: c.r, r: c.l }; break; }
      }
    }
    const out: Tuple[] = [];
    let index: Map<string, Row[]> | null = null;
    if (key) {
      index = new Map();
      const rn = resolve(key.r, k)[1];
      for (const r of rightRows) { const v = r[rn] ?? null; if (v === null) continue; const h = `${typeof v}:${v}`; const a = index.get(h); if (a) a.push(r); else index.set(h, [r]); }
    }
    for (const t of tuples) {
      let hit = false;
      let cands: Row[] = rightRows;
      if (key && index) { const v = ev(key.l, t, null); cands = v === null ? [] : index.get(`${typeof v}:${v}`) ?? []; }
      for (const r of cands) { const nt = [...t, r]; if (truth(ev(on, nt, null)) === true) { out.push(nt); hit = true; } }
      if (!hit && j.kind === 'left') out.push([...t, null]);
    }
    tuples = out;
  });

  // names in the rest of the query
  const grouped = ast.groupBy.length > 0 || ast.items.some((i) => i.expr && hasAgg(i.expr)) || (ast.having !== null && hasAgg(ast.having)) || ast.order.some((o) => hasAgg(o.e));
  // output columns
  interface Out { name: string; expr: Expr }
  const outs: Out[] = [];
  for (const it of ast.items) {
    if (it.star !== undefined) {
      scopes.forEach((s) => { if (it.star === null || it.star === s.alias) s.cols.forEach((c) => outs.push({ name: c, expr: { t: 'col', table: s.alias, name: c } })); });
      if (it.star !== null && !scopes.some((s) => s.alias === it.star)) fail(`no table ${it.star}`);
    } else {
      const e = it.expr as Expr;
      if (!it.as && e.t !== 'col') fail('an expression needs AS');
      outs.push({ name: it.as ?? (e as { name: string }).name, expr: e });
    }
  }
  if (new Set(outs.map((o) => o.name)).size !== outs.length) fail('duplicate output column');
  outs.forEach((o) => check(o.expr, scopes.length));
  if (ast.where) { check(ast.where, scopes.length); if (hasAgg(ast.where)) fail('aggregate in WHERE'); }
  ast.groupBy.forEach((g) => { if (g.t !== 'col') fail('GROUP BY takes columns'); check(g, scopes.length); });
  if (ast.having) check(ast.having, scopes.length);
  const outNames = new Map(outs.map((o) => [o.name, o]));
  const orderKey = (e: Expr): Expr => { if (e.t === 'col' && e.table === null && outNames.has(e.name)) return (outNames.get(e.name) as Out).expr; if (ast.distinct) fail('ORDER BY with DISTINCT may only name output columns'); check(e, scopes.length); return e; };
  const orderExprs = ast.order.map((o) => orderKey(o.e));

  if (ast.where) { const w = ast.where; tuples = tuples.filter((t) => truth(ev(w, t, null)) === true); }

  // groups: [representative tuple, tuples]
  const empty: Tuple = scopes.map(() => null);
  let groups: { rep: Tuple; rows: Tuple[] }[];
  const gcols = ast.groupBy.map((g) => resolve(g as { table: string | null; name: string }));
  if (grouped) {
    const m = new Map<string, { rep: Tuple; rows: Tuple[] }>();
    for (const t of tuples) {
      const k = JSON.stringify(gcols.map(([i, n]) => { const v = t[i] ? (t[i] as Row)[n] ?? null : null; return v === null ? null : [typeof v, v]; }));
      const g = m.get(k);
      if (g) g.rows.push(t); else m.set(k, { rep: t, rows: [t] });
    }
    groups = [...m.values()];
    if (!ast.groupBy.length && !groups.length) groups = [{ rep: empty, rows: [] }];
    // a bare column must be a GROUP BY column
    const bare = (e: Expr): void => {
      switch (e.t) {
        case 'col': { const [i, n] = resolve(e); if (!gcols.some(([gi, gn]) => gi === i && gn === n)) fail(`column ${n} must be in GROUP BY or inside an aggregate`); break; }
        case 'fn': if (!AGG.has(e.name)) e.args.forEach(bare); break;
        case 'bin': bare(e.l); bare(e.r); break;
        case 'not': case 'neg': case 'isnull': bare(e.x); break;
        case 'like': bare(e.x); bare(e.p); break;
        case 'in': bare(e.x); e.list.forEach(bare); break;
        case 'between': bare(e.x); bare(e.lo); bare(e.hi); break;
        default: break;
      }
    };
    outs.forEach((o) => bare(o.expr)); if (ast.having) bare(ast.having); orderExprs.forEach(bare);
  } else groups = tuples.map((t) => ({ rep: t, rows: [t] }));
  const evg = (e: Expr, g: { rep: Tuple; rows: Tuple[] }) => ev(e, g.rep, grouped ? g.rows : null);
  if (ast.having) { const h = ast.having; groups = groups.filter((g) => truth(evg(h, g)) === true); }

  type R = { row: Row; keys: Value[] };
  let result: R[] = groups.map((g) => ({ row: Object.fromEntries(outs.map((o) => [o.name, evg(o.expr, g)])), keys: orderExprs.map((e) => evg(e, g)) }));
  if (ast.distinct) { const seen = new Set<string>(); result = result.filter((r) => { const k = JSON.stringify(outs.map((o) => { const v = r.row[o.name]; return v === null ? null : [typeof v, v]; })); if (seen.has(k)) return false; seen.add(k); return true; }); }
  if (ast.order.length) {
    const sortCmp = (a: R, b: R): number => {
      for (let i = 0; i < ast.order.length; i++) {
        const x = a.keys[i]; const y = b.keys[i];
        let c: number;
        if (x === null || y === null) c = x === y ? 0 : x === null ? -1 : 1; else c = compareValues(x, y) as number;
        if (c !== 0) return ast.order[i].desc ? -c : c;
      }
      return 0;
    };
    result = result.map((r, i) => ({ r, i })).sort((a, b) => sortCmp(a.r, b.r) || a.i - b.i).map((x) => x.r);
  }
  const from = ast.offset;
  const to = ast.limit === null ? undefined : from + ast.limit;
  return result.slice(from, to).map((r) => r.row);
}

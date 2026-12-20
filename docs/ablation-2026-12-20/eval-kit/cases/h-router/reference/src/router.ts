export interface Router<T> {
  add(pattern: string, value: T): void;
  match(url: string): { value: T; params: Record<string, string> } | null;
  size(): number;
}
interface Entry<T> { value: T; names: string[] }
interface Node<T> { statics: Map<string, Node<T>>; param: Node<T> | null; wild: Entry<T> | null; leaf: Entry<T> | null }
const makeNode = <T>(): Node<T> => ({ statics: new Map(), param: null, wild: null, leaf: null });
const NAME = /^[A-Za-z0-9_]+$/;

function segmentsOf(path: string): string[] {
  const body = path.endsWith('/') ? path.slice(0, -1) : path;
  return body === '' ? [] : body.slice(1).split('/');
}
const decode = (s: string): string => { try { return decodeURIComponent(s); } catch { return s; } };

function validate(pattern: string): string[] {
  if (!pattern.startsWith('/')) throw new Error('a pattern starts with /');
  const segs = segmentsOf(pattern);
  const seen = new Set<string>();
  segs.forEach((s, i) => {
    if (s === '') throw new Error('empty segment');
    if (s === '*' && i !== segs.length - 1) throw new Error('a wildcard is last');
    if (s.startsWith(':')) {
      const name = s.slice(1);
      if (!NAME.test(name)) throw new Error(`bad parameter name ${s}`);
      if (seen.has(name)) throw new Error(`parameter ${name} used twice`);
      seen.add(name);
    }
  });
  return segs;
}

export function createRouter<T>(): Router<T> {
  const root = makeNode<T>();
  let count = 0;
  return {
    add(pattern, value) {
      const segs = validate(pattern);
      const names = segs.filter((s) => s.startsWith(':')).map((s) => s.slice(1));
      const wild = segs[segs.length - 1] === '*';
      const walk = wild ? segs.slice(0, -1) : segs;
      // look first, create after: a clash must leave the tree as it was
      let cur: Node<T> | null = root;
      for (const s of walk) { if (!cur) break; cur = s.startsWith(':') ? cur.param : (cur.statics.get(s) ?? null); }
      if (cur && (wild ? cur.wild : cur.leaf)) throw new Error(`${pattern} has the same shape as a pattern already added`);
      let at = root;
      for (const s of walk) {
        if (s.startsWith(':')) { at.param ??= makeNode<T>(); at = at.param; }
        else { let next = at.statics.get(s); if (!next) { next = makeNode<T>(); at.statics.set(s, next); } at = next; }
      }
      if (wild) at.wild = { value, names }; else at.leaf = { value, names };
      count++;
    },
    match(url) {
      let u = url;
      const q = u.indexOf('?'); if (q >= 0) u = u.slice(0, q);
      const h = u.indexOf('#'); if (h >= 0) u = u.slice(0, h);
      if (!u.startsWith('/')) return null;
      const segs = segmentsOf(u);
      if (segs.includes('')) return null;
      const vals: string[] = [];
      const go = (n: Node<T>, i: number): { entry: Entry<T>; rest?: string; vals: string[] } | null => {
        if (i === segs.length) return n.leaf ? { entry: n.leaf, vals: vals.slice() } : null;
        const s = segs[i];
        const st = n.statics.get(s);
        if (st) { const r = go(st, i + 1); if (r) return r; }
        if (n.param) { vals.push(decode(s)); const r = go(n.param, i + 1); if (r) return r; vals.pop(); }
        if (n.wild) return { entry: n.wild, rest: segs.slice(i).join('/'), vals: vals.slice() };
        return null;
      };
      const hit = go(root, 0);
      if (!hit) return null;
      const params: Record<string, string> = {};
      hit.entry.names.forEach((name, k) => { params[name] = hit.vals[k]; });
      if (hit.rest !== undefined) params['*'] = hit.rest;
      return { value: hit.entry.value, params };
    },
    size() { return count; },
  };
}

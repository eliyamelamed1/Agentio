import { ConflictError, NotFoundError } from './errors.ts';
import { type Doc, type Filter, type Query, checkPaging, indexable, matches, order, validate, getPath } from './query.ts';

export type Change = { type: 'insert' | 'update' | 'remove' | 'soft-remove' | 'restore'; coll: string; id: string };
export type CollectionOpts = { indexes?: string[]; ttlField?: string };
type Row = { doc: Doc; seq: number; deleted?: number };
type Coll = { rows: Map<string, Row>; counter: number; seq: number; indexes: string[]; ttlField?: string; idx: Map<string, Map<string, Set<string>>> };

const keyOf = (v: unknown) => (v === undefined || v === null ? 'n' : typeof v === 'string' ? 's' + v : typeof v === 'number' ? 'd' + v : 'b' + v);
const isPlain = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export function createStore(now: () => number) {
    const colls = new Map<string, Coll>();
  const listeners: ((c: Change) => void)[] = [];
  let undo: (() => void)[] | undefined;
  let pending: Change[] = [];

  const need = (name: string): Coll => { const c = colls.get(name); if (!c) throw new NotFoundError('no collection ' + name); return c; };
  const emit = (c: Change) => {
    if (undo) { pending.push(c); return; }
    for (const l of listeners) { try { l(c); } catch { /* a listener must not break the store */ } }
  };
  const record = (fn: () => void) => { if (undo) undo.push(fn); };

  // the one place that keeps indexes right
  function indexAdd(c: Coll, doc: Doc) {
    for (const f of c.indexes) {
      const k = keyOf(getPath(doc, f));
      let m = c.idx.get(f)!.get(k);
      if (!m) { m = new Set(); c.idx.get(f)!.set(k, m); }
      m.add(doc.id);
    }
  }
  function indexDel(c: Coll, doc: Doc) {
    for (const f of c.indexes) c.idx.get(f)!.get(keyOf(getPath(doc, f)))?.delete(doc.id);
  }
  function put(c: Coll, row: Row | undefined, before: Doc | undefined, doc: Doc | undefined, id: string, seq: number, deleted?: number) {
    if (before) indexDel(c, before);
    if (doc) { indexAdd(c, doc); c.rows.set(id, deleted === undefined ? { doc, seq } : { doc, seq, deleted }); } else c.rows.delete(id);
    void row;
  }

  const store = {
    createCollection(name: string, opts: CollectionOpts = {}) {
      if (colls.has(name)) throw new ConflictError('collection exists: ' + name);
      const indexes = [...(opts.indexes ?? [])];
      colls.set(name, { rows: new Map(), counter: 0, seq: 0, indexes, ttlField: opts.ttlField, idx: new Map(indexes.map((f) => [f, new Map()])) });
    },
    collectionInfo(name: string) { const c = need(name); return { indexes: [...c.indexes], ttlField: c.ttlField }; },
    collections() { return [...colls.keys()]; },
    insert(name: string, doc: Record<string, unknown>): Doc {
      const c = need(name);
      if (!isPlain(doc)) throw new TypeError('document must be a plain object');
      if (doc.id !== undefined && (typeof doc.id !== 'string' || doc.id === '')) throw new TypeError('id must be a non-empty string');
      const savedCounter = c.counter;
      let id = doc.id as string | undefined;
      if (id === undefined) { do { c.counter++; id = 'd' + c.counter; } while (c.rows.has(id)); }
      else if (c.rows.has(id)) throw new ConflictError('id in use: ' + id);
      const stored = { ...structuredClone(doc), id, _v: 1 } as Doc;
      const seq = ++c.seq;
      put(c, undefined, undefined, stored, id, seq);
      record(() => { put(c, undefined, stored, undefined, id!, seq); c.counter = savedCounter; c.seq = seq - 1; });
      emit({ type: 'insert', coll: name, id });
      return structuredClone(stored);
    },
    get(name: string, id: string, o: { includeDeleted?: boolean } = {}): Doc | undefined { const r = need(name).rows.get(id); return r && (o.includeDeleted || r.deleted === undefined) ? structuredClone(r.doc) : undefined; },
    update(name: string, id: string, patch: Record<string, unknown>, expectedVersion?: number): Doc {
      const c = need(name);
      const r = c.rows.get(id);
      if (!r || r.deleted !== undefined) throw new NotFoundError('no document ' + id);
      if (expectedVersion !== undefined && expectedVersion !== r.doc._v) throw new ConflictError('version mismatch');
      const { id: _i, _v: _x, ...rest } = patch;
      const next = { ...r.doc, ...structuredClone(rest), id, _v: r.doc._v + 1 } as Doc;
      const old = r.doc;
      put(c, r, old, next, id, r.seq, r.deleted);
      record(() => put(c, undefined, next, old, id, r.seq, r.deleted));
      emit({ type: 'update', coll: name, id });
      return structuredClone(next);
    },
    remove(name: string, id: string): boolean {
      const c = need(name);
      const r = c.rows.get(id);
      if (!r) return false;
      put(c, r, r.doc, undefined, id, r.seq);
      record(() => put(c, undefined, undefined, r.doc, id, r.seq, r.deleted));
      emit({ type: 'remove', coll: name, id });
      return true;
    },
    softRemove(name: string, id: string): boolean {
      const r = need(name).rows.get(id);
      if (!r || r.deleted !== undefined) return false;
      r.deleted = now();
      record(() => { r.deleted = undefined; });
      emit({ type: 'soft-remove', coll: name, id });
      return true;
    },
    restore(name: string, id: string): Doc {
      const r = need(name).rows.get(id);
      if (!r || r.deleted === undefined) throw new NotFoundError('not deleted: ' + id);
      const at = r.deleted;
      r.deleted = undefined;
      record(() => { r.deleted = at; });
      emit({ type: 'restore', coll: name, id });
      return structuredClone(r.doc);
    },
    purgeDeleted(olderThanMs: number): number {
      let n = 0;
      for (const [name, c] of colls) for (const [id, r] of [...c.rows]) if (r.deleted !== undefined && now() - r.deleted >= olderThanMs) { store.remove(name, id); n++; }
      return n;
    },
    find(name: string, q: Query = {}, o: { includeDeleted?: boolean } = {}): Doc[] {
      const c = need(name);
      const f: Filter = q.filter ?? {};
      validate(f);
      checkPaging(q);
      const plan = indexable(f, c.indexes);
      let rows: Row[] = [];
      if (plan) {
        const seen = new Set<string>();
        for (const v of plan.values) for (const id of c.idx.get(plan.field)!.get(keyOf(v)) ?? []) seen.add(id);
        for (const id of seen) { const r = c.rows.get(id)!; if ((o.includeDeleted || r.deleted === undefined) && matches(r.doc, f)) rows.push(r); }
        rows.sort((a, b) => a.seq - b.seq);
      } else for (const r of c.rows.values()) if ((o.includeDeleted || r.deleted === undefined) && matches(r.doc, f)) rows.push(r);
      rows.sort((a, b) => a.seq - b.seq);
      const docs = order(rows, q);
      const off = q.offset ?? 0;
      return docs.slice(off, q.limit === undefined ? undefined : off + q.limit).map((d) => structuredClone(d));
    },
    count(name: string, filter: Filter = {}): number { return store.find(name, { filter }).length; },
    transaction<T>(fn: (tx: typeof store) => T): T {
      if (undo) throw new Error('nested transaction');
      undo = []; pending = [];
      try {
        const out = fn(store);
        const events = pending; undo = undefined; pending = [];
        for (const e of events) emit(e);
        return out;
      } catch (e) {
        const log = undo!; undo = undefined; pending = [];
        for (let i = log.length - 1; i >= 0; i--) log[i]();
        throw e;
      }
    },
    onChange(l: (c: Change) => void) { listeners.push(l); },
  };
  return store;
}
export type Store = ReturnType<typeof createStore>;

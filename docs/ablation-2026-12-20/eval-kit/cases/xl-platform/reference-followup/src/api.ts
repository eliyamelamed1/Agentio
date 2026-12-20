import { type Action, type Role, can } from './access.ts';
import { ConflictError, NotFoundError, QueryError } from './errors.ts';
import type { Store } from './store.ts';
import type { Jobs } from './jobs.ts';

export type Req = { user: string; method: string; path: string; body?: unknown };
export type Res = { status: number; body: unknown };
type Ctx = { user: string; role: Role; params: string[]; body: unknown; store: Store; jobs: Jobs };
type Route = { method: string; re: RegExp; action: Action; run: (c: Ctx) => Res };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
class BadRequest extends Error {}
class Forbidden extends Error {}

/** Editors change only what they own; admins change anything. */
function mayChange(role: Role, user: string, doc: { _owner?: unknown }): void {
  if (role !== 'admin' && doc._owner !== user) throw new Forbidden('not the owner');
}
const withoutOwner = (patch: Record<string, unknown>) => { const { _owner: _o, ...rest } = patch; return rest; };
const bad = (m: string): never => { throw new BadRequest(m); };

function applyOp(tx: Store, op: unknown, who: { user: string; role: Role }): unknown {
  if (!isObj(op) || typeof op.coll !== 'string') return bad('bad op');
  if (op.op === 'insert') return tx.insert(op.coll, { ...(isObj(op.doc) ? op.doc : (op.doc as never)), _owner: who.user });
  if (typeof op.id !== 'string') return bad('bad op');
  if (op.op === 'update') {
    if (!isObj(op.patch)) return bad('bad patch');
    const cur = tx.get(op.coll, op.id);
    if (cur) mayChange(who.role, who.user, cur);
    return tx.update(op.coll, op.id, withoutOwner(op.patch));
  }
  if (op.op === 'remove') {
    const cur = tx.get(op.coll, op.id);
    if (!cur) throw new NotFoundError('no document ' + op.id);
    mayChange(who.role, who.user, cur);
    tx.softRemove(op.coll, op.id);
    return true;
  }
  return bad('unknown op');
}

const ROUTES: Route[] = [
  { method: 'POST', re: /^\/collections$/, action: 'admin', run: (c) => {
    const b = c.body;
    if (!isObj(b) || typeof b.name !== 'string' || b.name === '') return bad('name needed');
    if (b.indexes !== undefined && !(Array.isArray(b.indexes) && b.indexes.every((x) => typeof x === 'string'))) return bad('indexes');
    if (b.ttlField !== undefined && typeof b.ttlField !== 'string') return bad('ttlField');
    c.store.createCollection(b.name, { indexes: b.indexes as string[] | undefined, ttlField: b.ttlField as string | undefined });
    return { status: 201, body: { name: b.name } };
  } },
  { method: 'POST', re: /^\/c\/([^/]+)$/, action: 'write', run: (c) => {
    c.store.collectionInfo(c.params[0]);
    if (!isObj(c.body)) return bad('document must be an object');
    return { status: 201, body: c.store.insert(c.params[0], { ...c.body, _owner: c.user }) };
  } },
  { method: 'GET', re: /^\/c\/([^/]+)\/([^/]+)$/, action: 'read', run: (c) => {
    c.store.collectionInfo(c.params[0]);
    const d = c.store.get(c.params[0], c.params[1]);
    if (!d) throw new NotFoundError('no document');
    return { status: 200, body: d };
  } },
  { method: 'PATCH', re: /^\/c\/([^/]+)\/([^/]+)$/, action: 'write', run: (c) => {
    c.store.collectionInfo(c.params[0]);
    const b = c.body;
    if (!isObj(b) || !isObj(b.patch)) return bad('patch needed');
    if (b.expectedVersion !== undefined && typeof b.expectedVersion !== 'number') return bad('expectedVersion');
    const cur = c.store.get(c.params[0], c.params[1]);
    if (!cur) throw new NotFoundError('no document');
    mayChange(c.role, c.user, cur);
    return { status: 200, body: c.store.update(c.params[0], c.params[1], withoutOwner(b.patch), b.expectedVersion as number | undefined) };
  } },
  { method: 'DELETE', re: /^\/c\/([^/]+)\/([^/]+)$/, action: 'write', run: (c) => {
    c.store.collectionInfo(c.params[0]);
    const cur = c.store.get(c.params[0], c.params[1]);
    if (!cur) throw new NotFoundError('no document');
    mayChange(c.role, c.user, cur);
    c.store.softRemove(c.params[0], c.params[1]);
    return { status: 204, body: null };
  } },
  { method: 'POST', re: /^\/c\/([^/]+)\/([^/]+)\/restore$/, action: 'write', run: (c) => {
    c.store.collectionInfo(c.params[0]);
    const cur = c.store.get(c.params[0], c.params[1], { includeDeleted: true });
    if (!cur || c.store.get(c.params[0], c.params[1])) throw new NotFoundError('not deleted');
    mayChange(c.role, c.user, cur);
    return { status: 200, body: c.store.restore(c.params[0], c.params[1]) };
  } },
  { method: 'POST', re: /^\/c\/([^/]+)\/query$/, action: 'read', run: (c) => {
    c.store.collectionInfo(c.params[0]);
    const q = c.body === undefined ? {} : c.body;
    if (!isObj(q)) return bad('query must be an object');
    const items = c.store.find(c.params[0], q);
    const total = c.store.count(c.params[0], (q.filter as Record<string, unknown>) ?? {});
    return { status: 200, body: { items, total } };
  } },
  { method: 'POST', re: /^\/tx$/, action: 'write', run: (c) => {
    const b = c.body;
    if (!isObj(b) || !Array.isArray(b.ops)) return bad('ops needed');
    let index = 0;
    try {
      const results = c.store.transaction((tx) => b.ops.map((op, i) => { index = i; return applyOp(tx, op, { user: c.user, role: c.role }); }));
      return { status: 200, body: { results } };
    } catch (e) { (e as { index?: number }).index = index; throw e; }
  } },
  { method: 'GET', re: /^\/jobs$/, action: 'admin', run: () => ({ status: 200, body: null }) },
];

export function statusOf(e: unknown): number {
  if (e instanceof Forbidden) return 403;
  if (e instanceof NotFoundError) return 404;
  if (e instanceof ConflictError) return 409;
  if (e instanceof QueryError || e instanceof TypeError || e instanceof BadRequest) return 400;
  return 500;
}

export function createApi(deps: { store: Store; jobs: Jobs; roleOf: (user: string) => Role | undefined; jobStatuses: () => unknown }) {
  return function handle(req: Req): Res {
    try {
      const role = deps.roleOf(req.user);
      if (!role) return { status: 401, body: { error: 'unknown user' } };
      let route: Route | undefined, m: RegExpMatchArray | null = null;
      for (const r of ROUTES) { if (r.method !== req.method) continue; m = r.re.exec(req.path); if (m) { route = r; break; } }
      if (!route || !m) return { status: 404, body: { error: 'no such route' } };
      if (!can(role, route.action)) return { status: 403, body: { error: 'forbidden' } };
      const res = route.run({ user: req.user, role, params: m.slice(1).map(decodeURIComponent), body: req.body, store: deps.store, jobs: deps.jobs });
      return route.re.source === '^\\/jobs$' ? { status: 200, body: deps.jobStatuses() } : res;
    } catch (e) {
      const status = statusOf(e);
      const body: { error: string; index?: number } = { error: e instanceof Error ? e.message : String(e) };
      if (typeof (e as { index?: number }).index === 'number') body.index = (e as { index: number }).index;
      return { status, body };
    }
  };
}

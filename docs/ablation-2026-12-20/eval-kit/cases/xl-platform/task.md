Build a small document platform: a store, a query engine, an HTTP-like API with roles, background jobs and an audit log. Code goes in
`src/`, tests in `test/`. No packages. Export everything named below from `src/index.ts`. Decide the module layout yourself: the
modules must have small interfaces, and the API layer must not reach into the store's internals.

**Documents.** A document is a plain object with a string `id` and a number `_v` (its version). The store assigns `id` (`"d1"`,
`"d2"`, ... per collection) when none is given, and sets `_v` to 1 on insert and adds 1 on each update. Other fields are JSON values.
Everything the store returns is a copy: changing it never changes the store.

**1. Store: `createStore(now: () => number): Store`.** Errors are classes exported from the index: `ConflictError`, `NotFoundError`,
`QueryError`, all extending `Error`.
- `createCollection(name, opts?: { indexes?: string[]; ttlField?: string })`; a name that exists throws `ConflictError`.
  `collectionInfo(name)` returns `{ indexes, ttlField }` (`indexes` is `[]` when none, `ttlField` is `undefined` when none) or throws
  `NotFoundError`. `collections(): string[]` in creation order.
- `insert(coll, doc)`: stores a copy and returns it. A given `id` that is already used in that collection throws `ConflictError`; a
  given `id` that is not a non-empty string, or a `doc` that is not a plain object, throws `TypeError`. Generated ids skip ids in use.
  An unknown collection throws `NotFoundError`.
- `get(coll, id)`: the document or `undefined`.
- `update(coll, id, patch, expectedVersion?)`: shallow-merges `patch` into the document (`id` and `_v` in `patch` are ignored), adds 1
  to `_v`, returns the new document. A missing id throws `NotFoundError`; an `expectedVersion` that differs from `_v` throws
  `ConflictError` and changes nothing.
- `remove(coll, id): boolean`: true when a document was removed.
- `find(coll, query?: Query): Doc[]` and `count(coll, filter?): number` (see 2).
- `transaction<T>(fn: (tx: Store) => T): T`: runs `fn` with the store itself. If `fn` throws, every change it made is undone (documents,
  versions, generated-id counters) and the error is rethrown; otherwise the result is returned. A transaction inside a transaction
  throws `Error`.
- `onChange(listener)`: the listener gets `{ type: 'insert' | 'update' | 'remove', coll, id }` for each change, in the order the
  changes were made. Inside a transaction the events are delivered only when it commits, and never when it is undone. A listener
  that throws must not break the store or the other listeners.

**2. Query.** `Query = { filter?, sort?: { field: string; dir?: 'asc' | 'desc' }[], limit?: number, offset?: number }`. Fields may be
dotted paths (`"a.b"`) into nested objects. A filter is an object whose keys are ANDed:
- a field name with a primitive value (string, number, boolean or `null`): equality (strict). `null` matches a field that is `null` or
  missing.
- a field name with an object of operators: `$eq`, `$ne`, `$gt`, `$gte`, `$lt`, `$lte`, `$in` (an array of primitives); all of the
  operators given must hold. `$ne` is the negation of `$eq` (a missing field counts as `null`). `$gt`, `$gte`, `$lt`, `$lte` hold only
  when the field and the operand are both numbers or both strings.
- `$and: Filter[]`, `$or: Filter[]`, `$not: Filter`.
Anything else (an unknown `$` key or operator, an array or object as an equality value, a `$in` that is not an array, operators mixed
with other keys in one object, `$and` or `$or` that is not an array) throws `QueryError`, even on an empty collection. The empty
filter matches everything. Results come in insertion order, unless `sort` is given: sort by the fields in order; strings compare by
code unit; a missing or `null` value sorts after every other value in both directions; ties keep insertion order. `offset` (default 0)
and `limit` (default no limit) apply after sorting; a negative or non-integer `offset` or `limit` throws `QueryError`.
Equality and `$in` conditions on an indexed field (see `createCollection`) must not scan the whole collection: they must find the
candidates through an index, and results must be the same as without one. Indexes also have to follow inserts, updates and removes,
including those undone by a transaction.

**3. Jobs: `createJobs(now: () => number): Jobs`.**
- `schedule(name, everyMs, fn)`: the first run is due at `now() + everyMs`. A used name throws `ConflictError`; `everyMs` that is not a
  positive integer throws `RangeError`. `cancel(name): boolean`.
- `runDue(): { ran: string[]; failed: { name: string; error: string }[] }` runs each job that is due (`nextRun <= now()`), ordered by
  `nextRun`, then by the order they were scheduled. After a run (failed or not) the job's `nextRun` is `now() + everyMs`: no catch-up
  runs. A job that throws is listed in `failed` (and not in `ran`) with the error's message; the other jobs still run. A job that
  failed 3 runs in a row is disabled (never runs again until `enable(name)`); a successful run resets the count. A job cancelled by
  another job during the same `runDue` call does not run.
- `status(name)`: `{ runs, failures, consecutiveFailures, disabled, nextRun }` (`runs` counts every run, failed ones too) or `undefined`
  for an unknown name. `enable(name)` clears `disabled` and the failure count; `nextRun` becomes `now() + everyMs`.

**4. Platform: `createPlatform(opts: { now?: () => number; users: Record<string, 'admin' | 'editor' | 'viewer'> }): Platform`.**
`now` defaults to `Date.now`. A platform has `store`, `jobs`, `handle(req)` and `audit(filter?)`.
- `handle({ user, method, path, body? }): { status: number; body: unknown }`. It never throws. Errors have the body `{ error: string }`.
  Checks in this order: unknown `user` is 401; unknown route or method is 404; role not allowed is 403; unknown collection or document
  is 404; a malformed body or a `QueryError` or `TypeError` is 400; `ConflictError` is 409.
- Roles: a `viewer` may only read (`GET`, and `POST .../query`); an `editor` may also insert, patch, delete and run `/tx`; only an
  `admin` may create collections and use `GET /jobs`.
- Routes: `POST /collections` body `{ name, indexes?, ttlField? }` → 201 `{ name }`. `POST /c/:coll` body a document → 201 the stored
  document. `GET /c/:coll/:id` → 200 the document. `PATCH /c/:coll/:id` body `{ patch, expectedVersion? }` → 200 the new document.
  `DELETE /c/:coll/:id` → 204 with body `null`. `POST /c/:coll/query` body a `Query` → 200 `{ items, total }`, where `total` is the number of
  documents matching the filter before `offset` and `limit`. `POST /tx` body `{ ops }` where each op is
  `{ op: 'insert', coll, doc }`, `{ op: 'update', coll, id, patch }` or `{ op: 'remove', coll, id }`: all of them in one store
  transaction → 200 `{ results }` (the document for an insert or update, `true` for a remove); when an op fails, nothing is applied
  and the response has that error's status and body `{ error, index }` (`index` is the op's position). `GET /jobs` → 200 an object from
  job name to its `status`.
- TTL: a collection with a `ttlField` holds documents with a number in that field, the time in ms after which the document is gone.
  The platform schedules a job named `ttl-sweep`, every 1000 ms, that removes the documents with `ttlField <= now()` in every such
  collection (through the store, so listeners see the removals).
- `audit(filter?: { coll?, id?, actor? })`: the list of `{ seq, at, actor, type, coll, id }` for every committed change so far (those
  that match the filter, if any), oldest first. `seq` counts from 1 across the platform, `at` is `now()` at the change, `actor` is the
  `user` of the request, or `'system'` for changes made by a job or directly through `platform.store`. Reads are not logged. A
  transaction that is undone leaves no entries.

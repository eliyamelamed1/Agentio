Two changes, both across the platform.

**Soft delete.** Deleting no longer destroys a document at once.
- Store: `softRemove(coll, id): boolean` hides a live document (true when one was hidden); `restore(coll, id): Doc` shows a hidden
  document again, in its old place in the insertion order, and throws `NotFoundError` when the document is not hidden;
  `purgeDeleted(olderThanMs): number` removes for good the hidden documents hidden at least `olderThanMs` ago and returns how many.
  A hidden document is missing for `get`, `find`, `count`, `update`, and `softRemove`; `insert` of its id throws `ConflictError`;
  `remove` still removes it for good (and works on live documents as before). `find(coll, query, { includeDeleted: true })` also returns
  hidden documents. `count` and `find` never return hidden documents otherwise; indexes must stay right.
- Events: `softRemove` and `restore` are reported with the types `'soft-remove'` and `'restore'`. They are changes like the others
  (audit, transaction undo).
- API: `DELETE /c/:coll/:id` and the `remove` op of `/tx` now hide the document instead of removing it (responses as before). A new
  route `POST /c/:coll/:id/restore` (an editor or admin, subject to ownership below) → 200 the document, 404 when it is not hidden.
- A new job `purge-deleted`, every 1000 ms, calls `purgeDeleted(86400000)` on every collection. The removals are `'remove'` changes
  by `'system'`.

**Ownership.** `POST /c/:coll` and the `insert` op of `/tx` set the field `_owner` to the requesting user (replacing any `_owner` in
the body). `PATCH`, `DELETE`, restore, and the `update` and `remove` ops of `/tx` by an `editor` need `doc._owner === user`, else
403 (404 for a missing document comes first); an `admin` may do all of it; a document without `_owner` can only be changed by an
`admin`. `PATCH` and `update` ignore `_owner` in the patch. A 403 inside `/tx` undoes the whole transaction like any other failure.

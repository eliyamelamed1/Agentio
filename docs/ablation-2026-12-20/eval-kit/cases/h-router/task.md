Build a URL path router. Export `createRouter` from `src/index.ts`. Code goes in `src/`, tests in `test/`. No packages: write it yourself.

`createRouter<T>(): Router<T>` has:

- `add(pattern: string, value: T): void` registers a pattern.
- `match(url: string): { value: T; params: Record<string, string> } | null` finds the pattern for a url, or gives `null`.
- `size(): number` is how many patterns were added.

**Patterns.** A pattern starts with `/` and is split on `/` into segments. A segment is one of:

- a *static* segment, any text without `:` as its first character and not `*` (`users`, `v1.2`);
- a *parameter* `:name`, where `name` is one or more letters, digits or `_`. It matches exactly one non-empty segment;
- a *wildcard* `*`, only as the **last** segment. It matches **one or more** remaining segments (never zero), and its value is under
  the name `*` in `params`, the matched segments joined with `/`.

The pattern `/` has no segments and matches the root only. One trailing `/` in a pattern is ignored (`/users/` is `/users`). `add`
throws an `Error` and changes nothing for: a pattern that does not start with `/`; an empty segment inside it (`/a//b`); a wildcard
that is not last; a `:` segment with a bad name (`:`, `:a-b`); a parameter name used twice in one pattern; and a pattern that has the
**same shape** as one already added (the same static text in the same places, parameters and wildcards in the same places,
whatever the parameter names: `/u/:id` and `/u/:name` clash; `/u/:id` and `/u/*` do not).

**Matching a url.** Cut off the first `?` and everything after it, then the first `#` and everything after it. What is left must start
with `/`, else `null`. One trailing `/` is ignored (`/users/` is `/users`; `/` is the root). It is split on `/` into segments; an empty
segment inside it (`/a//b`) matches **no** static segment, no parameter and no wildcard, so the url gives `null`. A parameter's value is the
segment with its percent-escapes decoded as with `decodeURIComponent`; a segment that `decodeURIComponent` rejects is given as it is.
Static segments are compared as written (case sensitive, not decoded).

**Which pattern wins.** The patterns are compared one segment at a time, from the left. At each segment a static match beats a
parameter, and a parameter beats a wildcard; a wildcard takes the rest. If the best choice at one segment leads to no match further on,
the next best choice is tried (so with `/a/b/c` and `/a/:x/d` added, the url `/a/b/d` matches the second). The first full match found
in this order is the result.

It must be fast with 20,000 patterns and 100,000 matches: one match must not look at every pattern.

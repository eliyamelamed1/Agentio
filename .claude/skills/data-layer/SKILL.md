---
name: data-layer
description: Use when adding or editing data fetching, mutations, API functions, or wiring a screen to server state.
applies: code only
---
Values written as `{{config.…}}` in this guide come from the current project's `agentio.config.json`.


# Data layer (transport module + server-state hooks)

## Layers (strict separation)

```
types/api.ts               # single source of API/DTO types
api/api.ts                 # ALL raw HTTP — plain async functions
features/<F>/hooks/        # query/mutation hooks wrapping the api module's functions
```

(An example layout; use the project's own folders, but keep the three layers apart.)

- **Components never call `fetch` or the transport module directly** — they go through a hook.
- Endpoints and timeouts come from one constants module; user-facing error text from the copy
  module (see `code-style`, `error-handling`).

## The transport layer — one module, plain typed functions

Plain typed async functions that throw an `Error` on failure (preferring the server's own error
message when present) and guard long requests with an abort mechanism:

```ts
export async function runAction(
  input: Input,
  timeoutMs = ACTION_TIMEOUT_MS,
): Promise<ActionResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(ENDPOINTS.ACTION, {
      method: 'POST',
      body: toBody(input),
      signal: controller.signal,
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body.error || `action failed (${res.status})`);
    }
    return await res.json();
  } catch (e) {
    if (controller.signal.aborted) throw new Error(ACTION_TIMEOUT_MESSAGE);
    throw e;
  } finally {
    clearTimeout(timer);
  }
}
```

## Server state → a query/cache library (if the project uses one)

If the project has a server-state library (e.g. React Query / TanStack Query, SWR), reads use its
query hook, writes use its mutation hook, both wrapping the transport module's functions — never
`useEffect` + a raw fetch + hand-rolled loading flags for new code:

```ts
// features/<F>/hooks/useSamples.ts
export function useSamples() {
  return useQuery({ queryKey: ['samples'], queryFn: getSamples });
}

// mutation: invalidate affected keys on success
export function useRunAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: Input) => runAction(input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['samples'] }),
  });
}
```

- Query keys: a list key `['<domain>']` / `['<domain>', params]`, a detail key
  `['<domain>', id]`. Keep params inside the key so the cache naturally separates them.
- One query hook per list/detail; one mutation hook per action.
- Loading/error/empty rendering: see `states`.

If the project has no server-state library yet, don't add one speculatively — a plain
`useState`-based `busy`/`status` pattern (see `states`) is a fine default until the
number of screens doing manual fetch/cache bookkeeping justifies the dependency.

## Verification (pre-flight)

Before delivering, re-check: no component calls `fetch` or the transport module directly; every
transport function throws a real `Error` with a useful message on failure; timeouts are handled
explicitly, not left to hang; and query/mutation keys are consistent enough that a mutation's
`invalidateQueries` actually targets the right cached data.

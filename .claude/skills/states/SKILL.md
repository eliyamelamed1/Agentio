---
name: states
description: Use when wiring a screen to data, rendering lists or tables, or handling the success and failure feedback of a run or mutation.
applies: code only
---
Values written as `{{config.…}}` in this guide come from the current project's `agentio.config.json`.


# Loading / error / empty states

Handle these states **inline per screen** rather than reaching for a global catch-all
(suspense/error-boundary) as the default — a global fallback is a good safety net, but each
screen should still render its own meaningful loading/error/empty view. Route feedback through one
shared status/banner component.

## The Status contract

```ts
export interface Status {
  kind: 'idle' | 'ok' | 'error';
  message: string;
}
```

The shared banner component renders nothing on `idle`, an announced-but-non-interrupting message
on `ok` (`role="status"`), and an interrupting message on `error` (`role="alert"`). Message text
always comes from your project's copy/constants module — use small builder functions for dynamic
parts rather than concatenating literals inline.

## Queries (read)

Handle the states explicitly for each read a screen renders:

```tsx
export const SamplesScreen = () => {
  const { data, isPending, isError, refetch } = useSamples();

  if (isPending) return <Spinner />;                        // or a skeleton matched to the layout
  if (isError) return <StatusBanner status={{ kind: 'error', message: SAMPLES_ERROR }} />;
  if (!data?.length) return <EmptyState />;
  return <SampleList items={data} />;
};
```

- **Error → inline, never a blank screen or an uncaught throw.** Offer a retry action where it
  makes sense.
- **Empty → a dedicated empty-state view**, not a blank area, with a short message from the
  copy module.

## Mutations / long-running actions (write)

A `busy` flag plus a `Status` that the screen feeds to the shared banner:

```ts
const [busy, setBusy] = useState(false);
const [status, setStatus] = useState<Status>(IDLE_STATUS);

async function run(input: Input) {
  setBusy(true);
  setStatus(IDLE_STATUS);
  try {
    const result = await performAction(input);
    setStatus({ kind: 'ok', message: buildSuccessMessage(result) });
  } catch (e) {
    setStatus({ kind: 'error', message: (e as Error).message });
  } finally {
    setBusy(false);
  }
}
```

If using a mutation library (e.g. React Query), the same shape comes largely for free:
`isPending` disables the trigger control, `onSuccess`/`onError` set the `Status`.

- **Disable the trigger control while busy/pending** (`disabled={busy}`) — don't block the whole
  screen for an action scoped to one control.
- **Reset to the idle status when starting a new run** — a stale success/error message must not
  linger once a new attempt begins.
- If a long-running action has a timeout, let the data layer enforce it and throw a clear timeout
  message (see `data-layer`) — the screen just surfaces it as `kind: 'error'`.

## Verification (pre-flight)

Before delivering, re-check: every read handles pending/error/empty explicitly; every write resets
status at the start of a new run and re-enables its trigger in a `finally`; and every message
shown to the user is sourced from the copy module, not an inline literal.

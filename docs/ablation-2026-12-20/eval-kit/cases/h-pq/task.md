Build a job queue with priorities and deadlines. Export `createQueue` from `src/index.ts`. Code goes in `src/`, tests in `test/`. No
packages: write it yourself.

`createQueue<T>(now: () => number): Queue<T>` takes a clock: `now()` gives the time as a number. The clock never goes back. A queue has:

- `push(id: string, item: T, priority: number, deadline?: number): void` adds a job. A bigger `priority` comes out first. A job with a
  `deadline` is **expired** from the moment `now() >= deadline` (at the deadline itself it is already expired). A job that is expired
  when it is pushed is not added and `push` returns normally. An `id` that is already in the queue (a job that is waiting and not
  expired) throws an `Error` and changes nothing; the `id` of a job that was popped, cancelled or has expired can be pushed again. A
  `priority` or `deadline` that is `NaN` throws a `RangeError`. `priority` may be any other number, `-Infinity` and `Infinity` too.
- `pop(): { id: string; item: T; priority: number } | undefined` takes out the waiting job that comes first: the highest priority;
  among jobs with the same priority, the one that **entered the queue first** (see `setPriority` for what entering means). Expired jobs
  are never returned. `undefined` when there is no waiting job.
- `peek()` is what `pop()` would return, and takes nothing out.
- `size(): number` is how many jobs are waiting: expired jobs are not counted, also when nobody has called `pop` since they expired.
- `setPriority(id: string, priority: number): boolean` changes the priority of a waiting job and returns `true`; `false` when there is
  no such waiting job (also one that has expired). The job then counts as having entered the queue at that moment: among jobs with the
  same priority it comes after every job that is already waiting, **also when the priority number did not change**. A `NaN` throws a
  `RangeError` and changes nothing.
- `cancel(id: string): boolean` removes a waiting job; `false` when there is none.
- `has(id: string): boolean` is true when the job is waiting (not expired).
- `ids(): string[]` lists the ids of the waiting jobs in the order `pop` would give them.

It must be fast with 100,000 jobs: pushes, pops, `setPriority` and `cancel` in any mix, and `size()` called in between. A call that goes
through every job on each operation is too slow.

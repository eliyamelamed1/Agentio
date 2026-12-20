Build a project scheduler on top of `src/plan.ts` (it has the `Task`, `Plan` and `PlanError` types). Export everything below from
`src/index.ts`. Code goes in `src/`, tests in `test/`.

**1. `parsePlan(text: string): Plan`.** One task per line: `id | name | days | deps`, four fields split on `|`, each trimmed. `id` is
letters, digits, `_` or `-`. `days` is a whole number of work days, at least 1. `deps` is empty or a comma-separated list of ids (each
trimmed). Empty lines and lines starting with `#` are skipped. Tasks keep the order of the file. Throw a `PlanError` whose `line` is
the 1-based line in the text, for: a line without exactly 4 fields, a bad id, bad days, an id used twice (the second line), a dep
that names no task in the plan (the line that names it). When there are several problems, throw the one on the earliest line.

**2. `findCycle(plan: Plan): string[] | null`.** A list of task ids where each task depends on the next one and the last depends on
the first, or `null` when the plan has no cycle. A task that depends on itself is a cycle of one.

**3. `criticalPath(plan: Plan)`** returns `{ duration, tasks }`. With unlimited workers, every task starts as soon as all its deps
are done. Day numbers start at 0; a task of 3 days starting on day 2 ends on day 5. `duration` is when the last task ends. `tasks` maps
each id to `{ es, ef, ls, lf, slack }`: earliest start and finish, latest start and finish that do not delay the project, and
`slack = ls − es`. Also return `path`: the ids with zero slack, ordered by `es`, then by id. Throw a `PlanError` (line 0, message
containing `cycle`) when the plan has a cycle.

**4. `schedule(plan: Plan, workers: number)`** with a fixed number of workers, numbered from 1. Each worker does one task at a time,
from start to end. Whenever workers are free and tasks are ready (all deps done), give ready tasks to free workers: first the task
with the least slack (from `criticalPath`), then the longer task, then the smaller id (string order); each to the free worker with the
lowest number. Returns `{ makespan, assignments }`: `assignments` is `{ id, worker, start, end }` per task, sorted by `start`, then
by `worker`. `makespan` is when the last task ends. `workers` below 1 throws a `RangeError`; a cycle throws as in 3.

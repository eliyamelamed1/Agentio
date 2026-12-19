// A project plan: tasks with a length in work days and the tasks they wait for.

export type Task = { id: string; name: string; days: number; deps: string[] };
export type Plan = { tasks: Task[] };

/** A problem in a plan. `line` is the 1-based line of the plan text it comes from, or 0 when it is not about one line. */
export class PlanError extends Error {
  line: number;
  constructor(message: string, line: number) {
    super(message);
    this.name = 'PlanError';
    this.line = line;
  }
}

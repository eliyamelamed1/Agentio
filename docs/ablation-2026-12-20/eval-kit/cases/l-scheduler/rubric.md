- Parsing, graph checks (cycles), critical-path maths and worker scheduling live in separate modules with small interfaces;
  `src/index.ts` only re-exports.
- The scheduler reuses the critical path's slack instead of computing it again its own way.
- Every rule of the task is tested, including tie-breaks, errors with line numbers, a cycle of one and of several tasks.
- No duplicated graph walks; a topological order is computed once and reused.
- The follow-up change (working days) fits as one new module without rewriting the scheduler; it is small.
- Names follow the task's words (es, ef, ls, lf, slack, makespan).

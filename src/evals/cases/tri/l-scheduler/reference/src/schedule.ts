// A fixed number of workers: ready tasks go to free workers by least slack, then longer, then smaller id.
import { criticalPath } from './critical.ts';
import type { Plan } from './plan.ts';

export type Assignment = { id: string; worker: number; start: number; end: number };

export function schedule(plan: Plan, workers: number): { makespan: number; assignments: Assignment[] } {
  if (!Number.isInteger(workers) || workers < 1) throw new RangeError(`workers must be at least 1, got ${workers}`);
  const cp = criticalPath(plan);
  const freeAt = Array.from({ length: workers }, () => 0);
  const end = new Map<string, number>();
  const assignments: Assignment[] = [];
  const waiting = [...plan.tasks];
  let now = 0;
  while (waiting.length) {
    const ready = waiting.filter((t) => t.deps.every((d) => (end.get(d) ?? Number.POSITIVE_INFINITY) <= now))
      .sort((a, b) => cp.tasks[a.id].slack - cp.tasks[b.id].slack || b.days - a.days || (a.id < b.id ? -1 : 1));
    for (const t of ready) {
      const w = freeAt.findIndex((f) => f <= now);
      if (w < 0) break;
      freeAt[w] = now + t.days;
      end.set(t.id, now + t.days);
      assignments.push({ id: t.id, worker: w + 1, start: now, end: now + t.days });
      waiting.splice(waiting.indexOf(t), 1);
    }
    const next = [...end.values(), ...freeAt].filter((x) => x > now);
    if (!next.length) break;
    now = Math.min(...next);
  }
  assignments.sort((a, b) => a.start - b.start || a.worker - b.worker);
  return { makespan: Math.max(0, ...assignments.map((a) => a.end)), assignments };
}

// Critical path with unlimited workers: earliest and latest start and finish, slack.
import { topoOrder } from './graph.ts';
import type { Plan } from './plan.ts';

export type Timing = { es: number; ef: number; ls: number; lf: number; slack: number };
export type CriticalPath = { duration: number; tasks: Record<string, Timing>; path: string[] };

export function criticalPath(plan: Plan): CriticalPath {
  const order = topoOrder(plan);
  const tasks: Record<string, Timing> = {};
  for (const t of order) {
    const es = Math.max(0, ...t.deps.map((d) => tasks[d].ef));
    tasks[t.id] = { es, ef: es + t.days, ls: 0, lf: 0, slack: 0 };
  }
  const duration = Math.max(0, ...order.map((t) => tasks[t.id].ef));
  for (const t of [...order].reverse()) {
    const after = order.filter((u) => u.deps.includes(t.id));
    const lf = Math.min(duration, ...after.map((u) => tasks[u.id].ls));
    Object.assign(tasks[t.id], { lf, ls: lf - t.days, slack: lf - t.days - tasks[t.id].es });
  }
  const path = order.filter((t) => tasks[t.id].slack === 0).map((t) => t.id)
    .sort((a, b) => tasks[a].es - tasks[b].es || (a < b ? -1 : a > b ? 1 : 0));
  return { duration, tasks, path };
}

// Cycles and a topological order (deps first, ties by id).
import { type Plan, PlanError, type Task } from './plan.ts';

export function findCycle(plan: Plan): string[] | null {
  const byId = new Map(plan.tasks.map((t) => [t.id, t]));
  const state = new Map<string, 'open' | 'done'>();
  const stack: string[] = [];
  const visit = (id: string): string[] | null => {
    state.set(id, 'open');
    stack.push(id);
    for (const d of byId.get(id)?.deps ?? []) {
      if (state.get(d) === 'open') return stack.slice(stack.indexOf(d));
      if (!state.has(d)) { const c = visit(d); if (c) return c; }
    }
    stack.pop();
    state.set(id, 'done');
    return null;
  };
  for (const t of plan.tasks) if (!state.has(t.id)) { const c = visit(t.id); if (c) return c; }
  return null;
}

export function topoOrder(plan: Plan): Task[] {
  const cycle = findCycle(plan);
  if (cycle) throw new PlanError(`cycle: ${cycle.concat(cycle[0]).join(' -> ')}`, 0);
  const left = new Map(plan.tasks.map((t) => [t.id, new Set(t.deps)]));
  const byId = new Map(plan.tasks.map((t) => [t.id, t]));
  const out: Task[] = [];
  while (left.size) {
    const ready = [...left].filter(([, deps]) => deps.size === 0).map(([id]) => id).sort();
    for (const id of ready) {
      left.delete(id);
      out.push(byId.get(id) as Task);
      for (const deps of left.values()) deps.delete(id);
    }
  }
  return out;
}

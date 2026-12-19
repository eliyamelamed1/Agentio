// Plan text → Plan. One task per line: id | name | days | deps.
import { type Plan, PlanError, type Task } from './plan.ts';

const ID = /^[A-Za-z0-9_-]+$/;

export function parsePlan(text: string): Plan {
  const tasks: Task[] = [];
  const lineOf = new Map<string, number>();
  const problems: PlanError[] = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = i + 1;
    const s = raw.trim();
    if (!s || s.startsWith('#')) return;
    const parts = s.split('|').map((p) => p.trim());
    if (parts.length !== 4) { problems.push(new PlanError(`expected 4 fields, got ${parts.length}`, line)); return; }
    const [id, name, daysText, depsText] = parts;
    if (!ID.test(id)) { problems.push(new PlanError(`bad id: ${id}`, line)); return; }
    if (!/^\d+$/.test(daysText) || Number(daysText) < 1) { problems.push(new PlanError(`bad days: ${daysText}`, line)); return; }
    if (lineOf.has(id)) { problems.push(new PlanError(`duplicate id: ${id}`, line)); return; }
    lineOf.set(id, line);
    tasks.push({ id, name, days: Number(daysText), deps: depsText ? depsText.split(',').map((d) => d.trim()) : [] });
  });
  for (const t of tasks) for (const d of t.deps) if (!lineOf.has(d)) problems.push(new PlanError(`unknown dep: ${d}`, lineOf.get(t.id) ?? 0));
  if (problems.length) throw problems.reduce((a, b) => (b.line < a.line ? b : a));
  return { tasks };
}

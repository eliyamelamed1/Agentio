import { ConflictError } from './errors.ts';

type Job = { name: string; every: number; fn: () => void; nextRun: number; order: number; runs: number; failures: number; consecutive: number; disabled: boolean; cancelled: boolean };

export function createJobs(now: () => number) {
  const jobs = new Map<string, Job>();
  let n = 0;
  return {
    schedule(name: string, everyMs: number, fn: () => void) {
      if (jobs.has(name)) throw new ConflictError('job exists: ' + name);
      if (!Number.isInteger(everyMs) || everyMs <= 0) throw new RangeError('everyMs must be a positive integer');
      jobs.set(name, { name, every: everyMs, fn, nextRun: now() + everyMs, order: n++, runs: 0, failures: 0, consecutive: 0, disabled: false, cancelled: false });
    },
    cancel(name: string): boolean { const j = jobs.get(name); if (!j) return false; j.cancelled = true; jobs.delete(name); return true; },
    runDue() {
      const t = now();
      const due = [...jobs.values()].filter((j) => !j.disabled && j.nextRun <= t).sort((a, b) => a.nextRun - b.nextRun || a.order - b.order);
      const ran: string[] = [];
      const failed: { name: string; error: string }[] = [];
      for (const j of due) {
        if (j.cancelled) continue;
        j.runs++;
        try { j.fn(); ran.push(j.name); j.consecutive = 0; } catch (e) {
          failed.push({ name: j.name, error: e instanceof Error ? e.message : String(e) });
          j.failures++; j.consecutive++;
          if (j.consecutive >= 3) j.disabled = true;
        }
        j.nextRun = now() + j.every;
      }
      return { ran, failed };
    },
    status(name: string) {
      const j = jobs.get(name);
      return j && { runs: j.runs, failures: j.failures, consecutiveFailures: j.consecutive, disabled: j.disabled, nextRun: j.nextRun };
    },
    enable(name: string) { const j = jobs.get(name); if (!j) return; j.disabled = false; j.consecutive = 0; j.nextRun = now() + j.every; },
  };
}
export type Jobs = ReturnType<typeof createJobs>;

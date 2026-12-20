export interface Queue<T> {
  push(id: string, item: T, priority: number, deadline?: number): void;
  pop(): { id: string; item: T; priority: number } | undefined;
  peek(): { id: string; item: T; priority: number } | undefined;
  size(): number;
  setPriority(id: string, priority: number): boolean;
  cancel(id: string): boolean;
  has(id: string): boolean;
  ids(): string[];
}
interface Job<T> { id: string; item: T; priority: number; deadline: number; seq: number; live: boolean }

/** A binary heap with a comparator; entries are removed lazily (a dead job is skipped when it reaches the top). */
class Heap<E> {
  a: E[] = [];
  less: (x: E, y: E) => boolean;
  constructor(less: (x: E, y: E) => boolean) { this.less = less; }
  get length() { return this.a.length; }
  top(): E | undefined { return this.a[0]; }
  push(e: E): void { const a = this.a; a.push(e); let i = a.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (!this.less(a[i], a[p])) break; [a[i], a[p]] = [a[p], a[i]]; i = p; } }
  pop(): E | undefined {
    const a = this.a; const out = a[0]; const last = a.pop() as E;
    if (a.length) { a[0] = last; let i = 0; for (;;) { const l = 2 * i + 1; const r = l + 1; let m = i; if (l < a.length && this.less(a[l], a[m])) m = l; if (r < a.length && this.less(a[r], a[m])) m = r; if (m === i) break; [a[i], a[m]] = [a[m], a[i]]; i = m; } }
    return out;
  }
}

export function createQueue<T>(now: () => number): Queue<T> {
  const jobs = new Map<string, Job<T>>(); // waiting jobs (live)
  type Entry = { job: Job<T>; seq: number; priority: number };
  const order = new Heap<Entry>((x, y) => (x.priority !== y.priority ? x.priority > y.priority : x.seq < y.seq));
  const byDeadline = new Heap<Job<T>>((x, y) => x.deadline < y.deadline);
  let seq = 0;
  const expire = () => { const t = now(); for (let j = byDeadline.top(); j && (!j.live || j.deadline <= t); j = byDeadline.top()) { byDeadline.pop(); if (j.live) { j.live = false; jobs.delete(j.id); } } };
  const front = (): Entry | undefined => { expire(); for (let e = order.top(); e; e = order.top()) { if (e.job.live && e.job.seq === e.seq && e.job.priority === e.priority) return e; order.pop(); } return undefined; };
  const nan = (v: number) => { if (Number.isNaN(v)) throw new RangeError('NaN'); };
  const view = (e: Entry) => ({ id: e.job.id, item: e.job.item, priority: e.job.priority });
  return {
    push(id, item, priority, deadline = Number.POSITIVE_INFINITY) {
      nan(priority); nan(deadline); expire();
      if (jobs.has(id)) throw new Error(`duplicate id ${id}`);
      if (deadline <= now()) return;
      const job: Job<T> = { id, item, priority, deadline, seq: seq++, live: true };
      jobs.set(id, job); order.push({ job, seq: job.seq, priority }); if (deadline !== Number.POSITIVE_INFINITY) byDeadline.push(job);
    },
    pop() { const e = front(); if (!e) return undefined; order.pop(); e.job.live = false; jobs.delete(e.job.id); return view(e); },
    peek() { const e = front(); return e ? view(e) : undefined; },
    size() { expire(); return jobs.size; },
    setPriority(id, priority) {
      nan(priority); expire();
      const job = jobs.get(id); if (!job) return false;
      job.priority = priority; job.seq = seq++; order.push({ job, seq: job.seq, priority });
      return true;
    },
    cancel(id) { expire(); const job = jobs.get(id); if (!job) return false; job.live = false; jobs.delete(id); return true; },
    has(id) { expire(); return jobs.has(id); },
    ids() { expire(); return [...jobs.values()].sort((x, y) => (x.priority !== y.priority ? (x.priority > y.priority ? -1 : 1) : x.seq - y.seq)).map((j) => j.id); },
  };
}

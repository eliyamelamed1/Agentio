import type { Change } from './store.ts';

export type Entry = { seq: number; at: number; actor: string; type: string; coll: string; id: string };

export function createAudit(now: () => number, actor: () => string) {
  const log: Entry[] = [];
  return {
    record(c: Change) { log.push({ seq: log.length + 1, at: now(), actor: actor(), type: c.type, coll: c.coll, id: c.id }); },
    list(f: { coll?: string; id?: string; actor?: string } = {}): Entry[] {
      return log.filter((e) => (f.coll === undefined || e.coll === f.coll) && (f.id === undefined || e.id === f.id) && (f.actor === undefined || e.actor === f.actor)).map((e) => ({ ...e }));
    },
  };
}

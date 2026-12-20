import { createApi } from './api.ts';
import { type Role } from './access.ts';
import { createAudit } from './audit.ts';
import { createJobs } from './jobs.ts';
import { createStore } from './store.ts';
import type { Req } from './api.ts';

export function createPlatform(opts: { now?: () => number; users: Record<string, Role> }) {
  const now = opts.now ?? Date.now;
  const store = createStore(now);
  const jobs = createJobs(now);
  let actor = 'system';
  const audit = createAudit(now, () => actor);
  store.onChange((c) => audit.record(c));
  const jobNames: string[] = [];
  const schedule = (name: string, every: number, fn: () => void) => { jobs.schedule(name, every, fn); jobNames.push(name); };
  schedule('ttl-sweep', 1000, () => {
    for (const name of store.collections()) {
      const { ttlField } = store.collectionInfo(name);
      if (!ttlField) continue;
      for (const d of store.find(name, { filter: { [ttlField]: { $lte: now() } } })) store.remove(name, d.id);
    }
  });
  schedule('purge-deleted', 1000, () => { store.purgeDeleted(86400000); });
  const api = createApi({
    store, jobs,
    roleOf: (u) => (Object.hasOwn(opts.users, u) ? opts.users[u] : undefined),
    jobStatuses: () => Object.fromEntries(jobNames.map((n) => [n, jobs.status(n)])),
  });
  return {
    store, jobs,
    handle(req: Req) { actor = req.user; try { return api(req); } finally { actor = 'system'; } },
    audit: audit.list,
  };
}
export type Platform = ReturnType<typeof createPlatform>;

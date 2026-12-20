export interface Version { major: number; minor: number; patch: number; prerelease: (string | number)[]; build: string[] }
const NUM = '(0|[1-9]\\d*)';
const ID = '[0-9A-Za-z-]+';
const VERSION = new RegExp(`^${NUM}\\.${NUM}\\.${NUM}(?:-(${ID}(?:\\.${ID})*))?(?:\\+(${ID}(?:\\.${ID})*))?$`);
const MAX = Number.MAX_SAFE_INTEGER;

export function parse(v: string): Version | null {
  if (typeof v !== 'string') return null;
  const m = VERSION.exec(v);
  if (!m) return null;
  const nums = [m[1], m[2], m[3]].map(Number);
  if (nums.some((n) => n > MAX)) return null;
  const pre = m[4] ? m[4].split('.') : [];
  if (pre.some((id) => /^\d+$/.test(id) && id.length > 1 && id.startsWith('0'))) return null;
  const prerelease = pre.map((id) => (/^\d+$/.test(id) ? Number(id) : id));
  if (prerelease.some((id) => typeof id === 'number' && id > MAX)) return null;
  return { major: nums[0], minor: nums[1], patch: nums[2], prerelease, build: m[5] ? m[5].split('.') : [] };
}

const cmp = (a: number | string, b: number | string): number => (a < b ? -1 : a > b ? 1 : 0);
function compareParsed(a: Version, b: Version): -1 | 0 | 1 {
  for (const k of ['major', 'minor', 'patch'] as const) if (a[k] !== b[k]) return a[k] < b[k] ? -1 : 1;
  const pa = a.prerelease; const pb = b.prerelease;
  if (!pa.length || !pb.length) return pa.length === pb.length ? 0 : pa.length ? -1 : 1;
  for (let i = 0; i < Math.min(pa.length, pb.length); i++) {
    const x = pa[i]; const y = pb[i];
    if (x === y) continue;
    if (typeof x === 'number' && typeof y === 'number') return x < y ? -1 : 1;
    if (typeof x === 'number') return -1;
    if (typeof y === 'number') return 1;
    return cmp(x, y) as -1 | 1;
  }
  return pa.length === pb.length ? 0 : pa.length < pb.length ? -1 : 1;
}
const need = (v: string): Version => { const p = parse(v); if (!p) throw new TypeError(`not a version: ${v}`); return p; };
export const compare = (a: string, b: string): -1 | 0 | 1 => compareParsed(need(a), need(b));
export function sort(versions: string[], descending = false): string[] {
  const items = versions.map((s, i) => ({ s, p: need(s), i }));
  items.sort((x, y) => (compareParsed(x.p, y.p) * (descending ? -1 : 1)) || x.i - y.i);
  return items.map((x) => x.s);
}

// ---- ranges ----
interface Comparator { op: '<' | '<=' | '>' | '>=' | '='; v: Version }
type RangeSet = Comparator[];
const ver = (major: number, minor: number, patch: number, prerelease: (string | number)[] = []): Version => ({ major, minor, patch, prerelease, build: [] });
const bad = (r: string): never => { throw new TypeError(`bad range: ${r}`); };
const isX = (s: string | undefined) => s === undefined || s === '' || s === 'x' || s === 'X' || s === '*';

interface Partial { major: number | null; minor: number | null; patch: number | null; prerelease: (string | number)[] }
function partial(text: string, range: string): Partial {
  const m = /^([^.\-+]+)(?:\.([^.\-+]+))?(?:\.([^.\-+]+))?(?:-([^+]+))?(?:\+(.+))?$/.exec(text);
  if (!m) return bad(range);
  const parts = [m[1], m[2], m[3]];
  const out: (number | null)[] = [];
  let wild = false;
  for (const p of parts) {
    if (p === undefined || wild || isX(p)) { out.push(null); wild = true; continue; }
    if (!/^(0|[1-9]\d*)$/.test(p) || Number(p) > MAX) return bad(range);
    out.push(Number(p));
  }
  let prerelease: (string | number)[] = [];
  if (m[4] !== undefined) {
    if (parts[2] === undefined || out[2] === null) return bad(range);
    const full = parse(`${out[0]}.${out[1]}.${out[2]}-${m[4]}`);
    if (!full) return bad(range);
    prerelease = full.prerelease;
  } else if (m[5] !== undefined && out[2] === null) return bad(range);
  return { major: out[0], minor: out[1], patch: out[2], prerelease };
}
const lo = (p: Partial): Comparator => ({ op: '>=', v: ver(p.major ?? 0, p.minor ?? 0, p.patch ?? 0, p.prerelease) });
const below = (v: Version): Comparator => ({ op: '<', v });

function desugar(op: string, p: Partial, range: string): Comparator[] {
  const { major, minor, patch } = p;
  if (op === '' || op === '=') {
    if (major === null) return [];
    if (minor === null) return [lo(p), below(ver(major + 1, 0, 0))];
    if (patch === null) return [lo(p), below(ver(major, minor + 1, 0))];
    return [{ op: '=', v: ver(major, minor, patch, p.prerelease) }];
  }
  if (op === '~') {
    if (major === null) return [];
    if (minor === null) return [lo(p), below(ver(major + 1, 0, 0))];
    return [lo(p), below(ver(major, minor + 1, 0))];
  }
  if (op === '^') {
    if (major === null) return [];
    if (minor === null) return [lo(p), below(ver(major + 1, 0, 0))];
    if (patch === null) return [lo(p), below(major > 0 ? ver(major + 1, 0, 0) : ver(0, minor + 1, 0))];
    if (major > 0) return [lo(p), below(ver(major + 1, 0, 0))];
    if (minor > 0) return [lo(p), below(ver(0, minor + 1, 0))];
    return [lo(p), below(ver(0, 0, patch + 1))];
  }
  if (major === null) return bad(range);
  const full = minor !== null && patch !== null;
  if (op === '>=') return [lo(p)];
  if (op === '<') return [{ op: '<', v: ver(major, minor ?? 0, patch ?? 0, p.prerelease) }];
  if (op === '>') return full ? [{ op: '>', v: ver(major, minor as number, patch as number, p.prerelease) }] : minor === null ? [{ op: '>=', v: ver(major + 1, 0, 0) }] : [{ op: '>=', v: ver(major, minor + 1, 0) }];
  if (op === '<=') return full ? [{ op: '<=', v: ver(major, minor as number, patch as number, p.prerelease) }] : minor === null ? [below(ver(major + 1, 0, 0))] : [below(ver(major, minor + 1, 0))];
  return bad(range);
}

function parseSet(text: string, range: string): RangeSet {
  const t = text.trim();
  if (t === '') return [];
  const hy = /^(\S+)\s+-\s+(\S+)$/.exec(t);
  if (hy) {
    const a = partial(hy[1], range); const b = partial(hy[2], range);
    const out: Comparator[] = a.major === null ? [] : [lo(a)];
    if (b.major !== null) {
      if (b.minor === null) out.push(below(ver(b.major + 1, 0, 0)));
      else if (b.patch === null) out.push(below(ver(b.major, b.minor + 1, 0)));
      else out.push({ op: '<=', v: ver(b.major, b.minor, b.patch, b.prerelease) });
    }
    return out;
  }
  const out: Comparator[] = [];
  const re = /(>=|<=|>|<|=|~|\^)?\s*([^\s<>=~^]+)/y;
  let at = 0;
  while (at < t.length) {
    re.lastIndex = at;
    const m = re.exec(t);
    if (!m) return bad(range);
    at = re.lastIndex;
    while (t[at] === ' ' || t[at] === '\t') at++;
    out.push(...desugar(m[1] ?? '', partial(m[2], range), range));
  }
  return out;
}

interface Range { sets: RangeSet[] }
function parseRange(range: string): Range {
  if (typeof range !== 'string') return bad(String(range));
  return { sets: range.split('||').map((s) => parseSet(s, range)) };
}
function holds(c: Comparator, v: Version): boolean {
  const r = compareParsed(v, c.v);
  switch (c.op) { case '<': return r < 0; case '<=': return r <= 0; case '>': return r > 0; case '>=': return r >= 0; default: return r === 0; }
}
function inSet(set: RangeSet, v: Version): boolean {
  if (!set.every((c) => holds(c, v))) return false;
  if (!v.prerelease.length) return true;
  return set.some((c) => c.v.prerelease.length > 0 && c.v.major === v.major && c.v.minor === v.minor && c.v.patch === v.patch);
}
const inRange = (r: Range, v: Version) => r.sets.some((s) => inSet(s, v));

export function satisfies(version: string, range: string): boolean {
  const r = parseRange(range);
  const v = parse(version);
  return v !== null && inRange(r, v);
}
export function maxSatisfying(versions: string[], range: string): string | null {
  const r = parseRange(range);
  let best: { s: string; p: Version } | null = null;
  for (const s of versions) {
    const p = parse(s);
    if (!p || !inRange(r, p)) continue;
    if (best === null || compareParsed(p, best.p) > 0) best = { s, p };
  }
  return best ? best.s : null;
}

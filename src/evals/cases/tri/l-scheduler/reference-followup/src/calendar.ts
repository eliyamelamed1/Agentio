// Work days → dates. Saturdays, Sundays and holidays are not work days.
import type { Assignment } from './schedule.ts';

const DAY_MS = 86400000;

function parseDate(s: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  const t = m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : Number.NaN;
  if (!m || new Date(t).toISOString().slice(0, 10) !== s) throw new RangeError(`not a date: ${s}`);
  return t;
}
const iso = (t: number): string => new Date(t).toISOString().slice(0, 10);

export function toCalendar(assignments: Assignment[], start: string, holidays: string[] = []) {
  const off = new Set(holidays.map((h) => iso(parseDate(h))));
  const work = (t: number) => { const d = new Date(t).getUTCDay(); return d !== 0 && d !== 6 && !off.has(iso(t)); };
  const days: string[] = [];
  let t = parseDate(start);
  const dateOf = (n: number): string => {
    while (days.length <= n) { while (!work(t)) t += DAY_MS; days.push(iso(t)); t += DAY_MS; }
    return days[n];
  };
  return assignments.map((a) => ({ ...a, startDate: dateOf(a.start), endDate: dateOf(a.end - 1) }));
}

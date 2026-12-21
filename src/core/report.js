'use strict';
// The anonymized numbers of .agentio/log.jsonl: counts and medians only, never a task line, path or message. Pure; cli.js `report`
// prints them and writes .agentio/report.json. Nothing is sent anywhere: sending is a separate, owner-approved step (issue 157).
const median = (a) => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); };
const bump = (o, k) => { o[k] = (o[k] || 0) + 1; };
/** lines: the parsed events. Returns { tasks, byTier, medianMinutes, blocks, tierGrew, approvedBeforeBuild }. */
function summarize(events) {
  const r = { tasks: 0, byTier: {}, medianMinutes: null, blocks: 0, tierGrew: 0, started: 0 };
  const mins = [];
  for (const e of events) {
    if (!e || typeof e !== 'object') continue;
    if (e.event === 'start') r.started++;
    if (e.event === 'done') { r.tasks++; bump(r.byTier, e.tier === undefined ? 'unknown' : String(e.tier)); if (Number.isFinite(e.minutes)) mins.push(e.minutes); }
    if (e.event === 'blocked') r.blocks++;
    if (e.event === 'tier_grew') r.tierGrew++;
  }
  r.medianMinutes = median(mins);
  return r;
}
function parse(text) { return String(text || '').split('\n').map((l) => { try { return l.trim() ? JSON.parse(l) : null; } catch (e) { return null; } }).filter(Boolean); }
module.exports = { summarize, parse };

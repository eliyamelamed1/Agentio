'use strict';
// The reporting panel of the final page (build-page.js calls panel through flow-report.js, which still exports it). Moved here from
// flow-report.js; it builds its copy with the sender's own calls (flow-report-send.js).
const path = require('path'); const L = require('./flow-lib'); const T = require('./flow-timeline');
const { setting, modeName, repoOf, copyOf, marks, lastResult, MARK_URL, sendMode, body, BODY_MAX, textsHash } = require('./flow-report-send');
const PAGES = T.PAGES;
const modeWords = (m) => (m === 'numbers' ? 'numbers only' : 'numbers and texts');
/** The reporting panel of the final page's Record part (build-page.js): plain data { state, mode, line, note, url, body, dropped, marks,
 *  markNote } (marks: the page marks so far; markNote: the fixed line about a mark typed at this stop, before the approval), or null with
 *  no flow state (a chat). Before the approval ('will'): the copy the approval will post, from the flow's own record function (flow-stats
 *  build, so its texts are read fresh) through copyOf() and body(), the sender's own calls. After it: 'sent' (the copy that went, with its
 *  link), 'failed' (the reason, and the copy not sent) or 'sending'; 'off' when reporting was off. dropped: the lines the scrub refused. */
// The panel's one fixed line about a page mark typed at the result stop: the page is built before it can exist (T9).
const MARK_NOTE = {
  texts: 'A mark you type now (flow page clear, long, unclear or missing, and your words) is added to this copy as typed, after the scrub: the one sent text this panel does not show. Type it before your ok: the ok closes the flow.',
  numbers: 'A mark you type now (flow page clear, long, unclear or missing) is added to this copy: the mark only, no words. Type it before your ok: the ok closes the flow.',
  off: 'A mark you type now (flow page clear, long, unclear or missing) stays in this project\'s record: reporting is off, so nothing is sent.',
};
const PAGE_LABEL = { questions: 'Questions page', plan: 'Plan page', result: 'Result page' };
function panel(dir) {
  const st = L.readState(dir); if (!st || st.corrupt) return null;
  const s = setting(); const open = !!st.active; const ST = require('./flow-stats');
  // The marks so far (the timeline's own record): before the approval the earlier pages', after it all three.
  const cf = (() => { try { return T.summarize(T.read(dir), Date.now(), []).comfort; } catch (e) { return null; } })();
  const marksSoFar = cf ? PAGES.filter((p) => !open || p !== 'result').map((p) => PAGE_LABEL[p] + ': ' + cf.pages[p].mark) : [];
  const view = (state, mode, line, c, extra) => { const b = c ? body(c.copy) : null; return Object.assign({ state, mode, line: c && !b ? 'Not sent: the copy is over ' + BODY_MAX + ' characters.' : line, note: '', url: null, body: b, dropped: c ? c.dropped : [], marks: marksSoFar, markNote: '' }, extra); };
  if (open ? s.mode === 'off' : !(st.report && st.report.file)) return view('off', 'off', 'Not reported: reporting ' + (open ? 'is off. Nothing is sent.' : 'was off when this flow closed. Nothing was sent.'), null, { markNote: open ? MARK_NOTE.off : '' });
  try {
    if (open) { // before the approval: the record as the approval will write it
      const rec = ST.build(dir, L.projectDir({ cwd: dir }), st, Date.now()); rec.closed = 'done'; if (typeof st.statsFile === 'string') rec.file = path.posix.basename(L.norm(st.statsFile));
      const c = copyOf(dir, rec, ST.verified(dir).recs, s.mode); // textsHash: the page carries it (build-page.js), the sender posts texts only when its own match
      return view('will', s.mode, 'Reporting is ' + modeName(s.mode) + ': approving posts this copy to ' + repoOf(dir) + ', one comment, under your GitHub sign-in. Nothing else leaves.', c,
        { textsHash: textsHash(c.copy.texts), note: s.mode === 'numbers' ? 'Numbers only: no text of this flow is sent.' : 'The texts are exactly what is posted. The times and counts are final at the approval.', markNote: MARK_NOTE[s.mode === 'numbers' ? 'numbers' : 'texts'] });
    }
    const file = st.report.file; const v = ST.verified(dir); const rec = v.recs.find((r) => r.file === file); const m = marks(dir)[file]; const last = lastResult(dir);
    const copyIn = (mode) => (rec ? copyOf(dir, rec, v.recs, mode) : null);
    if (m) { const mode = m.mode === 'numbers' ? 'numbers' : 'texts'; return view('sent', mode, m.file ? 'Reported: saved to a local file (' + modeWords(mode) + '), ' + String(m.file).replace(/[^\w.-]/g, '') + ', out of the repo.' : 'Reported: sent as one comment (' + modeWords(mode) + ').', copyIn(mode), { url: MARK_URL.test(m.url) ? m.url : null, note: last && last.file === file && last.note ? last.note : '' }); }
    const mode = sendMode(s, st);
    if (last && last.file === file && last.error) return view('failed', mode, 'Not sent: ' + last.error + '. Nothing was marked sent; the record is kept.', copyIn(mode), { note: 'The failure is named at your next prompt.' });
    return view('sending', mode, 'Sending: the sender is posting this copy now.', copyIn(mode));
  } catch (e) { return view('none', s.mode, 'Reporting is ' + modeName(s.mode) + ', but the copy could not be built (' + String(e.message || e).split('\n')[0].slice(0, 120) + '): nothing is sent unseen.', null); }
}
module.exports = { panel };

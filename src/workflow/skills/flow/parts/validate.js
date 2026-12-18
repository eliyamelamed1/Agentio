'use strict';
// validate(kind, data) -> array of error strings; [] when the data is valid.
// Strict on purpose: a field the parts do not know is an error that names its path, never silently dropped.
// The fields come from pages.md (questions, plan, explain), the fixtures and the real .flow/plan.json.
// The verdict never depends on key order (unknown keys are checked in sorted order).

const A = (t) => ({ arr: t });
const O = (o) => ({ obj: o });
const S = 'str';
const N = 'num';
const B = 'bool';

// a picture entry: an arrow or a part (string), or {t, warn?, k?}
const entry = (v, p, errs) => (typeof v === 'string' ? undefined : check(O({ t: S, warn: B, k: S }), v, p, errs));
const PIC = A(entry);
const FRAME = O({ box: S, rows: A(A(entry)), outs: A(A(entry)) });

// one item: the spec, a task, the summary and a change share it (pages.md "Item")
const ITEM = {
  id: S, map: S, title: S, why: S, today: A(S), todayEnd: S, how: S, after: A(S), afterEnd: S,
  test: A(S), proof: A(S), check: S, watch: A(S), files: A(S), size: S, needs: A(S), code: S,
  todayPic: PIC, afterPic: PIC, howPic: PIC,
  where: S, from: S, covers: A(S), model: S, does: S, estimate: N, tests: A(S), noTest: S,
  kind: S, effort: S, // read by team/lib.js modelFor, as is security (true or 'true')
  security: (v, p, errs) => { if (typeof v !== 'boolean' && v !== 'true' && v !== 'false') errs.push(p + ': expected true or false'); },

};
const SPEC = Object.assign({}, ITEM, {
  agreed: A(S), against: A(S), canBreak: A(S), delivers: A(S), tail: S,
  short: O({ problem: S, fix: S, first: S }),
  page: O({
    today: S, todayPic: FRAME, problem: S, fix: S, fixPics: A(FRAME), spec: S,
    change: A(O({ area: S, items: A(O({ name: S, kind: S, what: S })) })),
  }),
});

// the look (parts/interview-live.js) is on every page: `look` is "live" (older files) or absent
const LOOKS = ['live'];
const LOOK = (v, p, errs) => {
  if (LOOKS.indexOf(v) < 0) errs.push(p + ': unknown look ' + JSON.stringify(v) + ' (known: ' + LOOKS.join(', ') + ')');
};

const PLAN = O({
  look: LOOK, title: S, type: S, estimate: N, lines: N, spec: O(SPEC), tasks: A(O(ITEM)),
  lenses: A(S), // read by factory/lib.js lensesFor
  parts: A(O({ title: S, tasks: A(S), estimate: N, lines: N })),
});

// the pictures of a visible change (.flow/screens.json): paths of image files, after (desktop, phone) and before (the same two)
const VIEWS = { desktop: S, phone: S };
const SCREENS = O(Object.assign({ before: O(VIEWS) }, VIEWS));
const IMPROVE = (v, p, errs) => (Array.isArray(v) ? check(A(S), v, p, errs) : check(O({ none: S }), v, p, errs));
const EXPLAIN = O({
  look: LOOK, title: S,
  summary: O(Object.assign({}, ITEM, { meta: S })),
  changes: A(O(ITEM)),
  review: O({ fixed: A(O({ finding: S, fix: S })), left: A(O({ finding: S, why: S })) }),
  lesson: O({ title: S, card: S, quiz: A(O({ q: S, options: A(S), answer: N, why: S })) }),
  acceptance: A(O({ item: S, proven: B, how: S })),
  notVerified: A(S),
  extras: A(O({ file: S, why: S })),
  unlocks: A(O({ test: S, why: S })),
  parked: A(O({ what: S, why: S })),
  supervisor: A(O({ what: S, verdict: S, why: S })),
  improve: IMPROVE,
  screens: SCREENS,
});

// the interview's four topic groups, in page order (STANDARD.md round 8); a question without one goes in the first
const { GROUPS } = require('./interview-view.js');
const GROUP = (v, p, errs) => {
  if (typeof v !== 'string') errs.push(p + ': expected text');
  else if (GROUPS.indexOf(v) < 0) errs.push(p + ': unknown group "' + v + '" (known: ' + GROUPS.join(', ') + ')');
};
// an option picture is one inline svg, drawn offline: an allow-list of elements and attributes (svg-check.js), refused with the field path
const { svgProblem } = require('./svg-check.js');
const IMG = (v, p, errs) => {
  const why = svgProblem(v);
  if (why) errs.push(p + ': ' + why);
};
const QUESTION = O({
  key: S, label: S, group: GROUP, question: S, example: S, pick: S, pickWhy: S,
  options: A(O({ id: S, title: S, pros: A(S), cons: A(S), gives: S, costs: S, why: S, bars: A(S), img: IMG })),
});
const QUESTIONS_FIELDS = {
  title: S,
  readBack: O({ who: S, examples: A(S), notDoing: A(S) }),
  questions: A(QUESTION),
  sure: N, // how sure Claude is that it understands (0-100); "Enough to plan" from 90
  followUps: A(QUESTION), // questions Claude added after answers; each joins the end of its group
  understanding: O({ score: N, bar: N, unknown: A(S) }), // bar is a number like score (pages.md; build-page.js checks 0-100)
  decided: A(S),
};
// `he` holds the Hebrew text of the fields the interview's look overrides, same shape
const QUESTIONS = O(Object.assign({}, QUESTIONS_FIELDS, { look: LOOK, he: O(QUESTIONS_FIELDS) }));

// `he` overrides by position, so it may not list more questions or options than the page has: [error, ...]
function heOverflow(data) {
  const errs = [];
  const he = data && data.he;
  if (!he || typeof he !== 'object') return errs;
  ['questions', 'followUps'].forEach((list) => {
    if (!Array.isArray(he[list])) return;
    const base = Array.isArray(data[list]) ? data[list] : [];
    if (he[list].length > base.length) errs.push('he.' + list + ': more than the ' + base.length + ' in ' + list);
    he[list].forEach((q, i) => {
      const en = base[i];
      if (en && q && Array.isArray(q.options) && Array.isArray(en.options) && q.options.length > en.options.length) {
        errs.push('he.' + list + '[' + i + '].options: more than the ' + en.options.length + ' in ' + list + '[' + i + '].options');
      }
    });
  });
  return errs;
}

// the build page (build.json): "Step N of 9" (step 1..9 of the flow's nine), the tickets with their state, the current ticket's id
const FLOW_STEPS = 9;
const TICKET_STATES = ['done', 'building', 'waiting'];
const STEP = (v, p, errs) => {
  if (typeof v !== 'number') errs.push(p + ': expected a number');
  else if (!Number.isInteger(v) || v < 1 || v > FLOW_STEPS) errs.push(p + ': expected a whole number from 1 to ' + FLOW_STEPS);
};
const STATE = (v, p, errs) => {
  if (typeof v !== 'string') errs.push(p + ': expected text');
  else if (TICKET_STATES.indexOf(v) < 0) errs.push(p + ': unknown state "' + v + '" (known: ' + TICKET_STATES.join(', ') + ')');
};
const BUILD = O({
  look: LOOK, title: S, step: STEP, current: S,
  tickets: A(O({ id: S, title: S, state: STATE, role: S, skills: A(S), rule: S, model: S, estimate: N })),
});

const KINDS = { questions: QUESTIONS, plan: PLAN, explain: EXPLAIN, build: BUILD };
const KIND_NAMES = ['questions', 'plan', 'explain', 'build'];

const KIND_WORD = { str: 'text', num: 'a number', bool: 'true or false' };
const join = (p, k) => (p ? p + '.' + k : k);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const TYPE_OF = { str: 'string', num: 'number', bool: 'boolean' };

function check(t, v, p, errs) {
  if (typeof t === 'function') return t(v, p, errs);
  if (typeof t === 'string') {
    if (typeof v !== TYPE_OF[t]) errs.push(p + ': expected ' + KIND_WORD[t]);
  } else if (t.arr) {
    if (!Array.isArray(v)) errs.push(p + ': expected a list');
    else v.forEach((x, i) => check(t.arr, x, p + '[' + i + ']', errs));
  } else if (!isObj(v)) {
    errs.push((p || 'data') + ': expected an object');
  } else {
    Object.keys(v).sort().forEach((k) => {
      if (!(k in t.obj)) errs.push(join(p, k) + ': unknown field');
      else check(t.obj[k], v[k], join(p, k), errs);
    });
  }
  return undefined;
}

function validate(kind, data) {
  if (!Object.prototype.hasOwnProperty.call(KINDS, kind)) return ['unknown kind "' + kind + '" (known: ' + KIND_NAMES.join(', ') + ')'];
  const errs = [];
  check(KINDS[kind], data, '', errs);
  if (kind === 'questions' && !errs.length) return heOverflow(data);
  return errs;
}

module.exports = { validate, KINDS: KIND_NAMES, GROUPS };

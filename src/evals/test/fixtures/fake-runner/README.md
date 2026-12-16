Canned answers for `node src/evals/run.js ... --runner fake:<this folder>` (evals/test/run.test.js).
- `results/<case>/<side>.md`: the RESULT.md every run of that side gets; `worklog/<side>.md`: its WORKLOG.md.
- `missing.json`: `{ case: { side: [run numbers] } }` runs that leave no result (a run that failed).
- `scores/<case>.json`: `{ side: [one answer per pair] }`, each `{ check id: yes }`; the fake scorer writes them under the blind labels.
Sides are `a` and `b` here because the fake runner is a test double: it reads key.json. A real scorer never does.

The scheduler counts work days from 0. Managers need real dates.

Add `toCalendar(assignments, start: string, holidays: string[] = [])` and export it from `src/index.ts`. `assignments` is what
`schedule` returns in `assignments`; `start` and each holiday are `YYYY-MM-DD`. Work day 0 is the first work day on or after `start`;
every later work day is the next work day. Saturdays, Sundays and the holidays are not work days. Return the same assignments, in the
same order, each with `startDate` (the date of its first work day) and `endDate` (the date of its last work day) added. A date that is
not a real `YYYY-MM-DD` date throws a `RangeError`.

Code goes in `src/`, tests in `test/`.

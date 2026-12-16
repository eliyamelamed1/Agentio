Feature: implement `parse(text)` in `duration.js`. It reads a duration written by a person and returns it in milliseconds.

- Units: `ms`, `s`, `m`, `h`, `d` (milliseconds, seconds, minutes, hours, days). A number may have a decimal part (`1.5h`).
- Several parts are summed: `1h30m` is 5,400,000. Spaces between parts are allowed (`1h 30m`); case does not matter (`2H`).
- A bare number with no unit is milliseconds (`250`).
- Anything else throws an `Error` whose message names the text it could not read: an empty string, an unknown unit (`5y`), a
  unit with no number (`h`), a negative number, or text that is not a string.

The package has no dependencies; keep it that way.

'use strict';
// The task tier from fixed rules: 0 small, 1 a few steps, 2 large, risky or unclear. Pure.
const FILE_THRESHOLD = 3;
function tierFor(input) {
  const { files, risk, clear } = input || {};
  const steps = (input && input.steps) === undefined ? 1 : input.steps;
  if (!Number.isInteger(files) || files < 0) throw new Error('files must be a whole number, 0 or more');
  if (typeof risk !== 'boolean') throw new Error('risk must be true or false');
  if (typeof clear !== 'boolean') throw new Error('clear must be true or false');
  if (!Number.isInteger(steps) || steps < 1) throw new Error('steps must be a whole number, 1 or more');
  if (risk) return { tier: 2, why: 'risky area' };
  if (!clear) return { tier: 2, why: 'not clear yet' };
  if (files >= FILE_THRESHOLD) return { tier: 2, why: files + ' files' };
  if (steps > 1) return { tier: 1, why: steps + ' steps' };
  return { tier: 0, why: 'small, clear, no risk' };
}
module.exports = { tierFor, FILE_THRESHOLD };

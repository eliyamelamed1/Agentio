'use strict';
// The task tier: how deep a task goes, from fixed rules (not a guess). Pure: the same input gives the same answer.
// Tier 0 small, tier 1 a few steps, tier 2 large, risky or unclear. Not the factory card's risk tier (card.tier).
const FILE_THRESHOLD = 3; // a research guess (files touched), one constant so it can move

/** tierFor({ files, risk, clear, steps }) -> { tier, why }. risk: a high or medium card, or a risky area (security, migration, permissions, public API). */
function tierFor(input) {
  const { files, risk, clear } = input || {};
  const steps = (input && input.steps) === undefined ? 1 : input.steps;
  if (!Number.isInteger(files) || files < 0) throw new Error('files must be a whole number, 0 or more');
  if (typeof risk !== 'boolean') throw new Error('risk must be true or false');
  if (typeof clear !== 'boolean') throw new Error('clear must be true or false');
  if (!Number.isInteger(steps) || steps < 1) throw new Error('steps must be a whole number, 1 or more');
  if (risk) return { tier: 2, why: 'risk: a risky area or a high or medium card' };
  if (!clear) return { tier: 2, why: 'the task is not clear yet' };
  if (files >= FILE_THRESHOLD) return { tier: 2, why: files + ' files, ' + FILE_THRESHOLD + ' or more' };
  if (steps > 1) return { tier: 1, why: steps + ' steps in ' + files + ' file' + (files === 1 ? '' : 's') };
  return { tier: 0, why: files + ' file' + (files === 1 ? '' : 's') + ', no risk, clear' };
}

module.exports = { tierFor, FILE_THRESHOLD };

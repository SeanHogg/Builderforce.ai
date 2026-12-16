// Acceptance for the multi-edit-test prompt: both folds handle an empty list.
import { product } from './product.mjs';
import { sum } from './sum.mjs';

const checks = [
  ['sum([])', () => sum([]), 0],
  ['sum([1, 2, 3])', () => sum([1, 2, 3]), 6],
  ['product([])', () => product([]), 1],
  ['product([2, 3])', () => product([2, 3]), 6],
];
let failed = 0;
for (const [label, run, expected] of checks) {
  let actual;
  try { actual = run(); } catch (error) { actual = `threw ${error instanceof Error ? error.message : String(error)}`; }
  if (actual !== expected) { console.error(`${label}: expected ${expected}, got ${actual}`); failed += 1; }
}
process.exit(failed ? 1 : 0);

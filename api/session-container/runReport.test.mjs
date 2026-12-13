/**
 * WC-G019 — the container keeps no second copy of the run report. Plain `node --test`.
 * (The report itself, and the due-work fold, are tested in `packages/agent-workforce/src/runReport.test.ts`.)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as runReport from './runReport.mjs';

test('regression: the workforce report and the due-work fold live in agent-workforce only — no copy here', () => {
  assert.deepEqual(Object.keys(runReport), ['withRunScope']);
});

/**
 * WC-G019 — what a finished workforce run reports. Plain `node --test`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { workforceRunReport } from './runReport.mjs';

test('a workforce whose grants still wait is a blocked (failed) run, never accepted on a person\'s behalf', () => {
  assert.equal(workforceRunReport({ grants: 'pending', assignments: [] }).status, 'failed');
});

test('a failed assignment fails the run and counts it', () => {
  const report = workforceRunReport({ grants: 'accepted', assignments: [{ status: 'done' }, { status: 'failed' }] });
  assert.deepEqual(report, { status: 'failed', detail: '1 of 2 assignments failed' });
});

test('finished assignments succeed, with singular and plural detail', () => {
  assert.equal(workforceRunReport({ assignments: [{ status: 'done' }] }).detail, 'the workforce finished 1 assignment');
  assert.equal(workforceRunReport({ assignments: [{ status: 'done' }, { status: 'done' }] }).detail, 'the workforce finished 2 assignments');
});

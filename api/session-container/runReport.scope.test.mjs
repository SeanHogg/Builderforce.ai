/**
 * WC-G020 / WC-G023 — the scope of a scheduled wake in the container. Plain `node --test`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withRunScope } from './runReport.mjs';
import { pluginConfig } from './workforceRun.mjs';

test('regression: the plugin gets the approved grants and the due objects, and nothing it does not need', () => {
  const approvedGrants = { fingerprint: 'f', grants: {}, approvedBy: 'u', approvedAt: 't' };
  // An objects-only wake does not start the whole team on its objectives.
  assert.deepEqual(pluginConfig({ approvedGrants, dueObjectIds: ['o1'], sessionDue: false }), { autostart: false, approvedGrants, dueObjectIds: ['o1'], sessionDue: false });
  assert.deepEqual(pluginConfig({}), { autostart: true });
  assert.deepEqual(pluginConfig({ approvedGrants: null, dueObjectIds: [], sessionDue: true }), { autostart: true });
});

test('the report names the objects a wake was for', () => {
  const base = { status: 'succeeded', detail: 'the workforce finished 1 assignment' };
  assert.equal(withRunScope(base, undefined).detail, base.detail);
  assert.match(withRunScope(base, { dueObjectIds: ['a', 'b'], sessionDue: false }).detail, /a wake for 2 objects/);
  assert.match(withRunScope(base, { dueObjectIds: ['a'] }).detail, /the session run, with 1 object /);
});

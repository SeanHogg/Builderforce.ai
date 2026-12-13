/**
 * Shared container modules are copied, never re-written. Plain `node --test`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { syncShared, SHARED_MODULES } from './syncShared.mjs';

test('regression: the session container receives the QA container\'s storage-state builder as a copy', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sync-'));
  const from = path.join(dir, 'a.mjs');
  const to = path.join(dir, 'b.mjs');
  fs.writeFileSync(from, 'export const x = 1;\n');
  assert.deepEqual(syncShared([{ from, to }]), [to]);
  assert.equal(fs.readFileSync(to, 'utf8'), 'export const x = 1;\n');
});

test('the shared modules this container needs are declared', () => {
  assert.ok(SHARED_MODULES.some((m) => m.to.endsWith('sessionBrowserState.mjs') && m.from.endsWith('browserSessionState.mjs')));
});

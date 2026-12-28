import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runtimeFindings, scanRuntimePerformance } from '../../packages/agent-tools/src/scan/node/index.mjs';

test('enforces the supplied module budget and reports growth per operation', () => {
  const small = { bytes: 80, steps: 20 };
  const startup = { name: 'host', modules: 7, limit: 7 };
  assert.deepEqual(runtimeFindings({ startup, queries: [
    { name: 'stable', small, large: { bytes: 80, steps: 19 } },
  ] }, 'fixture'), []);
  const issues = runtimeFindings({ startup: { ...startup, modules: 8 }, queries: [
    { name: 'a', small, large: { bytes: 88, steps: 20 } },
    { name: 'b', small, large: { bytes: 80, steps: 21 } },
  ] }, 'fixture');
  assert.deepEqual(issues.map(i => [i.ruleId, i.target]), [
    ['startup-module-count', 'host'],
    ['filtered-query-bytes', 'a'],
    ['filtered-query-steps', 'b'],
  ]);
  assert.throws(() => runtimeFindings({ startup: { name: 'app', modules: 1 } }, 'fixture'), /Invalid count/);
});

test('isolates cached imports, setup allocations, buffer views and verification', t => {
  const dir = mkdtempSync(join(tmpdir(), 'runtime-scan-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const fixture = join(dir, 'fixture.mjs');
  writeFileSync(join(dir, 'entry.mjs'), 'export default 1;');
  writeFileSync(fixture, `
    import assert from 'node:assert/strict';
    const original = Uint16Array;
    export const startup = { name: 'app', limit: 1, run: () => import('./entry.mjs') };
    export const queries = [{ name: 'lookup', small: 2, large: 4, prepare(size) {
      const data = new Uint8Array(size * 4);
      return {
        *run() {
          new Uint8Array(data.buffer);
          for (let i = 0; i < size; i++) yield;
          return new Uint16Array(size);
        },
        verify(value) { assert.equal(Uint16Array, original); assert.equal(value.length, size); }
      };
    }}];
  `);
  const report = scanRuntimePerformance(fixture);
  assert.deepEqual(scanRuntimePerformance(fixture), report);
  assert.equal(report.metrics.startup.modules, 1);
  assert.deepEqual(report.metrics.queries[0].small, { bytes: 4, steps: 2 });
  assert.deepEqual(report.metrics.queries[0].large, { bytes: 8, steps: 4 });
  assert.equal(report.total, 2);
});

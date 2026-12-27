import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const command = fileURLToPath(new URL('./report-complexity.mjs', import.meta.url));

test('compares both revisions with one scorer and resolves files from the calling directory', () => {
  const cwd = fileURLToPath(new URL('../packages/agent-tools/', import.meta.url));
  const result = execFileSync(process.execPath, [
    command, '--json', '--base', 'HEAD', 'src/knowledge/codeComplexity.ts', '../run-delta/src/rules/complexityMetric.ts',
  ], { cwd, encoding: 'utf8' });
  const rows = JSON.parse(result);
  assert.equal(rows.length, 2);
  assert.ok(rows[0].max >= rows[1].max);
  assert.ok(rows.some(row => row.path === 'packages/agent-tools/src/knowledge/codeComplexity.ts'));
  for (const row of rows) {
    assert.ok(row.line > 0);
    assert.ok(row.previousTotal >= row.previousMax && row.previousMax > 0);
    assert.ok(row.total >= row.max && row.max > 0);
  }
});

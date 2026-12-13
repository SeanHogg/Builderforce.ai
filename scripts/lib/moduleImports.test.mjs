/** moduleImports helpers (plain node:test). */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isCheckedTsSource } from './moduleImports.mjs';

test('isCheckedTsSource accepts .ts and .tsx sources', () => {
  assert.equal(isCheckedTsSource('src/a.ts'), true);
  assert.equal(isCheckedTsSource('src/ui/B.tsx'), true);
});

test('isCheckedTsSource rejects declarations, tests, specs and other extensions', () => {
  assert.equal(isCheckedTsSource('src/a.d.ts'), false);
  assert.equal(isCheckedTsSource('src/a.test.ts'), false);
  assert.equal(isCheckedTsSource('src/a.spec.tsx'), false);
  assert.equal(isCheckedTsSource('src/a.js'), false);
  assert.equal(isCheckedTsSource('src/a.mts'), false);
  assert.equal(isCheckedTsSource('src/a.ts.map'), false);
});

test('regression: isCheckedTsSource keeps the rule both guards had (a name that merely contains "test" is checked)', () => {
  assert.equal(isCheckedTsSource('src/latest.ts'), true);
  assert.equal(isCheckedTsSource('src/testing/helper.ts'), true);
  assert.equal(isCheckedTsSource('src/a.test-util.ts'), true);
});

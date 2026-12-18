/** moduleImports helpers (plain node:test). */
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createImportScanner, isCheckedTsSource } from './moduleImports.mjs';
import { loadParser } from './oxcParse.mjs';

test('regression: reachFrom a non-script entry (an exported ./tokens.css) reaches only itself and never parses it', async () => {
  // The parser now THROWS on a file it cannot parse; a package's CSS export is an entry, not JavaScript.
  const ts = loadParser(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..'));
  const dir = mkdtempSync(join(tmpdir(), 'module-imports-'));
  try {
    const css = join(dir, 'tokens.css');
    writeFileSync(css, ':root { --bf-x: 1px; }\n');
    const scanner = createImportScanner({ ts, repoRoot: dir });
    assert.deepEqual([...await scanner.reachFrom(css, dir)], [css]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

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

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

test('parallel and serial scans share cross-folder cycles, duplicates and owner checks', t => {
  const work = mkdtempSync(join(tmpdir(), 'analysis-tree-'));
  t.after(() => rmSync(work, { recursive: true, force: true }));
  const root = join(work, 'repo');
  function put(name, text) {
    const path = join(root, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  }
  const body = 'export function total(values: number[]) {\n' +
    '  let result = 0;\n  for (const value of values) {\n' +
    '    if (value > 50) result += value * 2;\n    else if (value < 10) result += value * 3;\n' +
    '    else result += value;\n  }\n  return Math.floor(result / values.length);\n}\n';
  put('one/a.ts', "import '../two/b';\n" + body);
  put('two/b.ts', "import '../one/a';\n" + body);
  put('frontend/src/i18n/messages/en.json', '{}');
  put('frontend/src/page.tsx', "const t = useTranslations(); t('absent');");
  put('api/src/schema.ts', "export const items = pgTable('items', {\n qty: integer('qty'),\n});");
  put('api/migrations/0001.sql', 'CREATE TABLE items (id int);');

  function scan(folder, args) {
    const out = join(work, folder);
    const script = fileURLToPath(new URL('./scan-codebase.mjs', import.meta.url));
    const proc = spawnSync(process.execPath, [script, '--root', root, '--out', out, ...args], { encoding: 'utf8', timeout: 240_000 });
    assert.equal(proc.status, 0, proc.stderr + proc.stdout);
    return JSON.parse(readFileSync(join(out, 'findings.json'), 'utf8'));
  }
  const parallel = scan('parallel', ['--all', '--jobs', '3']);
  assert.deepEqual(parallel, scan('serial', []));
  for (const id of ['cycle', 'duplicate-implementation', 'check:schema', 'check:i18n-keys']) {
    assert.ok(parallel.some(f => f.ruleId === id), id);
  }
});

test('every owner check is a snapshot rule, a test or an explicit host check', async () => {
  const { registerGuards } = await import('../packages/agent-tools/src/scan/node/guardReport.mjs');
  const { projectRules } = await import('../packages/agent-tools/src/scan/projectRules.mjs');
  const registered = new Set();
  for (const path of ['api/scripts/checks', 'frontend/scripts/checks', 'frontend/scripts/edit-ratchets']) {
    const owner = await import('../' + path + '.manifest.mjs');
    for (const row of registerGuards(owner.default, owner.fileRules)) {
      if (row.snapshotRule) registered.add(row.snapshotRule);
      else {
        assert.ok(!path.endsWith('edit-ratchets'), row.id);
        assert.ok(row.requires || row.file.includes('.test.'), row.id);
      }
    }
  }
  for (const rule of projectRules) assert.ok(registered.has(rule), rule.id);
});

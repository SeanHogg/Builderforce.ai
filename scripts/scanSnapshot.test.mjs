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
  put('frontend/src/i18n/messages/en.json', '{"title":"Open Synapse"}');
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
  for (const id of ['cycle', 'duplicate-implementation', 'check:schema', 'check:i18n-keys', 'check:retired-names']) {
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

test('worker scans preserve ordered findings, coverage and cross-file rule inputs', t => {
  const work = mkdtempSync(join(tmpdir(), 'scan-workers-'));
  t.after(() => rmSync(work, { recursive: true, force: true }));
  const root = join(work, 'root');
  function put(path, text) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  for (let i = 0; i < 1000; i++) put('src/f' + i + '.ts', 'export const n = ' + i + ';');
  put('frontend/package.json', '{}');
  put('frontend/tsconfig.json', '{}');
  put('frontend/src/page.ts', "import 'missing-package';");
  put('api/src/application/llm/builtinMcpService.ts', "const tools = [{ id: 'toy.lookup' }];");
  put('api/src/uses.ts', "const prompt = 'please run toy.lookup now';");
  const body = 'export function sum(values: number[]) { let result = 0; for (const n of values) { if (n > 0) result += n * 2; else result -= n * 4; } return result / values.length; }';
  put('a/first.ts', "import '../b/second';\n" + body);
  put('b/second.ts', "import '../a/first';\n" + body);
  put('src/huge.ts', '// line\n'.repeat(1002) + 'export const done = true;');
  put('src/bad.ts', "export const x = eval('x');");
  function run(jobs) {
    const out = join(work, String(jobs));
    const script = fileURLToPath(new URL('./scan-codebase.mjs', import.meta.url));
    const proc = spawnSync(process.execPath, [script, '--root', root, '--out', out, '--all', '--jobs', String(jobs), '--no-cache'], { encoding: 'utf8', timeout: 180_000 });
    assert.equal(proc.status, 0, proc.stderr + proc.stdout);
    return ['findings', 'coverage', 'meta'].map(name => JSON.parse(readFileSync(join(out, name + '.json'), 'utf8')));
  }
  const [rows, coverage, meta] = run(4);
  const [serial, reference, other] = run(1);
  assert.deepEqual(rows, serial);
  assert.deepEqual(coverage, reference);
  assert.deepEqual(meta.skipped, other.skipped);
  for (const id of ['god-module', 'check:declared-deps', 'check:prompt-tools', 'cycle', 'duplicate-implementation', 'sast.eval']) {
    assert.ok(rows.some(f => f.ruleId === id), id);
  }
});

test('report reuse requires exact input contents, paths, settings and intact reports', async t => {
  const { snapshotKey, recordReports, readReports } = await import('../packages/agent-tools/src/scan/node/scanCache.mjs');
  const work = mkdtempSync(join(tmpdir(), 'scan-cache-'));
  t.after(() => rmSync(work, { recursive: true, force: true }));
  const key = snapshotKey(new Map([['a', 'one']]), ['default']);
  for (const file of ['findings.json', 'coverage.json', 'meta.json', 'code-health.json']) writeFileSync(join(work, file), '{}');
  recordReports(work, key);
  assert.ok(readReports(work, key));
  for (const [file, text, option] of [['a', 'two', 'default'], ['b', 'one', 'default'], ['a', 'one', 'other']]) {
    assert.equal(readReports(work, snapshotKey(new Map([[file, text]]), [option])), undefined);
  }
  writeFileSync(join(work, 'coverage.json'), 'edited');
  assert.equal(readReports(work, key), undefined);
});

test('regression: a cached report carries code health, and a stale or missing code-health.json is a cache miss', async t => {
  const { recordReports, readReports } = await import('../packages/agent-tools/src/scan/node/scanCache.mjs');
  const work = mkdtempSync(join(tmpdir(), 'scan-cache-health-'));
  t.after(() => rmSync(work, { recursive: true, force: true }));
  const health = join(work, 'code-health.json');
  for (const file of ['findings.json', 'coverage.json', 'meta.json']) writeFileSync(join(work, file), '{}');
  writeFileSync(health, '{"measured":3}');
  recordReports(work, 'key');
  assert.deepEqual(readReports(work, 'key').health, { measured: 3 });
  writeFileSync(health, '{"measured":4}');
  assert.equal(readReports(work, 'key'), undefined);
  rmSync(health);
  assert.equal(readReports(work, 'key'), undefined);
});

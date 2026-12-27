import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { runFileRules, guardReport } from '../../packages/agent-tools/src/scan/node/index.mjs';
import { syntaxCollector } from '../../packages/agent-tools/src/scan/syntaxRules.mjs';
import { hasGeneratedLine } from '../../packages/agent-tools/src/scan/paths.mjs';

test('file ratchets lower only selected targets and refuse growth even during updates', t => {
  const root = mkdtempSync(join(tmpdir(), 'file-rules-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, 'frontend/src');
  mkdirSync(dir, { recursive: true });
  const baseline = join(root, 'baseline.txt');
  const rows = [{ id: 'check:raw-storage', targets: ['frontend/src'], baseline }];
  const file = join(dir, 'demo.ts');
  writeFileSync(file, 'localStorage.getItem("x");');
  const keep = '["guard","check:raw-storage","api/src/file.ts",1]';
  writeFileSync(baseline, keep + '\n');
  const result = runFileRules(root, rows, true);
  assert.equal(result[0].code, 1);
  assert.equal(readFileSync(baseline, 'utf8'), keep + '\n');
  assert.equal(guardReport(result).findings[0].file, 'frontend/src/demo.ts');
  writeFileSync(baseline, keep + '\n' + result[0].keys[0] + '\n');
  assert.equal(runFileRules(root, rows)[0].code, 0);
  writeFileSync(file, '');
  assert.equal(runFileRules(root, rows)[0].code, 1);
  assert.equal(runFileRules(root, rows, true)[0].code, 0);
  assert.equal(readFileSync(baseline, 'utf8'), keep + '\n');
});

test('the syntax port consumes an overlapping file once', () => {
  const file = 'api/src/fixture.ts', text = "import './ref'; try {} catch {}";
  const input = syntaxCollector(new Map([[file, text]]), true, true);
  const result = { program: { type: 'Program', body: [] } };
  input.consume(file, text, result);
  assert.equal(input.pending.size, 0);
  assert.deepEqual(input.imports.get(file), []);
  input.consume(file, text, { get program() { throw Error('duplicate processing'); } });
});

test('bundle detection preserves the 3000 character threshold per line', () => {
  const source = 'x'.repeat(2999);
  assert.equal(hasGeneratedLine(source + '\n' + source), false);
  assert.equal(hasGeneratedLine(source + '\n' + source + 'x'), true);
});

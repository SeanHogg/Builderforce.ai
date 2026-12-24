/**
 * scan-codebase after its split: the scanned extensions come from the grammar registry, and the duplicates analyzer is bound
 * to the tree-sitter port (a Rust copy is measured). `node --test scripts/scanCodebaseSyntax.test.mjs`.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { duplicatesOptions } from './lib/scanCodebaseAnalyzers.mjs';
import { NON_CODE_TEXT_EXTENSIONS, textExtensions } from './lib/scanCodebaseWalk.mjs';

const SCRIPT = resolve(dirname(fileURLToPath(import.meta.url)), 'scan-codebase.mjs');

test('regression: the scanned extensions are every grammar extension plus the non-code text formats', () => {
  const ext = textExtensions({ rs: {}, kt: {}, h: {} });
  assert.deepEqual([...ext].sort(), ['.h', '.kt', '.rs', ...NON_CODE_TEXT_EXTENSIONS].sort());
});

test('regression: the duplicates analyzer options carry the tree-sitter syntax port', () => {
  const syntax = { parse: () => null };
  const parse = () => null;
  const options = duplicatesOptions({ cache: 'c', parse, syntax, onError: () => {} });
  assert.equal(options.syntax, syntax);
  assert.equal(options.parse, parse);
  assert.deepEqual(options.dirs, ['']);
});

const RUST_BODY = [
  '    let mut out = Vec::new();',
  '    for item in items.iter() {',
  '        if item.enabled && !item.name.is_empty() { out.push(item.name.trim().to_lowercase()); }',
  '    }',
  '    out.sort();',
  '    out.dedup();',
  '    out',
].join('\n');

test('regression: a whole-tree scan measures a Rust copy through the tree-sitter port', () => {
  const work = mkdtempSync(join(tmpdir(), 'scan-codebase-rs-'));
  try {
    const root = join(work, 'fixture');
    mkdirSync(join(root, 'src'), { recursive: true });
    for (const file of ['a.rs', 'b.rs']) writeFileSync(join(root, 'src', file), `pub fn enabled_names(items: &[Item]) -> Vec<String> {\n${RUST_BODY}\n}\n`);
    const out = join(work, 'out');
    const run = spawnSync(process.execPath, [SCRIPT, '--root', root, '--out', out, '--only', 'run-delta'], { encoding: 'utf8', timeout: 240_000 });
    assert.equal(run.status, 0, `scan failed:\n${run.stdout}\n${run.stderr}`);
    const findings = JSON.parse(readFileSync(join(out, 'findings.json'), 'utf8'));
    const dup = findings.find((f) => f.ruleId === 'duplicate-implementation');
    assert.ok(dup, `no duplicate finding; got ${findings.map((f) => `${f.ruleId}@${f.file}`).join(', ')}`);
    assert.match(dup.message, /src\/a\.rs:\d+ \| src\/b\.rs:\d+/);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

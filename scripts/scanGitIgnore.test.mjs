import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { it } from 'node:test';
import { fileURLToPath } from 'node:url';

const SCRIPT = resolve(dirname(fileURLToPath(import.meta.url)), 'scan-codebase.mjs');

it('applies Git ignore rules before reading files, keeping tracked and negated paths', (t) => {
  const work = mkdtempSync(join(tmpdir(), 'scan-git-ignore-'));
  t.after(() => rmSync(work, { recursive: true, force: true }));
  const root = join(work, 'ignored-fixture');
  const out = join(work, 'ignored-output');
  mkdirSync(join(root, 'private'), { recursive: true });
  mkdirSync(join(root, 'src'));
  execFileSync('git', ['init', '-q'], { cwd: root });
  writeFileSync(join(root, '.gitignore'), 'private/\n.env\n');
  writeFileSync(join(root, 'src/.gitignore'), '*.ts\n!visible.ts\n');
  for (const path of ['.env', 'private/local.ts', 'src/ignored.ts', 'src/tracked.ts', 'src/visible.ts']) {
    writeFileSync(join(root, path), 'export const check = (s: string) => eval(s);\n');
  }
  execFileSync('git', ['add', '-f', 'src/tracked.ts'], { cwd: root });
  execFileSync(process.execPath, [SCRIPT, '--all', '--root', root, '--out', out]);
  const report = JSON.parse(readFileSync(join(out, 'meta.json'), 'utf8'));
  assert.equal(report.filesScanned, 2);
  assert.equal(report.stats.ignoredFiles, 2);
  assert.equal(report.stats.ignoredDirs, 1);
  const hits = JSON.parse(readFileSync(join(out, 'findings.json'), 'utf8'));
  assert.deepEqual([...new Set(hits.map(f => f.file))].sort(), ['src/tracked.ts', 'src/visible.ts']);
});

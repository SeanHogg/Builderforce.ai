/**
 * WC-G019 — the run body's project files written into the launcher's directory. Plain `node --test`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { projectPathProblem, writeProjectFiles } from './projectFiles.mjs';

test('refuses paths that could leave the project', () => {
  for (const bad of ['', '../x', 'a/../../x', '/etc/passwd', 'C:\\x', '\\x', 'a\0b']) assert.ok(projectPathProblem(bad), bad);
  for (const good of ['builderforce.json', 'src/app/index.ts', '.builderforce/builderforce.json']) assert.equal(projectPathProblem(good), null, good);
});

test('writes nested files and returns the count', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'bf-pf-'));
  try {
    const count = await writeProjectFiles(dir, { 'builderforce.json': '{}', 'src/a/b.txt': 'hi' });
    assert.equal(count, 2);
    assert.equal(await readFile(path.join(dir, 'src/a/b.txt'), 'utf8'), 'hi');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('a bad path throws naming the path and writes nothing outside', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'bf-pf-'));
  try {
    await assert.rejects(writeProjectFiles(dir, { '../escape.txt': 'x' }), /escape\.txt.*leaves the project/);
    await assert.rejects(writeProjectFiles(dir, { 'ok.txt': 5 }), /not text/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

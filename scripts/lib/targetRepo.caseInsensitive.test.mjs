/** The pattern manifests (`*.csproj`) are listed in any letter case, as the registry's `/i` pattern matches them. Run with plain `node --test`. */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { SCOPE_MANIFEST_PATTERNS } from '../../packages/code/src/walk/ecosystems.ts';
import { git } from './git.mjs';
import { listScopeManifests, manifestPathspecs } from './targetRepo.mjs';

test('caseInsensitiveGlobs makes only the pattern globs :(glob,icase); exact names keep :(glob)', () => {
  assert.deepEqual(manifestPathspecs(['go.mod'], ['*.csproj'], { caseInsensitiveGlobs: true }), [':(glob)**/go.mod', ':(glob,icase)**/*.csproj']);
  assert.deepEqual(manifestPathspecs(['go.mod'], ['*.csproj']), [':(glob)**/go.mod', ':(glob)**/*.csproj']);
});

test('regression: App.CSPROJ is listed as a scope manifest (git was asked for *.csproj case-sensitively)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bf-target-repo-icase-'));
  try {
    const run = (args) => git(args, { cwd: dir, trim: true });
    run(['init', '-q']);
    run(['config', 'core.ignorecase', 'false']);
    for (const [path, text] of Object.entries({ 'App/App.CSPROJ': '<Project/>\n', 'Lib/Lib.csproj': '<Project/>\n', 'web/package.json': '{}\n', 'web/Package.JSON.bak': '\n' })) {
      mkdirSync(join(dir, path, '..'), { recursive: true });
      writeFileSync(join(dir, path), text);
    }
    run(['add', '-A']);
    const names = ['package.json'];
    const isScopeManifestPath = (p) => {
      const name = p.split('/').pop() ?? '';
      return names.includes(name) || SCOPE_MANIFEST_PATTERNS.some((re) => re.test(name));
    };
    const listed = listScopeManifests(dir, { names, isScopeManifestPath, skipDirs: [] }).sort();
    assert.deepEqual(listed, ['App/App.CSPROJ', 'Lib/Lib.csproj', 'web/package.json']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

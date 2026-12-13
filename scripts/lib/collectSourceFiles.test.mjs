/** The shared walker behind every guard (plain node:test; registered in frontend/scripts/checks.manifest.mjs). */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { test } from 'node:test';
import { collectSourceFiles, isNonTestTs } from './collectSourceFiles.mjs';
import { sha256File, walkFiles } from './hashTree.mjs';

function withTree(files, run) {
  const root = mkdtempSync(join(tmpdir(), 'collect-source-'));
  try {
    for (const name of files) {
      const full = join(root, name);
      mkdirSync(join(full, '..'), { recursive: true });
      writeFileSync(full, '');
    }
    run(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const rels = (root, found) => found.map((f) => relative(root, f).split(sep).join('/')).sort();

test('defaults to every .ts and .tsx file, recursively', () => {
  withTree(['a.ts', 'b.tsx', 'c.js', 'c.css', 'deep/d.ts', 'deep/er/e.tsx', 'deep/f.json'], (root) => {
    assert.deepEqual(rels(root, collectSourceFiles(root)), ['a.ts', 'b.tsx', 'deep/d.ts', 'deep/er/e.tsx']);
  });
});

test('returns absolute paths', () => {
  withTree(['a.ts'], (root) => {
    assert.deepEqual(collectSourceFiles(root), [join(root, 'a.ts')]);
  });
});

test('match takes a RegExp or a name predicate', () => {
  withTree(['a.mjs', 'b.js', 'c.wasm', 'x/d.test.ts', 'x/e.ts'], (root) => {
    assert.deepEqual(rels(root, collectSourceFiles(root, { match: /\.(m?js|wasm)$/ })), ['a.mjs', 'b.js', 'c.wasm']);
    assert.deepEqual(rels(root, collectSourceFiles(root, { match: (n) => /\.ts$/.test(n) && !/\.test\.ts$/.test(n) })), ['x/e.ts']);
  });
});

test('skipDirs are never descended into, at any depth', () => {
  withTree(['a.ts', 'node_modules/b.ts', 'x/node_modules/c.ts', '.next/d.ts', 'x/e.ts'], (root) => {
    assert.deepEqual(rels(root, collectSourceFiles(root, { skipDirs: ['node_modules', '.next'] })), ['a.ts', 'x/e.ts']);
  });
});

test('regression: a missing dir throws by default and is [] with missingOk', () => {
  withTree(['a.ts'], (root) => {
    const gone = join(root, 'nope');
    assert.throws(() => collectSourceFiles(gone));
    assert.deepEqual(collectSourceFiles(gone, { missingOk: true }), []);
  });
});

test('skip is a predicate on directory names, alongside skipDirs', () => {
  withTree(['a.ts', 'gen-1/b.ts', 'node_modules/c.ts', 'x/d.ts'], (root) => {
    const found = collectSourceFiles(root, { skipDirs: ['node_modules'], skip: (name) => name.startsWith('gen-') });
    assert.deepEqual(rels(root, found), ['a.ts', 'x/d.ts']);
  });
});

test('allowFile: a file as dir gives [file] when match accepts it, [] when not; without it, it throws', () => {
  withTree(['a.ts', 'b.json'], (root) => {
    assert.deepEqual(collectSourceFiles(join(root, 'a.ts'), { allowFile: true }), [join(root, 'a.ts')]);
    assert.deepEqual(collectSourceFiles(join(root, 'b.json'), { allowFile: true }), []);
    assert.throws(() => collectSourceFiles(join(root, 'a.ts')));
  });
});

test('regression: moduleImports behaviour (missingOk + allowFile + skip names) keeps its file set', () => {
  withTree(['a.mts', 'node_modules/b.ts', 'x/c.jsx', 'x/d.md'], (root) => {
    const opts = { match: /\.[cm]?[jt]sx?$/, skipDirs: new Set(['node_modules']), missingOk: true, allowFile: true };
    assert.deepEqual(rels(root, collectSourceFiles(root, opts)), ['a.mts', 'x/c.jsx']);
    assert.deepEqual(collectSourceFiles(join(root, 'gone'), opts), []);
    assert.deepEqual(collectSourceFiles(join(root, 'x', 'c.jsx'), opts), [join(root, 'x', 'c.jsx')]);
  });
});

test('isNonTestTs accepts .ts, rejects .test.ts, .tsx and other extensions', () => {
  assert.equal(isNonTestTs('a.ts'), true);
  assert.equal(isNonTestTs('a.test.ts'), false);
  assert.equal(isNonTestTs('a.tsx'), false);
  assert.equal(isNonTestTs('a.d.ts'), true);
  assert.equal(isNonTestTs('a.js'), false);
  withTree(['schema.ts', 'schema.test.ts', 'x/y.ts', 'x/z.tsx'], (root) => {
    assert.deepEqual(rels(root, collectSourceFiles(root, { match: isNonTestTs })), ['schema.ts', 'x/y.ts']);
  });
});

/** A tree with a real file, a file link and a directory link; null where the platform will not create links. */
function withLinks(run) {
  const root = mkdtempSync(join(tmpdir(), 'collect-links-'));
  try {
    mkdirSync(join(root, 'real'));
    writeFileSync(join(root, 'real', 'in.ts'), '');
    writeFileSync(join(root, 'a.ts'), '');
    try {
      symlinkSync(join(root, 'a.ts'), join(root, 'file-link.ts'), 'file');
      symlinkSync(join(root, 'real'), join(root, 'dir-link'), 'dir');
    } catch {
      return null;
    }
    return run(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('sorted: entries of each directory are visited in name order, depth first', () => {
  withTree(['b.ts', 'a.ts', 'z/b.ts', 'z/a.ts', 'm/x.ts', 'Z.ts'], (root) => {
    const relOrder = (found) => found.map((f) => relative(root, f).split(sep).join('/'));
    assert.deepEqual(relOrder(collectSourceFiles(root, { sorted: true })), ['Z.ts', 'a.ts', 'b.ts', 'm/x.ts', 'z/a.ts', 'z/b.ts']);
    assert.deepEqual(rels(root, collectSourceFiles(root)), rels(root, collectSourceFiles(root, { sorted: true })));
  });
});

test('symlinks: include lists a file link, skip ignores it, follow lists it and descends a directory link', (t) => {
  const outcome = withLinks((root) => {
    // Whether `readdir` reports a directory link as a directory is the platform's call (Windows does), so the
    // directory link is asserted only where `follow` decides it, and filtered out of the other two.
    const files = (opts) => rels(root, collectSourceFiles(root, opts)).filter((rel) => !rel.startsWith('dir-link/'));
    assert.deepEqual(files({}), ['a.ts', 'file-link.ts', 'real/in.ts']);
    assert.deepEqual(files({ symlinks: 'skip' }), ['a.ts', 'real/in.ts']);
    assert.deepEqual(rels(root, collectSourceFiles(root, { symlinks: 'follow' })), ['a.ts', 'dir-link/in.ts', 'file-link.ts', 'real/in.ts']);
    return 'ran';
  });
  if (outcome === null) t.skip('this platform cannot create symlinks here');
});

test('symlinks: follow descends a directory link whose real directory is not otherwise reached, and ends on a cycle', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'collect-follow-'));
  try {
    mkdirSync(join(root, 'tree'));
    mkdirSync(join(root, 'elsewhere'));
    writeFileSync(join(root, 'elsewhere', 'only.ts'), '');
    try {
      symlinkSync(join(root, 'elsewhere'), join(root, 'tree', 'link'), 'dir');
      symlinkSync(join(root, 'tree'), join(root, 'tree', 'loop'), 'dir');
    } catch {
      t.skip('this platform cannot create symlinks here');
      return;
    }
    assert.deepEqual(rels(join(root, 'tree'), collectSourceFiles(join(root, 'tree'), { symlinks: 'follow' })), ['link/only.ts']);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('tolerateVanished: a missing dir and a followed link to nothing give nothing; other errors still throw', (t) => {
  withTree(['a.ts'], (root) => {
    const gone = join(root, 'nope');
    assert.throws(() => collectSourceFiles(gone));
    assert.deepEqual(collectSourceFiles(gone, { tolerateVanished: true }), []);
    assert.deepEqual(collectSourceFiles(join(root, 'a.ts'), { tolerateVanished: true }), []);
    try {
      symlinkSync(join(root, 'missing-target'), join(root, 'dangling.ts'), 'file');
    } catch {
      t.diagnostic('dangling-link case skipped: cannot create symlinks here');
      return;
    }
    assert.throws(() => collectSourceFiles(root, { symlinks: 'follow' }));
    assert.deepEqual(rels(root, collectSourceFiles(root, { symlinks: 'follow', tolerateVanished: true })), ['a.ts']);
  });
});

test('regression: tolerateVanished still throws an error that is not ENOENT / ENOTDIR / ELOOP', () => {
  // EACCES cannot be produced portably (Windows has no chmod), so use a path readdir rejects outright: a NUL byte is
  // ERR_INVALID_ARG_VALUE on every platform and is not a "vanished" code. This is Node argument validation, not a
  // filesystem errno: no non-tolerated errno is reachable portably here (EISDIR needs a readFile, which the walker never
  // does; reading a file as a directory is ENOTDIR, which IS tolerated; ENAMETOOLONG and EACCES vary by OS and need
  // privileges or limits the test cannot assume). The assertion pins the walker's rule: only the three codes are swallowed.
  withTree(['a.ts'], (root) => {
    const bad = join(root, 'bad\0name');
    assert.throws(() => collectSourceFiles(bad, { tolerateVanished: true }), (error) => error.code === 'ERR_INVALID_ARG_VALUE');
    assert.throws(() => walkFiles(bad), (error) => error.code === 'ERR_INVALID_ARG_VALUE');
  });
});

test('regression: hashTree.walkFiles lists exactly what it did (sorted, real files only, links on request, missing dir empty)', () => {
  withTree(['b.mjs', 'a.mjs', 'c.txt', 'node_modules/x.mjs', 'sub/z.mjs', 'sub/a.mjs'], (root) => {
    const relOrder = (found) => found.map((f) => relative(root, f).split(sep).join('/'));
    assert.deepEqual(relOrder(walkFiles(root)), ['a.mjs', 'b.mjs', 'c.txt', 'node_modules/x.mjs', 'sub/a.mjs', 'sub/z.mjs']);
    assert.deepEqual(
      relOrder(walkFiles(root, { skipDirs: new Set(['node_modules']), accept: (name) => name.endsWith('.mjs') })),
      ['a.mjs', 'b.mjs', 'sub/a.mjs', 'sub/z.mjs'],
    );
    assert.deepEqual([...walkFiles(join(root, 'nope'))], []);
  });
});

test('regression: hashTree.sha256File hashes the file bytes (fixed vector for "abc")', () => {
  withTree([], (root) => {
    const file = join(root, 'abc.txt');
    writeFileSync(file, 'abc');
    assert.equal(sha256File(file), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});

test('regression: drizzle schema selection is .ts minus .test.ts', () => {
  withTree(['schema.ts', 'schema.test.ts', 'sub/finopsTables.ts', 'sub/x.tsx', 'sub/y.sql'], (root) => {
    const match = (n) => n.endsWith('.ts') && !n.endsWith('.test.ts');
    assert.deepEqual(rels(root, collectSourceFiles(root, { match })), ['schema.ts', 'sub/finopsTables.ts']);
  });
});

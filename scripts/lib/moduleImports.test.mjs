/** moduleImports helpers (plain node:test). */
import assert from 'node:assert/strict';
import fs, { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { createDirLister } from './dirLister.mjs';
import { importCacheFile, openImportFactsCache } from './importFactsCache.mjs';
import { collectModuleSources, createImportScanner, isCheckedTsSource, toPosix } from './moduleImports.mjs';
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

/** A small repo in a temp dir, back-dated so its files count as settled for the import cache. */
async function withRepo(files, run) {
  const root = mkdtempSync(join(tmpdir(), 'module-imports-'));
  const write = (name, text, age = 60) => {
    const file = join(root, name);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
    const at = Date.now() / 1000 - age;
    utimesSync(file, at, at);
    return file;
  };
  try {
    mkdirSync(join(root, 'node_modules'));
    for (const [name, text] of Object.entries(files)) write(name, text);
    await run(root, write);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const parse = loadParser(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..'));

/** The parser, recording each file it is given (repo-relative to `root`). */
function countingParser(root) {
  const parsed = [];
  return { parsed, ts: (file, text) => (parsed.push(toPosix(relative(root, file))), parse(file, text)) };
}

/** Runs `run` with some `node:fs` functions replaced, for every module that imports them. */
async function withFs(replacements, run) {
  const originals = Object.fromEntries(Object.keys(replacements).map((name) => [name, fs[name]]));
  Object.assign(fs, replacements);
  syncBuiltinESMExports();
  try {
    await run();
  } finally {
    Object.assign(fs, originals);
    syncBuiltinESMExports();
  }
}

/** Runs `run` with every directory read through `readdirSync` recorded. */
async function recordingDirReads(run) {
  const read = [];
  const original = fs.readdirSync;
  await withFs({ readdirSync: (dir, ...rest) => (read.push(String(dir)), original(dir, ...rest)) }, run);
  return read;
}

const NEEDLE = ['@builderforce/'];
const OVERLAPPING = {
  'app/src/main.ts': "import { a } from '@builderforce/a';\nimport { p } from '../../shared/proto.js';\nexport default [a, p];\n",
  'app/src/ui/deep.ts': "import '@builderforce/b';\nimport '../../../shared/proto';\n",
  'app/src/ui/plain.ts': 'export const plain = 1;\n',
  'shared/proto.ts': "import '@builderforce/c';\nexport const p = 1;\n",
};
/** What the guard asks of one project after another: the files it reaches, then every import in them. */
const scanProject = async (scanner, sources) => scanner.scan([...sources, ...(await scanner.reachOutside(sources, NEEDLE))], NEEDLE);
const specifiersOf = (sites) => sites.map((site) => site.specifier).sort();

test('regression: projects that compile overlapping dirs parse each file once and read each directory once', async () => {
  await withRepo(OVERLAPPING, async (root) => {
    const { parsed, ts } = countingParser(root);
    const lister = createDirLister();
    const scanner = createImportScanner({ ts, repoRoot: root, lister });
    const app = join(root, 'app');
    const dirReads = await recordingDirReads(async () => {
      collectModuleSources(root, undefined, lister.list);
      assert.deepEqual(specifiersOf(await scanProject(scanner, [app])), ['@builderforce/a', '@builderforce/b', '@builderforce/c']);
      assert.deepEqual(specifiersOf(await scanProject(scanner, [join(app, 'src')])), ['@builderforce/a', '@builderforce/b', '@builderforce/c']);
      assert.deepEqual(specifiersOf(await scanProject(scanner, [join(app, 'src', 'ui'), join(root, 'shared')])), ['@builderforce/b', '@builderforce/c']);
      await scanner.scan([app]); // no filter: only the file the filter turned away is left to parse
    });
    assert.deepEqual([...parsed].sort(), ['app/src/main.ts', 'app/src/ui/deep.ts', 'app/src/ui/plain.ts', 'shared/proto.ts']);
    assert.deepEqual(dirReads.sort(), ['', 'app', 'app/src', 'app/src/ui', 'shared'].map((dir) => join(root, dir)).sort());
  });
});

/**
 * One run of the scanner over `root` with the on-disk cache, as the guard makes it. Its clock is a minute ahead, so the
 * files a test has just written count as settled (a change time cannot be back-dated).
 */
async function cachedRun(root, options = {}, beforeSave = () => {}) {
  const { parsed, ts } = countingParser(root);
  const cache = openImportFactsCache(root, { now: () => Date.now() + 60_000, ...options });
  const sites = await scanProject(createImportScanner({ ts, repoRoot: root, cache }), [join(root, 'app')]);
  await beforeSave();
  cache.save();
  return { parsed: parsed.sort(), sites, notes: cache.notes };
}

test('regression: an unchanged file is not parsed again, and a changed one is', async () => {
  await withRepo(OVERLAPPING, async (root, write) => {
    const cold = await cachedRun(root);
    assert.deepEqual(cold.parsed, ['app/src/main.ts', 'app/src/ui/deep.ts', 'shared/proto.ts']);
    assert.match(cold.notes.join(), /^import cache: none at /);

    const warm = await cachedRun(root);
    assert.deepEqual(warm, { parsed: [], sites: cold.sites, notes: [] });

    write('app/src/ui/deep.ts', "import '@builderforce/z';\nimport '../../../shared/proto';\n", 50); // same size, later time
    const edited = await cachedRun(root);
    assert.deepEqual(edited.parsed, ['app/src/ui/deep.ts']);
    assert.deepEqual(specifiersOf(edited.sites), ['@builderforce/a', '@builderforce/c', '@builderforce/z']);
  });
});

test('regression: a file modified a moment ago is not recorded, so a second edit in the same clock tick is seen', async () => {
  await withRepo(OVERLAPPING, async (root, write) => {
    write('app/src/main.ts', OVERLAPPING['app/src/main.ts'], -3600);
    await cachedRun(root);
    assert.deepEqual((await cachedRun(root)).parsed, ['app/src/main.ts']);
  });
});

test('regression: a file read right after it was written is not recorded, however much later the run saves', async () => {
  await withRepo(OVERLAPPING, async (root, write) => {
    const file = write('app/src/main.ts', OVERLAPPING['app/src/main.ts'], 60);
    let clock = Math.ceil(fs.statSync(file).ctimeMs); // the scan runs at the moment of the write, and the save a minute later
    await cachedRun(root, { now: () => clock }, () => {
      clock += 60_000;
    });
    assert.ok((await cachedRun(root)).parsed.includes('app/src/main.ts'));
  });
});

/** Runs `run` with `console.warn` collected instead of printed. */
async function warnings(t, run) {
  const { mock } = t.mock.method(console, 'warn', () => {});
  await run();
  const said = mock.calls.map((call) => call.arguments.join(' '));
  mock.restore();
  return said;
}

test('regression: a file deleted after it was listed is skipped with a warning that names it, with and without the cache', async (t) => {
  for (const cached of [false, true]) {
    await withRepo(OVERLAPPING, async (root) => {
      const gone = join(root, 'app', 'src', 'ui', 'deep.ts');
      const lister = createDirLister();
      lister.list(dirname(gone));
      rmSync(gone);
      const cache = cached ? openImportFactsCache(root) : undefined;
      const scanner = createImportScanner({ ts: parse, repoRoot: root, lister, cache });
      const said = await warnings(t, async () => {
        const app = [join(root, 'app')];
        assert.ok(!specifiersOf(await scanner.scan(app, NEEDLE)).includes('@builderforce/b'));
        assert.ok((await scanner.scan(app)).length > 0);
        await scanner.reachOutside(app, NEEDLE);
        assert.deepEqual([...(await scanner.reachFrom(gone, root))], [gone]);
      });
      assert.equal(said.length, 1);
      assert.ok(said[0].includes(gone));
    });
  }
});

test('regression: a file that is there and cannot be read fails the scan and is named', async () => {
  await withRepo(OVERLAPPING, async (root) => {
    const file = join(root, 'app', 'src', 'main.ts');
    const lister = createDirLister();
    lister.list(dirname(file));
    rmSync(file);
    mkdirSync(file); // reading a directory fails on every platform, whoever runs the test
    const namesIt = (error) => error.code === 'EISDIR' && error.message.includes(file);
    await assert.rejects(createImportScanner({ ts: parse, repoRoot: root, lister }).scan([dirname(file)]), namesIt);

    const stamp = () => {
      throw Object.assign(new Error('permission denied'), { code: 'EACCES' });
    };
    const refused = createImportScanner({ ts: parse, repoRoot: root, lister, cache: { stamp } }).scan([dirname(file)]);
    await assert.rejects(refused, (error) => error.code === 'EACCES' && error.message.startsWith(`could not read ${root}`));
  });
});

test('regression: an entry that is not there still fails and is named: no listing found it, so none can have lost it', async () => {
  await withRepo(OVERLAPPING, async (root) => {
    const entry = join(root, 'app', 'src', 'none.ts');
    await assert.rejects(createImportScanner({ ts: parse, repoRoot: root }).reachFrom(entry, root), (error) => error.message.includes(entry));
  });
});

test('regression: a scan that cannot save its cache for want of a node_modules says so', async () => {
  await withRepo(OVERLAPPING, async (root) => {
    rmSync(join(root, 'node_modules'), { recursive: true });
    assert.match((await cachedRun(root)).notes.join('\n'), /not saved, because .* has no node_modules/);
    assert.equal(fs.existsSync(join(root, 'node_modules')), false);
  });
});

test('regression: what a scan remembers of a file does not keep the text of the file in memory', async () => {
  const count = 24;
  const text = `import '@builderforce/a';\nimport '../a-specifier-too-long-for-v8-to-copy';\n//${'x'.repeat(1_000_000)}\n`;
  await withRepo(Object.fromEntries(Array.from({ length: count }, (_, index) => [`app/${index}.ts`, text])), async (root) => {
    setFlagsFromString('--expose-gc');
    const collect = runInNewContext('gc');
    const heapUsed = () => (collect(), process.memoryUsage().heapUsed);
    const scanner = createImportScanner({ ts: parse, repoRoot: root });
    const before = heapUsed();
    const sites = await scanner.scan([join(root, 'app')], NEEDLE);
    const grownMB = (heapUsed() - before) / 1e6;
    assert.equal(sites.length, count);
    assert.ok(grownMB < count / 2, `${count} files of 1 MB left ${grownMB.toFixed(1)} MB behind`);
    assert.equal((await scanner.scan([join(root, 'app')], NEEDLE)).length, count); // and the scanner was alive until here
  });
});

test('regression: a replacement with the same size and modification time is parsed again', async () => {
  const replaced = OVERLAPPING['app/src/ui/deep.ts'].replace('@builderforce/b', '@builderforce/z');
  for (const how of ['written in place', 'renamed over it']) {
    await withRepo(OVERLAPPING, async (root) => {
      const file = join(root, 'app', 'src', 'ui', 'deep.ts');
      const at = 1_700_000_000; // whole seconds, so both files get exactly the same time
      utimesSync(file, at, at);
      await cachedRun(root);

      const target = how === 'renamed over it' ? join(root, 'staged') : file;
      writeFileSync(target, replaced);
      utimesSync(target, at, at);
      if (target !== file) fs.renameSync(target, file);
      const run = await cachedRun(root);
      assert.deepEqual(run.parsed, ['app/src/ui/deep.ts'], how);
      assert.deepEqual(specifiersOf(run.sites), ['@builderforce/a', '@builderforce/c', '@builderforce/z'], how);
    });
  }
});

test('regression: a save removes the temporary files of runs killed long ago, and no others', async () => {
  await withRepo(OVERLAPPING, async (root) => {
    const dir = dirname(importCacheFile(root));
    mkdirSync(dir, { recursive: true });
    const hoursOld = (name, hours) => {
      writeFileSync(join(dir, name), '');
      utimesSync(join(dir, name), Date.now() / 1000 - hours * 3600, Date.now() / 1000 - hours * 3600);
    };
    hoursOld('imports.json.1.killed.tmp', 2);
    hoursOld('imports.json.2.saving.tmp', 0.5);
    hoursOld('other.tmp', 2);
    await cachedRun(root);
    assert.deepEqual(fs.readdirSync(dir).sort(), ['imports.json', 'imports.json.2.saving.tmp', 'other.tmp']);
  });
});

test('regression: a temporary file that cannot be removed is a note, not a failed check', async () => {
  await withRepo(OVERLAPPING, async (root) => {
    const refuse = (what) => () => {
      throw new Error(`${what} refused`);
    };
    let run;
    await withFs({ renameSync: refuse('rename'), rmSync: refuse('remove') }, async () => {
      run = await cachedRun(root);
    });
    assert.equal(run.sites.length, 3);
    assert.match(run.notes.join('\n'), /not saved.*rename refused/);
    assert.match(run.notes.join('\n'), /could not remove .*remove refused/);
  });
});

test('regression: the cache belongs to one parser version, and without a version there is no cache', async () => {
  await withRepo(OVERLAPPING, async (root) => {
    const cold = await cachedRun(root, { parserVersion: '1.0.0' });
    assert.deepEqual((await cachedRun(root, { parserVersion: '1.0.0' })).parsed, []);

    const upgraded = await cachedRun(root, { parserVersion: '1.0.1' });
    assert.deepEqual(upgraded.parsed, cold.parsed);
    assert.match(upgraded.notes.join(), /another version of the scanner/);

    const file = importCacheFile(root);
    const before = readFileSync(file, 'utf8');
    const unknown = await cachedRun(root, { parserVersion: null });
    assert.deepEqual(unknown.parsed, cold.parsed);
    assert.deepEqual(unknown.sites, cold.sites);
    assert.match(unknown.notes.join(), /version of the parser could not be found/);
    assert.equal(readFileSync(file, 'utf8'), before, 'and none is written');
  });
});

test('regression: a damaged cache is ignored and reported, and the answer is the one a run without it gives', async () => {
  await withRepo(OVERLAPPING, async (root) => {
    const cold = await cachedRun(root);
    const file = importCacheFile(root);
    const good = readFileSync(file, 'utf8');
    const damaged = {
      empty: '',
      'not JSON': 'garbage',
      truncated: good.slice(0, -40),
      'an altered record': good.replace('@builderforce/a', '@builderforce/x'),
    };
    for (const [how, text] of Object.entries(damaged)) {
      writeFileSync(file, text);
      const run = await cachedRun(root);
      assert.deepEqual(run.parsed, cold.parsed, how);
      assert.deepEqual(run.sites, cold.sites, how);
      assert.match(run.notes.join(), /^import cache: unreadable, so it was ignored/, how);
      assert.equal(readFileSync(file, 'utf8').length, good.length, `${how}: the next save replaces it`);
    }
    writeFileSync(file, good.replace(/"identity":"\w+"/, '"identity":"other"'));
    const other = await cachedRun(root);
    assert.deepEqual(other.parsed, cold.parsed);
    assert.match(other.notes.join(), /another version of the scanner/);
    assert.deepEqual(fs.readdirSync(dirname(file)), ['imports.json'], 'no temporary file is left behind');
  });
});

test('regression: the listing answers "is this a file?" as the disk does', async () => {
  await withRepo({ 'src/a.ts': '', 'src/dir.ts/index.ts': '', 'src/é.ts': '' }, async (root) => {
    const { isFile } = createDirLister();
    for (const name of ['src/a.ts', 'src/A.ts', 'SRC/a.ts', 'src/b.ts', 'src/dir.ts', 'src/dir.ts/index.ts', 'src/a.ts/index.ts', 'src/é.ts', 'src/e\u0301.ts', 'none/x/y.ts']) {
      const path = join(root, name);
      assert.equal(isFile(path), fs.existsSync(path) && fs.statSync(path).isFile(), name);
    }
  });
});

test('regression: a path with a NUL character is no file, in its name or in its directory', async () => {
  await withRepo({ 'src/a.ts': '' }, async (root) => {
    const { isFile } = createDirLister();
    assert.equal(isFile(join(root, 'src', 'a\0.ts')), false);
    assert.equal(isFile(join(root, 'sr\0c', 'a.ts')), false);
  });
});

test('regression: a directory that cannot be read is an error that names it, not "no such file"', async () => {
  await withRepo({ 'src/a.ts': '' }, async (root) => {
    const dir = join(root, 'src');
    const denied = () => {
      throw Object.assign(new Error('permission denied'), { code: 'EACCES' });
    };
    await withFs({ readdirSync: denied }, async () => {
      const { list, isFile } = createDirLister();
      const namesIt = (error) => error.code === 'EACCES' && error.message.includes(dir);
      assert.throws(() => list(dir), namesIt);
      assert.throws(() => isFile(join(dir, 'a.ts')), namesIt);
    });
  });
});

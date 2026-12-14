import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bundleResolution } from '../../scripts/bundleResolution.mjs';
import { readSourcePackages } from '../../../../scripts/sourcePackages.mjs';

/** `clients/vscode`, whose install serves the pinned packages (jsonc-parser among them). */
const here = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const repoRoot = path.resolve(here, '../..');
const names = (plugins: { name: string }[]) => plugins.map((p) => p.name);

function write(file: string, contents: string): void {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, contents);
}

describe('bundleResolution', () => {
  it('aliases every source-only package specifier and falls back to this package node_modules', () => {
    const { node } = bundleResolution({ here, repoRoot });
    for (const { specifier } of readSourcePackages(repoRoot)) expect(node.alias).toHaveProperty([specifier]);
    expect(node.nodePaths).toEqual([path.join(here, 'node_modules')]);
  });

  it('builds the alias map, nodePaths and plugin instances once and shares them across the variants', () => {
    const { node, traceRecorder, launcher } = bundleResolution({ here, repoRoot });
    expect(names(node.plugins)).toEqual(['shared-package-ts-resolve', 'pinned-install-resolve', 'jsonc-parser-esm', 'memory-mcp-package-version']);
    expect(names(traceRecorder.plugins)).toEqual(['shared-package-ts-resolve', 'pinned-install-resolve', 'memory-mcp-package-version']);
    expect(names(launcher.plugins)).toEqual(['shared-package-ts-resolve', 'pinned-install-resolve']);
    for (const variant of [traceRecorder, launcher]) {
      expect(variant.alias).toBe(node.alias);
      expect(variant.nodePaths).toBe(node.nodePaths);
      for (const plugin of variant.plugins) expect(node.plugins).toContain(plugin);
    }
  });
});

/**
 * Smoke: a fixture repository with one source-only package written for NodeNext (`./label.js` → `label.ts`) that
 * imports `jsonc-parser`. Bundled to CJS from a temp directory with the `node` resolution and then RUN: the alias, the
 * `.js` → `.ts` rewrite, the pin to this package's install and the jsonc ESM build all have to hold, or node fails with
 * "Could not resolve" (build) or `Cannot find module './impl/format'` (the UMD build, at load).
 */
describe('the node resolution bundles and runs a source-only package', () => {
  let fixtureRoot: string;

  beforeAll(() => {
    // realpath: Windows hands out 8.3 short temp paths and macOS a symlinked /var; esbuild reports importers by their
    // real path, and the ts-resolve plugin matches importers against the roots by prefix.
    fixtureRoot = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'bundle-resolution-')));
    const pkg = path.join(fixtureRoot, 'packages', 'fixture-source');
    write(path.join(pkg, 'package.json'), JSON.stringify({ name: '@fixture/source', type: 'module', exports: { '.': './src/index.ts' } }));
    write(path.join(pkg, 'src', 'label.ts'), `export const label: string = 'fixture-source';\n`);
    write(
      path.join(pkg, 'src', 'index.ts'),
      [
        `import { parse } from 'jsonc-parser';`,
        `import { label } from './label.js';`,
        `export const read = (text: string): unknown => ({ label, value: parse(text) });`,
      ].join('\n'),
    );
    write(path.join(fixtureRoot, 'entry.ts'), `import { read } from '@fixture/source';\nprocess.stdout.write(JSON.stringify(read('{ "a": 1, // note\\n }')));\n`);
  });

  afterAll(() => {
    if (fixtureRoot) rmSync(fixtureRoot, { recursive: true, force: true });
  });

  it('resolves the alias, the NodeNext import and the jsonc ESM build, and the bundle runs', async () => {
    const { node } = bundleResolution({ here, repoRoot: fixtureRoot });
    expect(node.alias).toEqual({ '@fixture/source': path.join(fixtureRoot, 'packages', 'fixture-source', 'src', 'index.ts') });
    const outfile = path.join(fixtureRoot, 'out', 'entry.cjs');
    await esbuild.build({
      entryPoints: [path.join(fixtureRoot, 'entry.ts')],
      bundle: true,
      outfile,
      platform: 'node',
      format: 'cjs',
      target: 'node20',
      logLevel: 'silent',
      ...node,
    });
    const run = spawnSync(process.execPath, [outfile], { encoding: 'utf8' });
    expect(run.status, run.stderr).toBe(0);
    expect(JSON.parse(run.stdout)).toEqual({ label: 'fixture-source', value: { a: 1 } });
  }, 60_000);
});

describe('the --integration bundle', () => {
  it('regression: the real suite and launcher entries resolve their source-only imports (Release job 151393901146)', async () => {
    const { node } = bundleResolution({ here, repoRoot });
    const result = await esbuild.build({
      entryPoints: { suite: path.join(here, 'test-integration', 'index.ts'), runTests: path.join(here, 'test-integration', 'runTests.ts') },
      bundle: true,
      write: false,
      outdir: path.join(here, 'out-integration'),
      outExtension: { '.js': '.cjs' },
      platform: 'node',
      format: 'cjs',
      target: 'node20',
      // The --integration build's externals (esbuild.mjs).
      external: ['vscode', 'mocha', '@vscode/test-electron', 'oxc-parser'],
      logLevel: 'silent',
      ...node,
    });
    expect(result.errors).toEqual([]);
    expect(result.outputFiles.map((f) => path.basename(f.path)).sort()).toEqual(['runTests.cjs', 'suite.cjs']);
  }, 120_000);
});

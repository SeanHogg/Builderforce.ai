import { afterEach, describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const requireFromHere = createRequire(import.meta.url);
const frontendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const repoRoot = path.resolve(frontendDir, '..');

type Entries = Record<string, string>;
const {
  LINKED_SOURCE_ENV, LINKED_SOURCE_PACKAGES, exportSpecifier, linkedPackageUnmanagedPaths, linkedSourceAliases, linkedSourceDirs, linkedWorkspaceClosure,
} =
  requireFromHere('../../scripts/linkedSourceAliases.cjs') as {
    LINKED_SOURCE_ENV: string;
    linkedPackageUnmanagedPaths: (frontendDir: string) => RegExp[];
    LINKED_SOURCE_PACKAGES: Record<string, { dir: string; entries: Entries }>;
    exportSpecifier: (name: string, subpath: string) => string;
    linkedSourceAliases: (
      dir: string,
      env?: Record<string, string | undefined>,
    ) => { turbopack: Entries; webpack: Entries; transpilePackages: string[] };
    linkedSourceDirs: (frontendDir: string) => string[];
    linkedWorkspaceClosure: (startDirs: string[]) => string[];
  };

/** The built package names a webpack alias key would name, `$`-anchored. */
const LINKED_ALIAS_KEY = /^@seanhogg\/builderforce-(brain-embedded|brain-ui|sdk|studio)(\/.*)?\$$/;

/**
 * `entry` of a package's tsup.config.ts as entry key → source file: the object form (`{ index: 'src/index.ts' }`,
 * comments allowed) or the array form (`['src/index.ts']`, keyed by the file's basename, as tsup names it).
 */
function tsupEntries(dir: string): Entries {
  const text = readFileSync(path.join(repoRoot, 'packages', dir, 'tsup.config.ts'), 'utf8').replace(/^[ \t]*\/\/.*$/gm, '');
  const block = /\bentry:\s*(\{[^}]*\}|\[[^\]]*\])/.exec(text)?.[1] ?? '';
  if (block.startsWith('[')) {
    return Object.fromEntries([...block.matchAll(/'([^']+)'/g)].map(([, file]) => [path.posix.basename(file).replace(/\.[^.]+$/, ''), file]));
  }
  return Object.fromEntries([...block.matchAll(/(\w+):\s*'([^']+)'/g)].map(([, key, file]) => [key, file]));
}

const ON = { [LINKED_SOURCE_ENV]: '1' };

/** next.config.js loaded fresh, with the signal set to `value` (or unset) only while it evaluates. */
async function loadNextConfig(value: string | undefined) {
  const file = requireFromHere.resolve('../../next.config.js');
  const previous = process.env[LINKED_SOURCE_ENV];
  if (value === undefined) delete process.env[LINKED_SOURCE_ENV];
  else process.env[LINKED_SOURCE_ENV] = value;
  try {
    delete requireFromHere.cache[file];
    const loaded = requireFromHere(file);
    return typeof loaded === 'function' ? await loaded('phase-development-server', { defaultConfig: {} }) : loaded;
  } finally {
    if (previous === undefined) delete process.env[LINKED_SOURCE_ENV];
    else process.env[LINKED_SOURCE_ENV] = previous;
  }
}

describe('linkedSourceAliases', () => {
  afterEach(() => {
    delete requireFromHere.cache[requireFromHere.resolve('../../next.config.js')];
  });

  it('covers the four built packages', () => {
    expect(Object.keys(LINKED_SOURCE_PACKAGES).sort()).toEqual([
      '@seanhogg/builderforce-brain-embedded',
      '@seanhogg/builderforce-brain-ui',
      '@seanhogg/builderforce-sdk',
      '@seanhogg/builderforce-studio',
    ]);
  });

  it.each(Object.entries(LINKED_SOURCE_PACKAGES))('%s maps every exports subpath to a source file on disk', (name, { dir, entries }) => {
    const manifest = JSON.parse(readFileSync(path.join(repoRoot, 'packages', dir, 'package.json'), 'utf8'));
    expect(manifest.name).toBe(name);
    expect(Object.keys(entries).sort()).toEqual(Object.keys(manifest.exports).sort());
    for (const file of Object.values(entries)) {
      expect(existsSync(path.join(repoRoot, 'packages', dir, file)), `${name}: ${file}`).toBe(true);
    }
  });

  // styles.css is the documented exception: no tsup entry builds it (studio's `onSuccess` copies
  // src/react/styles.css; brain-ui's export already names the package-root file).
  it.each(Object.entries(LINKED_SOURCE_PACKAGES))('%s maps each subpath to the file its tsup entry compiles', (name, { dir, entries }) => {
    const manifest = JSON.parse(readFileSync(path.join(repoRoot, 'packages', dir, 'package.json'), 'utf8'));
    const built = tsupEntries(dir);
    for (const [subpath, file] of Object.entries(entries)) {
      if (subpath === './styles.css') continue;
      const distFile: string = manifest.exports[subpath].import;
      const entryKey = path.posix.basename(distFile, '.mjs');
      expect(built[entryKey], `${name}${subpath.slice(1)} (dist ${distFile})`).toBe(file);
    }
  });

  it('studio styles.css is the file tsup copies into dist', () => {
    const tsup = readFileSync(path.join(repoRoot, 'packages', 'studio', 'tsup.config.ts'), 'utf8');
    expect(tsup).toContain(`copyFileSync(resolve('${LINKED_SOURCE_PACKAGES['@seanhogg/builderforce-studio'].entries['./styles.css']}'), resolve('dist/styles.css'))`);
  });

  it('the closure walk follows only installed workspace:/link: links, transitively, once per directory', () => {
    const fixture = mkdtempSync(path.join(tmpdir(), 'linked-closure-'));
    const writePackage = (dir: string, manifest: object) => {
      mkdirSync(dir, { recursive: true });
      writeFileSync(path.join(dir, 'package.json'), JSON.stringify(manifest));
    };
    try {
      const a = path.join(fixture, 'a');
      writePackage(a, {
        name: 'a',
        dependencies: { lodash: '^4.0.0' },
        devDependencies: { '@scope/b': 'workspace:*', missing: 'workspace:*' },
        peerDependencies: { peer: 'workspace:*' },
      });
      // Installed copies (the walk reads only package.json, so a real directory stands in for pnpm's link).
      writePackage(path.join(a, 'node_modules', 'lodash'), { name: 'lodash' });
      writePackage(path.join(a, 'node_modules', 'peer'), { name: 'peer' });
      const b = path.join(a, 'node_modules', '@scope', 'b');
      writePackage(b, { name: '@scope/b', optionalDependencies: { c: 'link:../c' } });
      writePackage(path.join(b, 'node_modules', 'c'), { name: 'c', dependencies: { a: 'workspace:*' } });
      writePackage(path.join(b, 'node_modules', 'c', 'node_modules', 'a'), { name: 'a' });
      // The same start directory twice is walked once.
      expect(linkedWorkspaceClosure([a, a])).toEqual(['@scope/b', 'a', 'c']);
    } finally {
      rmSync(fixture, { recursive: true, force: true });
    }
  });

  /** A temp frontend dir named `fe`, linking `@scope/pkg` (when `linked`), run through `check`, then removed. */
  const withFrontendFixture = (linked: boolean, check: (dir: string) => void) => {
    const fixture = mkdtempSync(path.join(tmpdir(), 'linked-unmanaged-'));
    try {
      mkdirSync(path.join(fixture, 'node_modules', '@scope', 'pkg'), { recursive: true });
      writeFileSync(path.join(fixture, 'node_modules', '@scope', 'pkg', 'package.json'), JSON.stringify({ name: '@scope/pkg' }));
      writeFileSync(
        path.join(fixture, 'package.json'),
        JSON.stringify({ name: 'fe', dependencies: linked ? { '@scope/pkg': 'workspace:*', react: '^19.0.0' } : { react: '^19.0.0' } }),
      );
      check(fixture);
    } finally {
      rmSync(fixture, { recursive: true, force: true });
    }
  };

  it('unmanaged paths match a linked package under either separator, and nothing else', () => {
    withFrontendFixture(true, (dir) => {
      const [pattern, ...rest] = linkedPackageUnmanagedPaths(dir);
      expect(rest).toEqual([]);
      expect(pattern.test('/x/frontend/node_modules/@scope/pkg/dist/index.mjs')).toBe(true);
      expect(pattern.test('C:\\x\\frontend\\node_modules\\@scope\\pkg\\dist\\index.mjs')).toBe(true);
      expect(pattern.test('/x/frontend/node_modules/react/index.js')).toBe(false);
      expect(pattern.test('/x/frontend/node_modules/@scope/pkg-extra/index.js')).toBe(false);
      expect(pattern.test('/x/frontend/node_modules/other-@scope/pkg/index.js')).toBe(false);
    });
  });

  it('unmanaged paths exclude the frontend itself and are empty with no links', () => {
    withFrontendFixture(true, (dir) => {
      const [pattern] = linkedPackageUnmanagedPaths(dir);
      expect(pattern.test('/x/node_modules/fe/index.js')).toBe(false);
    });
    withFrontendFixture(false, (dir) => {
      expect(linkedPackageUnmanagedPaths(dir)).toEqual([]);
    });
  });

  // regression: 2026-12-24 `recognitionCtor is not a function` — a rebuilt, version-unbumped brain-ui dist was served
  // from webpack's persistent cache because Next treats node_modules as version-keyed (managed).
  it("regression: a workspace-linked package's dist is never version-keyed by webpack's persistent cache", () => {
    withFrontendFixture(true, (dir) => {
      const unmanaged = linkedPackageUnmanagedPaths(dir);
      expect(unmanaged.some((pattern) => pattern.test(path.join(dir, 'node_modules', '@scope', 'pkg', 'dist', 'index.mjs')))).toBe(true);
    });
  });

  it('the transpile closure follows workspace links transitively', () => {
    const closure = linkedWorkspaceClosure(linkedSourceDirs(frontendDir));
    // Direct links: brain-embedded → agent-run, studio → @webdit/runtime. Transitive: @webdit/runtime → @webdit/torch.
    expect(closure).toEqual(expect.arrayContaining([
      ...Object.keys(LINKED_SOURCE_PACKAGES), '@builderforce/agent-run', '@webdit/runtime', '@webdit/shared', '@webdit/torch',
    ]));
    expect(closure).not.toContain('@seanhogg/builderforce-memory');
    expect(closure).not.toContain('react');
  });

  it('with the signal on, every specifier resolves to an existing source file for both bundlers', () => {
    const { turbopack, webpack, transpilePackages } = linkedSourceAliases(frontendDir, ON);
    const subpathCount = Object.values(LINKED_SOURCE_PACKAGES).reduce((sum, { entries }) => sum + Object.keys(entries).length, 0);
    expect(Object.keys(turbopack)).toHaveLength(subpathCount);
    expect(Object.keys(webpack)).toHaveLength(subpathCount);
    for (const [specifier, relative] of Object.entries(turbopack)) {
      expect(relative.startsWith('../packages/')).toBe(true);
      expect(existsSync(path.resolve(frontendDir, relative)), specifier).toBe(true);
      expect(webpack[`${specifier}$`]).toBe(path.resolve(frontendDir, relative));
    }
    expect(turbopack['@seanhogg/builderforce-studio/styles.css']).toBe('../packages/studio/src/react/styles.css');
    expect(turbopack['@seanhogg/builderforce-brain-embedded/bfi']).toBe('../packages/brain-embedded/src/pageEngines/bfiLoader.ts');
    expect(transpilePackages).toEqual(linkedWorkspaceClosure(linkedSourceDirs(frontendDir)));
    expect(transpilePackages).toEqual(expect.arrayContaining([...Object.keys(LINKED_SOURCE_PACKAGES), '@builderforce/agent-run', '@webdit/runtime']));
  });

  it.each([undefined, '', '0', 'true'])('with the signal %j, it adds nothing', (value) => {
    expect(linkedSourceAliases(frontendDir, { [LINKED_SOURCE_ENV]: value })).toEqual({ turbopack: {}, webpack: {}, transpilePackages: [] });
  });

  it('exportSpecifier joins the package name and an export subpath', () => {
    expect(exportSpecifier('@seanhogg/builderforce-sdk', '.')).toBe('@seanhogg/builderforce-sdk');
    expect(exportSpecifier('@seanhogg/builderforce-studio', './react')).toBe('@seanhogg/builderforce-studio/react');
  });

  // regression: WC-G025 — without the signal, next.config.js resolves the packages to dist exactly as before.
  it('regression: WC-G025 the default config still aliases the built packages to dist', async () => {
    const config = await loadNextConfig(undefined);
    expect(config.turbopack.resolveAlias).toMatchObject({
      '@seanhogg/builderforce-brain-embedded': '../packages/brain-embedded/dist/index.mjs',
      '@seanhogg/builderforce-brain-embedded/bfi': '../packages/brain-embedded/dist/bfi.mjs',
      '@seanhogg/builderforce-brain-embedded/pendingWords': '../packages/brain-embedded/dist/pendingWords.mjs',
      '@seanhogg/builderforce-brain-embedded/composerCommands': '../packages/brain-embedded/dist/composerCommands.mjs',
      '@seanhogg/builderforce-sdk': '../packages/sdk/dist/index.mjs',
      '@seanhogg/builderforce-studio': '../packages/studio/dist/index.mjs',
      '@seanhogg/builderforce-studio/react': '../packages/studio/dist/react.mjs',
      '@seanhogg/builderforce-studio/voice': '../packages/studio/dist/voice.mjs',
      '@seanhogg/builderforce-studio/styles.css': '../packages/studio/dist/styles.css',
    });
    const aliasValues: string[] = Object.values(config.turbopack.resolveAlias);
    expect(aliasValues.some((value) => /^\.\.\/packages\/(brain-embedded|brain-ui|sdk|studio)\/(src\/|styles\.css$)/.test(value))).toBe(false);
    expect(config.transpilePackages).toEqual([
      '@monaco-editor/react',
      'monaco-editor',
      '@seanhogg/builderforce-studio',
      '@seanhogg/builderforce-sdk',
      '@seanhogg/builderforce-brain-ui',
    ]);
    // webpack (what `next dev` runs in the WebContainer): no exact-match alias sends a built package anywhere.
    // `context` is read by the next-intl wrapper; the config's own hook reads only resolve/module/plugins.
    for (const isServer of [false, true]) {
      const stub = { context: frontendDir, resolve: {}, module: { rules: [] }, plugins: [] };
      const out = config.webpack(stub, { isServer, webpack: {} });
      expect(Object.keys(out.resolve.alias).filter((key) => LINKED_ALIAS_KEY.test(key))).toEqual([]);
    }
  });

  it('with BF_LINKED_SOURCE=1, next.config.js resolves the built packages to src (both bundlers) and transpiles their workspace links', async () => {
    const config = await loadNextConfig('1');
    expect(config.turbopack.resolveAlias).toMatchObject(linkedSourceAliases(frontendDir, ON).turbopack);
    expect(config.turbopack.resolveAlias['@seanhogg/builderforce-studio']).toBe('../packages/studio/src/index.ts');
    expect(config.transpilePackages).toEqual(expect.arrayContaining([...Object.keys(LINKED_SOURCE_PACKAGES), '@builderforce/agent-run', '@webdit/runtime']));
    expect(new Set(config.transpilePackages).size).toBe(config.transpilePackages.length);
    const out = config.webpack({ context: frontendDir, resolve: {}, module: { rules: [] }, plugins: [] }, { isServer: false, webpack: {} });
    expect(out.resolve.alias).toMatchObject(linkedSourceAliases(frontendDir, ON).webpack);
  });
});

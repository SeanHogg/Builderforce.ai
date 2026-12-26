/**
 * The files a local package is built or bundled from, and the other local packages whose source ends up in it.
 *
 * A build reaches another package's source in three ways, and a package missed here is one whose edits leave a dist
 * "current" that was built without them. So all three are read from what the build itself reads:
 *   - the manifest: a `workspace:` / `link:` / `file:` dependency;
 *   - the tsconfig: a `paths` entry, which tsup's bundler and its declaration build both follow (`packages/sdk` declares no
 *     dependency on the two packages it bundles this way);
 *   - the build config: one that takes `sourcePackageAliasMap` can bundle ANY source-only package, declared or not.
 */
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { linkedTargets, readManifest } from '../linkedPackages.mjs';
import { readSourcePackages } from '../sourcePackages.mjs';
import { walkFiles } from './hashTree.mjs';
import { isBuildInputName } from './linkedBuildStamp.mjs';
import { SKIP_DIRS as SHARED_SKIP_DIRS } from './skipDirs.mjs';
import { readTsconfig } from './tsconfigPaths.mjs';

const SKIP_DIRS = SHARED_SKIP_DIRS.extend('.vitest-cache', '.vite');
const BUILD_CONFIGS = ['tsup.config.ts', 'tsup.config.mjs', 'tsup.config.js'];
const CODE = /\.[cm]?[jt]sx?$/;

function entryStrings(value) {
  if (typeof value === 'string') return [value.replace(/^\.\//, '')];
  return value && typeof value === 'object' ? Object.values(value).flatMap(entryStrings) : [];
}

/** The code a manifest's entries name outside `src/` and `dist/`: a package of generated files keeps them at its root. */
function entryFiles(manifest) {
  return entryStrings([manifest.main, manifest.module, manifest.types, manifest.exports])
    .filter((file) => CODE.test(file) && !file.includes('*') && !/^(src|dist)\//.test(file));
}

/** The directory of the package that holds `path`, or undefined when that is the repo itself. */
function owningPackage(repo, path) {
  for (let dir = path; relative(repo, dir) && !relative(repo, dir).startsWith('..'); dir = dirname(dir)) {
    if (existsSync(join(dir, 'package.json'))) return dir;
  }
  return undefined;
}

/** The packages a tsconfig's `paths` point into. What an install provides is the lockfile's to describe. */
function aliasedPackages(repo, dir) {
  const file = join(dir, 'tsconfig.json');
  if (!existsSync(file)) return [];
  return Object.values(readTsconfig(file).compilerOptions.paths ?? {}).flat()
    .map((target) => resolve(dir, target))
    .filter((path) => !path.split(sep).includes('node_modules'))
    .map((path) => owningPackage(repo, path))
    .filter((owner) => owner && owner !== dir);
}

/**
 * Reads the packages under `repo` as they are at one moment: each is looked at once, however many builds it goes into.
 */
export function createSourceReader(repo) {
  const known = new Map();
  const realPaths = new Map();
  let registry;
  const sourceOnlyPackages = () => (registry ??= [...new Set(readSourcePackages(repo).map((entry) => join(repo, entry.relative.split('/src/')[0])))]);

  function look(dir, manifest) {
    const configs = BUILD_CONFIGS.map((name) => join(dir, name)).filter(existsSync);
    const files = new Set([
      ...walkFiles(join(dir, 'src'), { skipDirs: SKIP_DIRS, accept: isBuildInputName }),
      ...configs,
      ...['tsconfig.json', 'package.json', ...entryFiles(manifest)].map((name) => join(dir, name)).filter(existsSync),
    ]);
    // A build may run, or its config import, scripts the package keeps beside its source.
    if (manifest.scripts?.build) for (const file of walkFiles(join(dir, 'scripts'), { skipDirs: SKIP_DIRS, accept: isBuildInputName })) files.add(file);
    const bundlesRegistry = configs.some((file) => /\bsourcePackageAliasMap\b/.test(readFileSync(file, 'utf8')));
    return { files, uses: new Set([...linkedTargets(dir, manifest), ...aliasedPackages(repo, dir), ...(bundlesRegistry ? sourceOnlyPackages() : [])]) };
  }

  /** Every file `dir` is built from, and (as real paths) every package they belong to. */
  return function sourcesOf(dir, manifest) {
    const packages = new Set();
    const files = new Set();
    const visit = (at, itsManifest) => {
      if (!realPaths.has(at)) realPaths.set(at, realpathSync(at));
      const key = realPaths.get(at);
      if (packages.has(key)) return;
      if (!known.has(key)) {
        const found = itsManifest ?? readManifest(at);
        if (!found) return;
        known.set(key, look(at, found));
      }
      packages.add(key);
      const { files: own, uses } = known.get(key);
      for (const file of own) files.add(file);
      for (const used of uses) visit(used);
    };
    visit(dir, manifest);
    return { files, packages };
  };
}

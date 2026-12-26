/**
 * What a linked package's `dist/` is built from, as one digest and as the list of files behind it: its own files and those
 * of every package it links or bundles (`linkedBuildSources.mjs`), the build scripts, and what the lockfile installs.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { staticImports } from './distImports.mjs';
import { sha256File } from './hashTree.mjs';
import { createSourceReader } from './linkedBuildSources.mjs';
import { importerBlocks, lockSection, reachableSnapshots } from './pnpmLockfile.mjs';
import { readWorkspaceConfig } from './workspacePackages.mjs';

// The root workspace config (overrides, patches) resolves every package's dependencies, and every patch file it names
// changes what is installed. The ONE lockfile is not hashed whole (`lockInputs`): only what the package and the packages
// it links install — their importer blocks, every `snapshots:` entry those reach, and `patchedDependencies` — so a
// dependency change in an unrelated project does not mark every dist stale, and a transitive bump in this one does.
const WORKSPACE_CONFIG = 'pnpm-workspace.yaml';
/** The repo's scripts that decide what is built, build it, and check it. What they import is an input too (`withImports`). */
const BUILD_SCRIPTS = ['scripts/ensure-linked-builds.mjs', 'scripts/lib/linkedBuildLauncher.mjs', 'scripts/tsup.base.mjs',
  'scripts/sourcePackages.mjs', 'scripts/check-browser-dist.mjs'];
const LOCKFILE = 'pnpm-lock.yaml';
/** Stands for a file that is not there: walked and then removed before it was read, or a stamp not written yet. */
const ABSENT = 'absent';

/** `read()`, or `otherwise` when the file does not exist. Any other error is thrown. */
export function ifExists(read, otherwise) {
  try {
    return read();
  } catch (error) {
    if (error.code === 'ENOENT') return otherwise;
    throw error;
  }
}

/** `scripts` and every file they import by a relative path, directly or through others. Node takes such a path as it is written. */
function withImports(scripts) {
  const found = new Set(scripts);
  for (const file of found) {
    const imports = staticImports(ifExists(() => readFileSync(file, 'utf8'), ''));
    for (const specifier of imports) if (specifier.startsWith('.')) found.add(resolve(dirname(file), specifier));
  }
  return [...found];
}

/**
 * Reads build inputs as they are at one moment. Each file is read, and each package looked at, once per reader, however
 * many packages share it, so a later look at the same files needs a new reader.
 */
export function createInputReader(repo) {
  const others = [WORKSPACE_CONFIG, ...Object.values(readWorkspaceConfig(repo).patchedDependencies ?? {})];
  const repoFiles = [...withImports(BUILD_SCRIPTS.map((file) => join(repo, file))), ...others.map((file) => join(repo, file))].filter(existsSync);
  const name = (file) => relative(repo, file).split(sep).join('/');
  const reads = new Map();
  const digests = new Map();
  const sourcesOf = createSourceReader(repo);
  let lockText;

  /** What the lockfile resolves for every package directory in `packages` (real paths). */
  function lockInputs(packages) {
    lockText ??= ifExists(() => readFileSync(join(repo, LOCKFILE), 'utf8'), '');
    const root = realpathSync(repo);
    const importers = [...packages].map((dir) => relative(root, dir).split(sep).join('/') || '.');
    return JSON.stringify({
      importers: importerBlocks(lockText, importers),
      snapshots: reachableSnapshots(lockText, importers),
      patchedDependencies: lockSection(lockText, 'patchedDependencies'),
    });
  }

  function read(dir, manifest) {
    if (!reads.has(dir)) reads.set(dir, readOnce(dir, manifest));
    return reads.get(dir);
  }

  function readOnce(dir, manifest) {
    const sources = sourcesOf(dir, manifest);
    const files = [...new Set([...sources.files, ...repoFiles])].sort();
    const hash = createHash('sha256');
    hash.update(JSON.stringify([process.platform, process.arch, process.versions.node]));
    for (const file of files) {
      if (!digests.has(file)) digests.set(file, ifExists(() => sha256File(file), ABSENT));
      hash.update(JSON.stringify([name(file), digests.get(file)]));
    }
    const lock = lockInputs(sources.packages.keys());
    hash.update(lock);
    return { digest: hash.digest('hex'), files, lock, packages: [...sources.packages.values()] };
  }

  return {
    digest: (dir, manifest) => read(dir, manifest).digest,

    /** The directory of every package whose files are in the digest, `dir` included. */
    packages: (dir, manifest) => read(dir, manifest).packages,

    /**
     * The digest, and the state of every input for {@link movedInputs}: content AND modification time, so an edit that is
     * undone before the second look still shows. `extra`: more files whose change matters but which are not in the digest.
     */
    snapshot(dir, manifest, extra = []) {
      const { digest, files, lock } = read(dir, manifest);
      const states = new Map([[LOCKFILE, lock]]);
      for (const file of [...files, ...extra]) {
        states.set(name(file), ifExists(() => `${digests.get(file) ?? sha256File(file)} ${statSync(file).mtimeMs}`, ABSENT));
      }
      return { digest, states };
    },
  };
}

/** The files that differ between two snapshots of one package: edited, added or removed. */
export function movedInputs(before, after) {
  const names = new Set([...before.states.keys(), ...after.states.keys()]);
  return [...names].filter((file) => before.states.get(file) !== after.states.get(file)).sort();
}

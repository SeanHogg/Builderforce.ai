/** Which linked packages have a `dist/` that does not match their inputs, in the order they have to be built. */
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { linkedTargets, readManifest } from '../linkedPackages.mjs';
import { ifExists } from './linkedBuildInputs.mjs';
import { isDistCurrent } from './linkedBuildStamp.mjs';

const STAMP = '.build-inputs';

function distTargets(value) {
  if (typeof value === 'string') return value.replace(/^\.\//, '').startsWith('dist/') && !value.includes('*') ? [value] : [];
  return value && typeof value === 'object' ? Object.values(value).flatMap(distTargets) : [];
}

function shippedFiles(dir, manifest) {
  return [manifest.main, manifest.module, manifest.types, manifest.exports].flatMap(distTargets).map((file) => join(dir, file));
}

/**
 * @typedef {object} BuiltPackage  A package whose shipped files are built into `dist/`.
 * @property {string} dir
 * @property {string} name
 * @property {object} manifest
 * @property {string} stamp  The file recording the input digest its dist was built from.
 * @property {BuiltPackage[]} links  Every built package it links or bundles, directly or through others, that this plan checked.
 * @property {() => boolean} complete  Whether every shipped file exists.
 * @property {(digest: string) => boolean} isCurrent  Whether its dist is complete and was built from inputs of this digest.
 */

const isBuilt = (manifest) => Boolean(manifest?.scripts?.build && manifest.main?.replace(/^\.\//, '').startsWith('dist/'));

/** @returns {BuiltPackage} */
function builtPackage(dir, manifest, links) {
  const stamp = join(dir, 'dist', STAMP);
  const outputs = shippedFiles(dir, manifest);
  const complete = () => outputs.every(existsSync);
  const isCurrent = (digest) => isDistCurrent({ complete: complete(), stamp: ifExists(() => readFileSync(stamp, 'utf8')), digest });
  return { dir, name: manifest.name ?? dir, manifest, stamp, links, complete, isCurrent };
}

/**
 * The stale packages under `consumers`, grouped by dependency level: `[0]` has no stale link beneath it. Consumers in one
 * plan share visited packages and input hashes, so a package linked by more than one of them is checked once.
 *
 * @param {{ root: string, manifest: object }[]} consumers
 * @param {{ includeRoots: boolean, reader: ReturnType<import('./linkedBuildInputs.mjs').createInputReader> }} options
 * @returns {BuiltPackage[][]}
 */
export function planBuilds(consumers, { includeRoots, reader }) {
  /** By realpath, what is known of each package visited: its level, and the built packages at and under it. */
  const visited = new Map();
  const pending = [];
  const nothing = { level: -1, built: [] };
  const manifests = new Map();
  const manifestOf = (dir) => {
    if (!manifests.has(dir)) manifests.set(dir, readManifest(dir));
    return manifests.get(dir);
  };

  /**
   * Post-order: a package's links are decided before the package itself is checked. `level` is the deepest pending level in
   * this package's subtree (-1 when nothing under it needs a build); a package that needs a build lands one level above its
   * deepest pending link, so every build runs after the builds it depends on.
   */
  function visit(dir) {
    const key = ifExists(() => realpathSync(dir));
    if (!key) return nothing;
    if (visited.has(key)) return visited.get(key);
    visited.set(key, nothing);
    const manifest = manifestOf(dir);
    if (!manifest) return nothing;
    const targets = linkedTargets(dir, manifest);
    // A build can also reach a built package that nothing on the way to it links: through a source-only one it bundles.
    if (isBuilt(manifest)) targets.push(...reader.packages(dir, manifest).filter((used) => isBuilt(manifestOf(used))));
    const under = targets.map(visit);
    const links = [...new Set(under.flatMap((link) => link.built))];
    let level = Math.max(-1, ...under.map((link) => link.level));
    const self = isBuilt(manifest) && builtPackage(dir, manifest, links);
    if (self && !self.isCurrent(reader.digest(dir, manifest))) {
      level += 1;
      (pending[level] ??= []).push(self);
    }
    const found = { level, built: self ? [...links, self] : links };
    visited.set(key, found);
    return found;
  }

  for (const { root, manifest } of consumers) {
    if (includeRoots) {
      visit(root);
      continue;
    }
    // A consumer is never built itself — but only from its own turn on, so a consumer that
    // an EARLIER consumer links is still checked as that one's link, as a separate run would.
    const key = realpathSync(root);
    if (!visited.has(key)) visited.set(key, nothing);
    for (const target of linkedTargets(root, manifest)) visit(target);
  }
  return pending;
}

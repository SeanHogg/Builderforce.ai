/**
 * Which third-party packages a bundle contains, read from esbuild's metafile, so a licence notice is held to what was
 * really bundled and not to a hand-written list.
 *
 * A package may itself be a bundle (rrweb carries rrweb-snapshot, which carries PostCSS). Its source map names what is
 * inside, so those are followed too. That over-reports what tree-shaking later dropped, which costs a notice too many
 * and never one too few.
 *
 * Two limits. A nested package is read as INSTALLED, which may be a newer version than the one its parent was built with.
 * And code that a package copied into its own sources has no name here: someone has to read those.
 */
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { foldLineEndings } from './textHash.mjs';

const SCOPED = /^(@[^/]+\/[^/]+|[^/]+)/;

/** `…/node_modules/<name>/<rest>` split at the last node_modules; `null` for a path outside one. */
export function packagePath(file) {
  const path = file.replaceAll('\\', '/');
  const at = path.lastIndexOf('node_modules/');
  if (at === -1) return null;
  const from = at + 'node_modules/'.length;
  const name = SCOPED.exec(path.slice(from))?.[0];
  return name ? { name, dir: path.slice(0, from + name.length), rest: path.slice(from + name.length + 1) } : null;
}

/** The installed directory of `name` as seen from `fromDir`, `null` when it is not installed. */
function installedDir(name, fromDir) {
  for (let dir = fromDir; ; dir = dirname(dir)) {
    const candidate = join(dir, 'node_modules', name);
    if (existsSync(candidate)) return realpathSync(candidate);
    if (dirname(dir) === dir) return null;
  }
}

const readJson = (file) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null);

/** The sources a file's map names, `null` when there is no map or it names none (an indexed map has `sections` instead). */
function mapSources(file) {
  const sources = readJson(`${file}.map`)?.sources;
  return Array.isArray(sources) && sources.length > 0 ? sources : null;
}

/** The package, and the path in it, of `source`: an entry in the source map of a file of package `dir`. */
function packageOfSource(source, dir) {
  const installed = packagePath(source);
  if (installed) return installed;
  // A sibling workspace of the upstream repository: `../../<directory>/dist/x.js`. Its directory may lack the scope.
  const [, sibling, rest] = /^(?:\.\.\/)+([^./][^/]*)\/(dist\/.*)$/.exec(source) ?? [];
  if (!sibling) return null;
  const manifest = readJson(join(dir, 'package.json')) ?? {};
  const names = Object.keys({ ...manifest.dependencies, ...manifest.devDependencies });
  return { name: names.find((name) => name === sibling || name.endsWith(`/${sibling}`)) ?? sibling, rest };
}

/** Whether a source that names no package stays inside the package, so it is that package's own file. */
function isOwnSource(source, file, dir) {
  if (/^[a-z][\w+.-]*:/i.test(source)) return false;
  const own = resolve(dir);
  return resolve(dirname(file), source).startsWith(join(own, '/'));
}

const byName =(entries) => [...entries].sort(([a], [b]) => (a < b ? -1 : 1));

/**
 * @param {{ outputs: Record<string, { inputs: Record<string, { bytesInOutput: number }> }> }} metafile
 * @param {string} workingDir  The directory the metafile's paths are relative to.
 * @param {Array<{ name: string, version: string, sources: string[] }>} [reviewed] Exact external sources verified for a particular release.
 * @returns {{ packages: Map<string, string | null>, installs: Map<string, string>, absent: Map<string, string>, direct: Map<string, string | null>, unmapped: string[], unmappedFiles: Map<string, string[]>, unrecognised: string[] }}
 *   `packages`: name → its installed directory (`null`: only found inside another bundle), by name.
 *   `installs`: every installed directory something came from → its package's name, so two versions of a package are two entries.
 *   `absent`: a package found only inside another bundle and not installed → the package it was found in.
 *   `direct`: the ones esbuild itself read → their installed version. Only these are known to be the version bundled.
 *   `unmapped`: the packages with a bundled file whose contents no source map names, so nothing inside it was looked for.
 *   `unmappedFiles`: the installed directory of each of them → those files, relative to it.
 *   `unrecognised`: `<package>: <source>` for each source outside its package that names no package this file can tell.
 */
export function bundleContents(metafile, workingDir, reviewed = []) {
  const packages = new Map();
  const installs = new Map();
  const absent = new Map();
  const direct = new Map();
  const unmapped = new Set();
  const unmappedFiles = new Map();
  const unrecognised = new Set();
  const seen = new Set();
  const visit = (file, name, dir) => {
    if (dir !== null || !packages.has(name)) packages.set(name, dir);
    if (dir !== null) installs.set(dir.replaceAll('\\', '/'), name);
    if (seen.has(file)) return;
    seen.add(file);
    follow(file, name, dir);
  };
  const follow = (file, name, dir) => {
    const sources = dir === null ? null : mapSources(file);
    if (sources === null) {
      unmapped.add(name);
      const root = dir?.replaceAll('\\', '/');
      if (root) unmappedFiles.set(root, [...(unmappedFiles.get(root) ?? []), file.replaceAll('\\', '/').slice(root.length + 1)].sort());
    }
    for (const source of sources ?? []) {
      const inner = packageOfSource(source, dir);
      if (inner === null && !isOwnSource(source, file, dir)) {
        // Check the actual installation before deduplicating by name. A bundle may include multiple versions.
        const known = reviewed.some((entry) => {
          if (entry.name !== name || !entry.sources.includes(source)) return false;
          const manifest = readJson(join(dir, 'package.json'));
          return manifest?.name === name && manifest.version === entry.version;
        });
        if (!known) unrecognised.add(`${name}: ${source}`);
      }
      if (inner === null || inner.name === name) continue;
      const innerDir = installedDir(inner.name, dir);
      if (innerDir === null) absent.set(inner.name, name);
      visit(join(innerDir ?? inner.name, inner.rest), inner.name, innerDir);
    }
  };
  for (const output of Object.values(metafile.outputs)) {
    for (const [input, { bytesInOutput }] of Object.entries(output.inputs)) {
      const owner = bytesInOutput > 0 ? packagePath(input) : null;
      if (!owner) continue;
      const file = resolve(workingDir, input);
      const real = existsSync(file) ? realpathSync(file) : file;
      const dir = packagePath(real)?.dir ?? null;
      direct.set(owner.name, (dir && readJson(join(dir, 'package.json'))?.version) ?? null);
      visit(real, owner.name, dir);
    }
  }
  for (const [name, dir] of packages) if (dir !== null) absent.delete(name);
  return { packages: new Map(byName(packages)), installs: new Map(byName(installs)), absent: new Map(byName(absent)), direct: new Map(byName(direct)), unmapped: [...unmapped].sort(), unmappedFiles: new Map(byName(unmappedFiles)), unrecognised: [...unrecognised].sort() };
}

/** Only the `packages` of {@link bundleContents}. */
export const bundledPackages = (metafile, workingDir) => bundleContents(metafile, workingDir).packages;

/**
 * The packages a notices text gives a section → the version it names, `null` for none. Each title stands between two
 * rules of dashes and starts with the names, comma-separated; a name without a version has the title's last one
 * (`rrweb, rrdom 2.1.7 — https://…`).
 */
export function noticedVersions(text) {
  const versions = new Map();
  for (const [, title] of foldLineEndings(text).matchAll(/^-{20,}\n([^\n]+)\n-{20,}$/gm)) {
    // A remark in parentheses, `tslib (inside @xstate/fsm)`, names nothing.
    const parts = title.split(' — ')[0].replace(/\([^)]*\)/g, '').split(',').map((part) => part.trim().split(/\s+/));
    const versionOf = ([, version]) => (/^\d+\.\d/.test(version ?? '') ? version : null);
    const last = versionOf(parts.at(-1));
    for (const part of parts) versions.set(part[0], versionOf(part) ?? last);
  }
  return versions;
}

/** The names of {@link noticedVersions}. */
export const noticedPackages = (text) => new Set(noticedVersions(text).keys());

/** The bundled packages without a section in the notices. */
export function packagesWithoutNotice(packages, notices) {
  const noticed = noticedPackages(notices);
  return [...packages.keys()].filter((name) => !noticed.has(name));
}

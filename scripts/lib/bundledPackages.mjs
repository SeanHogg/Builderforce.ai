/**
 * Which third-party packages a bundle contains, read from esbuild's metafile, so a licence notice is held to what was
 * really bundled and not to a hand-written list.
 *
 * A package may itself be a bundle (rrweb carries rrweb-snapshot, which carries PostCSS). Its source map names what is
 * inside, so those are followed too. That over-reports what tree-shaking later dropped, which costs a notice too many
 * and never one too few.
 */
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const SCOPED = /^(@[^/]+\/[^/]+|[^/]+)/;

/** `…/node_modules/<name>/<rest>` split at the last node_modules; `null` for a path outside one. */
function packagePath(file) {
  const path = file.replaceAll('\\', '/');
  const at = path.lastIndexOf('node_modules/');
  if (at === -1) return null;
  const from = at + 'node_modules/'.length;
  const name = SCOPED.exec(path.slice(from))?.[0];
  return name ? { name, dir: path.slice(0, from + name.length) } : null;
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

/** The packages that `source`, a path in the source map of a file of package `dir`, belongs to. */
function packageOfSource(source, dir) {
  const installed = packagePath(source);
  if (installed) return installed.name;
  // A sibling workspace of the upstream repository: `../../<directory>/dist/x.js`. Its directory may lack the scope.
  const sibling = /^(?:\.\.\/)+([^./][^/]*)\/dist\//.exec(source)?.[1];
  if (!sibling) return null;
  const manifest = readJson(join(dir, 'package.json')) ?? {};
  const names = Object.keys({ ...manifest.dependencies, ...manifest.devDependencies });
  return names.find((name) => name === sibling || name.endsWith(`/${sibling}`)) ?? sibling;
}

/**
 * @param {{ outputs: Record<string, { inputs: Record<string, { bytesInOutput: number }> }> }} metafile
 * @param {string} workingDir  The directory the metafile's paths are relative to.
 * @returns {Map<string, string | null>}  Package name → its installed directory (`null`: only found inside another bundle), by name.
 */
export function bundledPackages(metafile, workingDir) {
  const found = new Map();
  const seen = new Set();
  const visit = (file, name, dir) => {
    if (dir !== null || !found.has(name)) found.set(name, dir);
    if (dir === null || seen.has(file)) return;
    seen.add(file);
    for (const source of readJson(`${file}.map`)?.sources ?? []) {
      const inner = packageOfSource(source, dir);
      if (inner === null || inner === name) continue;
      const innerDir = installedDir(inner, dir);
      const inFile = innerDir && join(innerDir, source.slice(source.lastIndexOf('/dist/') + 1));
      visit(inFile ?? source, inner, innerDir);
    }
  };
  for (const output of Object.values(metafile.outputs)) {
    for (const [input, { bytesInOutput }] of Object.entries(output.inputs)) {
      const owner = bytesInOutput > 0 ? packagePath(input) : null;
      if (!owner) continue;
      const file = resolve(workingDir, input);
      const real = existsSync(file) ? realpathSync(file) : file;
      visit(real, owner.name, packagePath(real)?.dir ?? null);
    }
  }
  return new Map([...found].sort(([a], [b]) => (a < b ? -1 : 1)));
}

/**
 * The names a notices text gives a section: each title stands between two rules of dashes and starts with the package
 * names, comma-separated (`rrweb, rrdom 2.1.7 — https://…`).
 */
export function noticedPackages(text) {
  const titles = text.replaceAll('\r\n', '\n').matchAll(/^-{20,}\n([^\n]+)\n-{20,}$/gm);
  return new Set([...titles].flatMap(([, title]) => title.split(' — ')[0].split(',').map((part) => part.trim().split(/\s+/)[0])));
}

/** The bundled packages without a section in the notices. */
export function packagesWithoutNotice(packages, notices) {
  const noticed = noticedPackages(notices);
  return [...packages.keys()].filter((name) => !noticed.has(name));
}

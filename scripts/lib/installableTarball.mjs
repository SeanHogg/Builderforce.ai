/**
 * The rules behind `check-installable-tarball.mjs`: can a user install the packed tarball from the registry, and does its
 * bundle import only what that install brings? Pure: the registry is asked through `lookup`.
 */
import { isNotAPackage, packageNameOf } from './distImports.mjs';

/** The fields a user's install resolves. `devDependencies` never leave the repository. */
const INSTALLED = ['dependencies', 'optionalDependencies', 'peerDependencies'];

/** Imports nothing declares, on purpose: `name` → why the published CLI does without it. */
export const UNINSTALLED_IMPORTS = {
  'react-devtools-core': "ink's own debugger, imported only when DEV=true is set, and ink reports that it is not installed",
  tsx: 'running TypeScript snippets asks the user to install it when it is absent',
};

/**
 * Every dependency a user's install resolves. `query`: what to ask the registry, or null when the specifier names no
 * registry package (`workspace:*`, `file:…`, a git URL).
 *
 * @param {Record<string, unknown>} manifest
 * @returns {Array<{ field: string, name: string, specifier: string, query: string | null }>}
 */
export function installedDependencies(manifest) {
  return INSTALLED.flatMap((field) => Object.entries(manifest[field] ?? {}).map(([name, value]) => {
    const specifier = String(value);
    if (specifier.startsWith('npm:')) return { field, name, specifier, query: specifier.slice('npm:'.length) };
    return { field, name, specifier, query: /[:/]/.test(specifier) ? null : `${name}@${specifier}` };
  }));
}

/**
 * What `npm view <query> version --json` said: whether a version satisfies the query, or `null` when the registry gave no
 * answer (a network failure is no proof that a package is missing).
 *
 * @param {{ status: number | null, stdout: string }} result
 * @returns {boolean | null}
 */
export function resolvedByRegistry({ status, stdout }) {
  const text = stdout.trim();
  if (status === 0) return text !== '' && text !== '[]';
  let code;
  try {
    code = JSON.parse(text).error?.code;
  } catch {
    return null; // No JSON: npm died before it had an answer. The caller asks again, then reports it.
  }
  return code === 'E404' || code === 'ETARGET' ? false : null;
}

/**
 * The dependencies a user's install would fail on, one line each.
 *
 * @param {Record<string, unknown>} manifest
 * @param {(query: string) => Promise<boolean | null>} lookup
 * @returns {Promise<string[]>}
 */
export async function unresolvedDependencies(manifest, lookup) {
  const checked = await Promise.all(installedDependencies(manifest).map(async ({ field, name, specifier, query }) => {
    const label = `${field}["${name}"] = "${specifier}"`;
    if (query === null) return `${label} is not a registry version. Bundle the package and move it to devDependencies.`;
    const found = await lookup(query);
    if (found === null) return `${label} could not be checked: the registry did not answer.`;
    return found ? null : `${label}: npm has no such version. Publish it first, or bundle the package and move it to devDependencies.`;
  }));
  return checked.filter((line) => line !== null);
}

/**
 * The packages the built files import and no install brings: one that was moved to devDependencies but not bundled.
 *
 * @param {Record<string, unknown>} manifest
 * @param {Iterable<{ file: string, specifiers: string[] }>} built  What every built JavaScript file imports, read by a
 *   parser: a bundled library may quote an import in one of its messages.
 * @returns {string[]}  One line for each package, with the first file that imports it.
 */
export function uninstalledImports(manifest, built) {
  const known = new Set([...installedDependencies(manifest).map(({ name }) => name), ...Object.keys(UNINSTALLED_IMPORTS)]);
  const found = new Map();
  for (const { file, specifiers } of built) {
    for (const name of specifiers.filter((specifier) => !isNotAPackage(specifier)).map(packageNameOf)) {
      if (!known.has(name) && !found.has(name)) found.set(name, file);
    }
  }
  return [...found].sort().map(([name, file]) => `${file} imports ${name}, which is neither bundled nor a dependency`);
}
